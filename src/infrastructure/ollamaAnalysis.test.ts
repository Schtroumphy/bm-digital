import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnalysisError } from '../application/ports';
import type { AnalysisPayload } from '../domain/yearAnalysis';
import { ANALYSIS_SCHEMA, coverageSentence, createOllamaAnalysis, DEFAULT_OLLAMA_URL, MAX_ATTEMPTS, NUM_CTX, NUM_PREDICT, PROHIBITIONS, RAW_LOG_MAX, SYSTEM_PROMPT, userPrompt } from './ollamaAnalysis';

const coverage = { months: ['2026-09', '2026-10', '2026-11', '2026-12'], firstMonth: '2026-09', lastMonth: '2026-12', count: 4, partialYear: true, provisional: true, noPreviousYear: true };
const payload: AnalysisPayload = {
  year: 2026,
  provisional: true,
  coverage,
  months: [{ month: '2026-09', income: 2800, expenses: 2450, balance: 350, savingsRate: 12.5 }],
  totals: null,
  wealth: { start: null, end: null, change: null, changePct: null },
  topCategories: [{ name: 'Santé', budget: null, actual: 1200, gap: null }],
  envelopes: [],
  goals: [],
  highlights: { bestMonth: null, worstMonth: null, biggestExpense: null, drifts: [], overruns: [] },
};
const GOOD = JSON.stringify({ constats: ['c1', 'c2'], attention: ['a1'], pistes: ['p1', 'p2', 'p3'] });
const BAD = JSON.stringify({ constats: ['c1', 'c2'], attention: [], pistes: ['p1', 'p2'] });
const ok = (content: string) => new Response(JSON.stringify({ message: { role: 'assistant', content } }), { status: 200 });

/** A simulated `fetch` that answers with each given response in turn (the last one repeats). */
const fetchSequence = (...responses: (() => Response | Promise<Response>)[]) => {
  let i = 0;
  return vi.fn<typeof fetch>(async () => responses[Math.min(i++, responses.length - 1)]());
};
const generator = (fetchFn: typeof fetch) => createOllamaAnalysis({ url: DEFAULT_OLLAMA_URL, model: 'm', fetchFn });

afterEach(() => vi.restoreAllMocks());

describe('requête (CA16, CA18 ter)', () => {
  it('vise l’URL configurée, avec le modèle configuré et une taille de contexte explicite', async () => {
    const fetchFn = fetchSequence(() => ok(GOOD));
    await createOllamaAnalysis({ url: 'http://ollama.test:1234/', model: 'modele-test', fetchFn }).generate(payload);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('http://ollama.test:1234/api/chat');
    expect(init?.method).toBe('POST');
    const body = JSON.parse(init!.body as string);
    expect(body).toMatchObject({ model: 'modele-test', stream: false, options: { num_ctx: NUM_CTX, num_predict: NUM_PREDICT } });
    expect(body.messages).toEqual([
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userPrompt(payload) },
    ]);
  });

  it('CA18 ter : `format` est un JSON Schema des trois rubriques, pas la chaîne « json »', async () => {
    const fetchFn = fetchSequence(() => ok(GOOD));
    await generator(fetchFn).generate(payload);
    const { format } = JSON.parse(fetchFn.mock.calls[0][1]!.body as string);
    expect(format).not.toBe('json');
    expect(format).toEqual(ANALYSIS_SCHEMA);
    expect(format.type).toBe('object');
    expect(Object.keys(format.properties)).toEqual(['constats', 'attention', 'pistes']);
    expect(format.required).toEqual(['constats', 'attention', 'pistes']);
    expect(format.properties.pistes).toMatchObject({ type: 'array', minItems: 3, maxItems: 5, items: { type: 'string', minLength: 1, maxLength: 200 } });
    expect(format.properties.constats).toMatchObject({ minItems: 2, maxItems: 5 });
    expect(format.properties.attention).toMatchObject({ minItems: 0, maxItems: 4 });
  });

  it('ni clé ni en-tête d’autorisation', async () => {
    const fetchFn = fetchSequence(() => ok(GOOD));
    await generator(fetchFn).generate(payload);
    expect(Object.keys(fetchFn.mock.calls[0][1]!.headers as object)).toEqual(['Content-Type']);
  });

  it('le message utilisateur contient les montants exacts et la couverture', () => {
    expect(userPrompt(payload)).toContain('"actual":1200');
    expect(userPrompt(payload)).toContain('4 mois renseignés (de septembre à décembre)');
  });

  it('la charge d’une année chargée tient dans la fenêtre de contexte avec le prompt et la réponse', () => {
    const name = 'Une enveloppe au nom assez long 🏖️';
    const heavy: AnalysisPayload = {
      ...payload,
      coverage: { ...coverage, months: Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`), count: 12 },
      months: Array.from({ length: 12 }, (_, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, income: 12345.67, expenses: 9876.54, balance: 2469.13, savingsRate: 20.01 })),
      topCategories: Array.from({ length: 5 }, () => ({ name, budget: 12345.67, actual: 9876.54, gap: -2469.13 })),
      envelopes: Array.from({ length: 30 }, () => ({ name, budget: 12345.67, actual: 9876.54, gap: -2469.13 })),
      goals: Array.from({ length: 10 }, () => ({ name, kind: 'amount', reached: true, progressPct: 99.99 })),
      highlights: {
        bestMonth: { month: '2026-03', balance: 2469.13 },
        worstMonth: { month: '2026-08', balance: -2469.13 },
        biggestExpense: { amount: 12345.67, category: name, date: '2026-05-12' },
        drifts: Array.from({ length: 10 }, () => ({ kind: 'envelope' as const, name, months: 12 })),
        overruns: Array.from({ length: 12 }, (_, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, envelopes: Array.from({ length: 5 }, () => name) })),
      },
    };
    // Pessimistic count: one token per 2 characters, the schema counted too, and the whole answer budget taken.
    const promptTokens = Math.ceil((SYSTEM_PROMPT.length + userPrompt(heavy).length + JSON.stringify(ANALYSIS_SCHEMA).length) / 2);
    expect(promptTokens + NUM_PREDICT).toBeLessThan(NUM_CTX);
  });
});

describe('consignes du prompt (RG20, CA18 nonies)', () => {
  const rules = SYSTEM_PROMPT.toLowerCase();

  it('interdit toute comparaison à une année précédente', () => {
    expect(rules).toContain('aucune comparaison avec une année précédente');
  });

  it('interdit l’extrapolation à l’année pleine', () => {
    expect(rules).toContain('n’extrapole jamais à l’année pleine');
    expect(rules).toContain('annualisé');
  });

  it('exige « sur les N mois renseignés (de … à …) » pour une année partielle', () => {
    expect(SYSTEM_PROMPT).toContain('sur les N mois renseignés (de <mois> à <mois>)');
  });

  it('interdit un pourcentage, un chiffre ou un fait absent de la charge', () => {
    expect(rules).toContain('aucun pourcentage, chiffre ou fait qui ne figure pas dans les données');
  });

  it('une évolution entre deux mois est nommée comme telle, jamais annuelle', () => {
    expect(rules).toContain('« entre septembre et décembre »');
    expect(rules).toContain('jamais présentée comme annuelle');
  });

  it('demande le français, des puces courtes et le format des trois rubriques', () => {
    expect(rules).toContain('en français');
    expect(rules).toContain('puces courtes');
    expect(SYSTEM_PROMPT).toContain('"constats"');
    expect(SYSTEM_PROMPT).toContain('"attention"');
    expect(SYSTEM_PROMPT).toContain('"pistes"');
    expect(PROHIBITIONS).toHaveLength(5);
  });

  it('la couverture d’une année partielle est dite dans la charge (septembre à décembre, provisoire, aucune année précédente)', () => {
    expect(coverageSentence(coverage)).toBe('Couverture : 4 mois renseignés (de septembre à décembre) ; année partielle ; bilan provisoire (année en cours) ; aucune année précédente disponible.');
    expect(coverageSentence({ ...coverage, months: ['2026-01'], firstMonth: '2026-01', lastMonth: '2026-01', count: 1, provisional: false, noPreviousYear: false })).toBe('Couverture : 1 mois renseigné (de janvier à janvier) ; année partielle.');
  });
});

describe('modèle non configuré (CA17)', () => {
  it.each([null, '', '  '])('« %s » : model null, aucun appel', async model => {
    const fetchFn = fetchSequence(() => ok(GOOD));
    const g = createOllamaAnalysis({ url: DEFAULT_OLLAMA_URL, model, fetchFn });
    expect(g.model).toBeNull();
    await expect(g.generate(payload)).rejects.toEqual(new AnalysisError('not-configured'));
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('un modèle défini est exposé tel quel', () => {
    expect(createOllamaAnalysis({ url: DEFAULT_OLLAMA_URL, model: ' mon-modele ', fetchFn: fetchSequence(() => ok(GOOD)) }).model).toBe('mon-modele');
  });
});

describe('réponse conforme (CA18 bis)', () => {
  it('rend les trois rubriques', async () => {
    expect(await generator(fetchSequence(() => ok(GOOD))).generate(payload)).toEqual({ findings: ['c1', 'c2'], warnings: ['a1'], suggestions: ['p1', 'p2', 'p3'] });
  });

  it('une réponse tolérée (7 pistes) est acceptée sans nouvelle tentative', async () => {
    const fetchFn = fetchSequence(() => ok(JSON.stringify({ constats: ['c1', 'c2'], pistes: ['1', '2', '3', '4', '5', '6', '7'] })));
    expect((await generator(fetchFn).generate(payload)).suggestions).toHaveLength(5);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe('nouvelle tentative (RG13, CA18 quater, CA18 quinquies)', () => {
  it('réponse non conforme puis conforme : succès après exactement 2 appels', async () => {
    const fetchFn = fetchSequence(() => ok(BAD), () => ok(GOOD));
    expect((await generator(fetchFn).generate(payload)).suggestions).toEqual(['p1', 'p2', 'p3']);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    // The same request is sent again.
    expect(fetchFn.mock.calls[1][1]!.body).toBe(fetchFn.mock.calls[0][1]!.body);
  });

  it('deux réponses non conformes : erreur « invalid » après exactement 2 appels, avec la raison', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fetchFn = fetchSequence(() => ok(BAD), () => ok('pas du json'));
    const error = await generator(fetchFn).generate(payload).catch((e: unknown) => e);
    expect(fetchFn).toHaveBeenCalledTimes(MAX_ATTEMPTS);
    expect(error).toBeInstanceOf(AnalysisError);
    expect(error).toMatchObject({ code: 'invalid', detail: 'la réponse n’est pas un JSON lisible' });
  });

  it('la raison nomme la partie manquante', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fetchFn = fetchSequence(() => ok(BAD));
    await expect(generator(fetchFn).generate(payload)).rejects.toMatchObject({ code: 'invalid', detail: expect.stringContaining('pistes') });
  });

  it('un corps de réponse illisible compte comme non conforme (nouvelle tentative)', async () => {
    const fetchFn = fetchSequence(() => new Response('<html>', { status: 200 }), () => ok(GOOD));
    await generator(fetchFn).generate(payload);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('Ollama injoignable : aucune nouvelle tentative', async () => {
    const fetchFn = fetchSequence(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(generator(fetchFn).generate(payload)).rejects.toEqual(new AnalysisError('unreachable'));
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('modèle absent (404) : aucune nouvelle tentative', async () => {
    const fetchFn = fetchSequence(() => new Response(JSON.stringify({ error: "model 'm' not found" }), { status: 404 }));
    await expect(generator(fetchFn).generate(payload)).rejects.toEqual(new AnalysisError('model-missing'));
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('autre erreur d’Ollama (500) : failed, sans nouvelle tentative', async () => {
    const fetchFn = fetchSequence(() => new Response('', { status: 500 }));
    await expect(generator(fetchFn).generate(payload)).rejects.toEqual(new AnalysisError('failed'));
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('un échec de connexion à la 2e tentative reste « unreachable »', async () => {
    const fetchFn = fetchSequence(() => ok(BAD), () => Promise.reject(new TypeError('Failed to fetch')));
    await expect(generator(fetchFn).generate(payload)).rejects.toEqual(new AnalysisError('unreachable'));
  });
});

describe('réponse brute en console (RG17, CA18 sexies)', () => {
  it('écrite tronquée dans la console, jamais dans l’erreur', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const long = 'x'.repeat(RAW_LOG_MAX + 500);
    const error = (await generator(fetchSequence(() => ok(long))).generate(payload).catch((e: unknown) => e)) as AnalysisError;
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = warn.mock.calls[0][0] as string;
    expect(logged).toContain('x'.repeat(RAW_LOG_MAX));
    expect(logged).not.toContain('x'.repeat(RAW_LOG_MAX + 1));
    expect(error.message).not.toContain('xxxxx');
    expect(error.detail).not.toContain('xxxxx');
  });

  it('rien n’est écrit en console quand la réponse est conforme ou quand Ollama est injoignable', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await generator(fetchSequence(() => ok(GOOD))).generate(payload);
    await generator(fetchSequence(() => Promise.reject(new TypeError('x')))).generate(payload).catch(() => undefined);
    expect(warn).not.toHaveBeenCalled();
  });
});

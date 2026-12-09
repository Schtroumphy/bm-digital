import { describe, expect, it, vi } from 'vitest';
import { DAILY_LIMIT, handleGenerate, isPlainPayload, MAX_STRING_CHARS, parseModelReply, type Deps, type StoredAnalysis } from './handler';

const GOOD_ANSWER = JSON.stringify({ text: 'Vos dépenses ont baissé.', suggestions: ['Piste 1', 'Piste 2', 'Piste 3'] });
const body = { year: 2026, payload: { year: 2026, months: [] }, fingerprint: 'fp1' };

/** Simulated dependencies. `consume` behaves like the SQL function: a counter per day that refuses past the limit. */
function deps(over: Partial<Deps> = {}) {
  let used = 0;
  const saved: StoredAnalysis[] = [];
  const d = {
    consume: vi.fn<Deps['consume']>(over.consume ?? (async limit => (used < limit ? (used++, true) : false))),
    complete: vi.fn<Deps['complete']>(over.complete ?? (async () => GOOD_ANSWER)),
    save: vi.fn<Deps['save']>(over.save ?? (async a => void saved.push(a))),
    model: 'modele-test',
    now: () => '2026-12-09T10:00:00.000Z',
  };
  return { d, saved };
}

describe('appel sans JWT (CA16)', () => {
  it('refusé : ni compteur, ni IA', async () => {
    const { d } = deps();
    expect((await handleGenerate(false, body, d)).status).toBe(401);
    expect(d.consume).not.toHaveBeenCalled();
    expect(d.complete).not.toHaveBeenCalled();
  });
});

describe('limite de 10 générations par jour (CA17)', () => {
  it('la 11e est refusée sans aucun appel à Claude', async () => {
    const { d } = deps();
    for (let i = 0; i < DAILY_LIMIT; i++) expect((await handleGenerate(true, body, d)).status).toBe(200);
    expect(d.complete).toHaveBeenCalledTimes(DAILY_LIMIT);
    const r = await handleGenerate(true, body, d);
    expect(r).toEqual({ status: 429, body: { error: 'limit' } });
    expect(d.complete).toHaveBeenCalledTimes(DAILY_LIMIT);
  });

  it('la limite est transmise au compteur', async () => {
    const { d } = deps();
    await handleGenerate(true, body, d);
    expect(d.consume).toHaveBeenCalledWith(10);
  });
});

describe('génération (CA18)', () => {
  it('appelle Claude une fois avec le bilan, stocke et renvoie l’analyse', async () => {
    const { d, saved } = deps();
    const r = await handleGenerate(true, body, d);
    expect(d.complete).toHaveBeenCalledTimes(1);
    const [system, user] = d.complete.mock.calls[0];
    expect(system).toContain('JSON');
    expect(user).toContain('"months":[]');
    const expected = { year: 2026, text: 'Vos dépenses ont baissé.', suggestions: ['Piste 1', 'Piste 2', 'Piste 3'], fingerprint: 'fp1', generatedAt: '2026-12-09T10:00:00.000Z', model: 'modele-test' };
    expect(r).toEqual({ status: 200, body: { analysis: expected } });
    expect(saved).toEqual([expected]);
  });

  it('une réponse de l’IA inutilisable : erreur 502, rien n’est stocké', async () => {
    const { d, saved } = deps({ complete: async () => 'Désolé, je ne peux pas.' });
    expect((await handleGenerate(true, body, d)).status).toBe(502);
    expect(saved).toEqual([]);
  });

  it('une panne de l’IA : erreur 502', async () => {
    const { d } = deps({ complete: async () => { throw new Error('Anthropic 529'); } });
    expect((await handleGenerate(true, body, d)).body).toEqual({ error: 'ai' });
  });

  it('une écriture qui échoue : erreur de stockage', async () => {
    const { d } = deps({ save: async () => { throw new Error('rls'); } });
    expect(await handleGenerate(true, body, d)).toEqual({ status: 500, body: { error: 'storage' } });
  });
});

describe('requête invalide', () => {
  it.each([null, {}, { year: 'x', payload: {}, fingerprint: 'a' }, { year: 2026, payload: [], fingerprint: 'a' }, { year: 2026, payload: {}, fingerprint: '' }])('%j : 400, ni compteur ni IA', async b => {
    const { d } = deps();
    expect((await handleGenerate(true, b, d)).status).toBe(400);
    expect(d.consume).not.toHaveBeenCalled();
    expect(d.complete).not.toHaveBeenCalled();
  });
});

describe('bornes de l’année et de la charge (S1)', () => {
  const refused = async (b: unknown) => {
    const { d } = deps();
    expect((await handleGenerate(true, b, d)).status).toBe(400);
    expect(d.consume).not.toHaveBeenCalled();
    expect(d.complete).not.toHaveBeenCalled();
  };

  it('année hors de 2000 à 2100 : refusée', async () => {
    await refused({ ...body, year: 1999 });
    await refused({ ...body, year: 2101 });
  });

  it('les bornes sont acceptées', async () => {
    const { d } = deps();
    expect((await handleGenerate(true, { ...body, year: 2000 }, d)).status).toBe(200);
    expect((await handleGenerate(true, { ...body, year: 2100 }, d)).status).toBe(200);
  });

  it('une chaîne trop longue dans la charge : refusée', async () => {
    await refused({ ...body, payload: { name: 'x'.repeat(MAX_STRING_CHARS + 1) } });
  });

  it('une valeur qui n’est ni nombre, ni chaîne, ni booléen, ni null : refusée', () => {
    expect(isPlainPayload({ a: [1, 'b', true, null, { c: 2.5 }] })).toBe(true);
    expect(isPlainPayload({ a: Infinity })).toBe(false);
    expect(isPlainPayload({ a: undefined })).toBe(false);
    expect(isPlainPayload({ a: () => 1 })).toBe(false);
  });

  it('une charge trop profonde : refusée', () => {
    expect(isPlainPayload({ a: { b: { c: { d: { e: { f: { g: 1 } } } } } } })).toBe(false);
  });
});

describe('lecture de la réponse de l’IA (RG13)', () => {
  const answer = (suggestions: unknown[]) => JSON.stringify({ text: 'ok', suggestions });

  it('accepte 3 à 5 pistes, même entourées de texte', () => {
    expect(parseModelReply(`Voici : ${answer(['a', 'b', 'c', 'd', 'e'])}`).suggestions).toHaveLength(5);
  });

  it.each([[['a', 'b']], [['a', 'b', 'c', 'd', 'e', 'f']], [['a', 'b', 3]], [['a', '', 'c']]])('refuse %j', s => {
    expect(() => parseModelReply(answer(s))).toThrow();
  });

  it('refuse un texte vide ou une réponse sans JSON', () => {
    expect(() => parseModelReply(JSON.stringify({ text: ' ', suggestions: ['a', 'b', 'c'] }))).toThrow();
    expect(() => parseModelReply('pas de json')).toThrow();
  });
});

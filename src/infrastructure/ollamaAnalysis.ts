import { AnalysisError, type AnalysisGenerator } from '../application/ports';
import { MONTH_NAMES } from '../domain/format';
import { BULLET_MAX_CHARS, FINDINGS_MAX, FINDINGS_MIN, parseAnalysisReply, SUGGESTIONS_MAX, SUGGESTIONS_MIN, WARNINGS_MAX, type AnalysisCoverage, type AnalysisPayload } from '../domain/yearAnalysis';

/** Where a local Ollama listens by default. */
export const DEFAULT_OLLAMA_URL = 'http://localhost:11434';
/**
 * Context window asked for, in tokens (RG11). Ollama silently cuts what does not fit in its context, so it is set explicitly instead of left to the
 * default of the model. The payload is about 1 000 characters for a month of the seed data and a few thousand for a full year; `ollamaAnalysis.test.ts` checks that even a very heavy year fits with the prompt and the answer.
 */
export const NUM_CTX = 8192;
/** Most tokens of the answer: a text of a few paragraphs and 5 short suggestions. */
export const NUM_PREDICT = 1500;

/**
 * Instructions to the model (RG20). The prohibitions are written one per line on purpose: they answer a real slip (a growth « compared with the
 * previous year » computed between the first and the last month of a partial year), so each of them must stay readable and testable.
 */
export const PROHIBITIONS = [
  'N’établis AUCUNE comparaison avec une année précédente : il n’y en a pas dans les données, même si une valeur y ressemble.',
  'N’extrapole JAMAIS à l’année pleine : pas de « sur l’année », de projection ni de total annualisé.',
  'Dès que l’année est partielle, parle « sur les N mois renseignés (de <mois> à <mois>) », avec le N et les mois de la couverture.',
  'N’écris aucun pourcentage, chiffre ou fait qui ne figure pas dans les données : n’invente rien.',
  'Une évolution entre deux mois est nommée comme telle (« entre septembre et décembre »), jamais présentée comme annuelle.',
];

export const SYSTEM_PROMPT = [
  'Tu es un conseiller en budget personnel. Tu reçois le bilan agrégé d’un foyer, en JSON, avec des montants en euros, et sa couverture (les mois réellement renseignés).',
  'Réponds en français, en puces courtes (une phrase, 200 caractères au maximum, sans retour à la ligne).',
  'Interdictions :',
  ...PROHIBITIONS.map(p => `- ${p}`),
  'Ne donne pas de conseil d’investissement personnalisé. Ne répète pas une piste dans les constats ou les points d’attention.',
  'Réponds UNIQUEMENT par un objet JSON de la forme {"constats": [...], "attention": [...], "pistes": [...]} :',
  `- constats : ${FINDINGS_MIN} à ${FINDINGS_MAX} puces sur ce que montrent les chiffres ;`,
  `- attention : 0 à ${WARNINGS_MAX} puces sur ce qui mérite de la vigilance (liste vide s’il n’y a rien) ;`,
  `- pistes : ${SUGGESTIONS_MIN} à ${SUGGESTIONS_MAX} puces, des actions concrètes pour l’année suivante.`,
].join('\n');

const bullets = (min: number, max: number) => ({ type: 'array', minItems: min, maxItems: max, items: { type: 'string', minLength: 1, maxLength: BULLET_MAX_CHARS } });

/** JSON Schema passed as Ollama's `format` (structured outputs, RG10): it states the strict bounds of RG21. A bare `'json'` only guarantees valid JSON, not its shape. */
export const ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    constats: bullets(FINDINGS_MIN, FINDINGS_MAX),
    attention: bullets(0, WARNINGS_MAX),
    pistes: bullets(SUGGESTIONS_MIN, SUGGESTIONS_MAX),
  },
  required: ['constats', 'attention', 'pistes'],
};

const monthWord = (m: string) => MONTH_NAMES[+m.slice(5, 7) - 1];

/** The coverage as a sentence the model can quote (RG20): « 4 mois renseignés (de septembre à décembre) ». */
export function coverageSentence(c: AnalysisCoverage): string {
  const range = c.firstMonth && c.lastMonth ? ` (de ${monthWord(c.firstMonth)} à ${monthWord(c.lastMonth)})` : '';
  return [
    `Couverture : ${c.count} mois renseigné${c.count > 1 ? 's' : ''}${range}`,
    c.partialYear ? 'année partielle' : 'année complète',
    ...(c.provisional ? ['bilan provisoire (année en cours)'] : []),
    ...(c.noPreviousYear ? ['aucune année précédente disponible'] : []),
  ].join(' ; ') + '.';
};

export const userPrompt = (payload: AnalysisPayload): string => `Bilan de l’année ${payload.year}.\n${coverageSentence(payload.coverage)}\nDonnées :\n${JSON.stringify(payload)}`;

/** Longest part of a rejected answer written to the console (RG17). */
export const RAW_LOG_MAX = 2000;
/** Calls made for one generation when the answer does not fit: the first, and one more (RG13). */
export const MAX_ATTEMPTS = 2;

export interface OllamaConfig {
  /** Base URL of Ollama (`VITE_OLLAMA_URL`). */
  url: string;
  /** Model name (`VITE_OLLAMA_MODEL`); null or empty = not configured. */
  model: string | null;
  /** The `fetch` to use; the browser one by default, simulated in tests. */
  fetchFn?: typeof fetch;
}

/**
 * `AnalysisGenerator` on a local Ollama, called straight from the browser (spec 0058, RG10): no proxy, no key. Ollama must be running, have the
 * model, and allow the origin of the app (`OLLAMA_ORIGINS`); otherwise the fetch fails and the user is told so.
 */
export function createOllamaAnalysis({ url, model, fetchFn }: OllamaConfig): AnalysisGenerator {
  const configured = model && model.trim() ? model.trim() : null;
  const base = url.replace(/\/+$/, '');
  return {
    model: configured,
    async generate(payload) {
      if (configured === null) throw new AnalysisError('not-configured');
      const doFetch = fetchFn ?? ((input, init) => fetch(input, init));
      const request = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: configured,
          stream: false,
          format: ANALYSIS_SCHEMA,
          options: { num_ctx: NUM_CTX, num_predict: NUM_PREDICT, temperature: 0.4 },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: userPrompt(payload) },
          ],
        }),
      };

      let problem = 'la réponse est illisible';
      let raw = '';
      // Only an answer that does not fit gets a second chance: an Ollama that is down or a missing model would fail again (RG13).
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        let res: Response;
        try {
          res = await doFetch(`${base}/api/chat`, request);
        } catch {
          // Ollama stopped, wrong URL, or origin refused (CORS): the browser cannot tell these apart.
          throw new AnalysisError('unreachable');
        }
        // Ollama answers 404 « model not found » when the model is not downloaded.
        if (!res.ok) throw new AnalysisError(res.status === 404 ? 'model-missing' : 'failed');
        let content: unknown;
        try {
          content = ((await res.json()) as { message?: { content?: unknown } }).message?.content;
        } catch {
          content = undefined;
        }
        raw = typeof content === 'string' ? content : '';
        const check = typeof content === 'string' ? parseAnalysisReply(content) : { ok: false as const, problem: 'la réponse d’Ollama est vide ou illisible' };
        if (check.ok) {
          return { findings: check.content.findings, warnings: check.content.warnings, suggestions: check.content.suggestions };
        }
        problem = check.problem;
      }
      // For diagnosis only: the raw answer goes to the console, truncated, never to the screen nor to the cache (RG17).
      console.warn(`[analyse] réponse du modèle « ${configured} » rejetée (${problem}) :\n${raw.slice(0, RAW_LOG_MAX)}`);
      throw new AnalysisError('invalid', problem);
    },
  };
}

/*
 * Core of the « generate-analysis » Edge Function (spec 0058, phase 2). Plain TypeScript with NO import and no Deno API, so that Vitest can run it
 * with simulated dependencies: `index.ts` is the thin Deno layer that plugs the real ones (Supabase, Anthropic).
 */

/** Generations allowed per user and per day (RG11). */
export const DAILY_LIMIT = 10;
export const MIN_SUGGESTIONS = 3;
export const MAX_SUGGESTIONS = 5;
/** The payload is a few kilobytes; anything much bigger is not a bilan. */
const MAX_PAYLOAD_CHARS = 30_000;
/** Years accepted, and the longest string and deepest nesting a payload may hold (names of categories, envelopes and goals are short). */
export const MIN_YEAR = 2000;
export const MAX_YEAR = 2100;
export const MAX_STRING_CHARS = 100;
const MAX_DEPTH = 6;

export interface StoredAnalysis {
  year: number;
  text: string;
  suggestions: string[];
  fingerprint: string;
  generatedAt: string;
  model: string;
}

export interface Deps {
  /** Takes one generation of the day for the signed-in user; false = the limit is reached (SQL function `consume_generation`). */
  consume(limit: number): Promise<boolean>;
  /** One call to Claude: the text of its answer. Rejects on any error. */
  complete(system: string, user: string): Promise<string>;
  /** Stores the analysis for the signed-in user (table `yearly_analyses`, one row per year). */
  save(analysis: StoredAnalysis): Promise<void>;
  model: string;
  /** ISO date and time. */
  now(): string;
}

export interface Reply {
  status: number;
  body: unknown;
}

export const SYSTEM_PROMPT = [
  'Tu es un conseiller en budget personnel. Tu reçois le bilan annuel agrégé d’un foyer, en JSON, avec des montants en euros.',
  'Rédige en français : une analyse des tendances (revenus, dépenses, épargne, patrimoine, écarts au budget), puis des pistes concrètes pour l’année suivante.',
  'Appuie-toi uniquement sur les chiffres fournis, sans rien inventer. Ne donne pas de conseil d’investissement personnalisé.',
  `Réponds UNIQUEMENT par un objet JSON, sans autre texte : {"text": "<analyse en quelques paragraphes>", "suggestions": ["<piste>", ...]} avec ${MIN_SUGGESTIONS} à ${MAX_SUGGESTIONS} pistes, chacune en une ou deux phrases.`,
].join('\n');

export const buildUserPrompt = (year: number, payload: unknown): string => `Bilan de l’année ${year} :\n${JSON.stringify(payload)}`;

/** Reads the answer of the AI: a JSON object with a text and 3 to 5 suggestions. Throws when it is anything else. */
export function parseModelReply(reply: string): { text: string; suggestions: string[] } {
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('no JSON in the answer');
  const parsed: unknown = JSON.parse(reply.slice(start, end + 1));
  const o = parsed as { text?: unknown; suggestions?: unknown };
  const text = typeof o.text === 'string' ? o.text.trim() : '';
  const list = Array.isArray(o.suggestions) ? o.suggestions : [];
  const suggestions = list.filter((s): s is string => typeof s === 'string').map(s => s.trim()).filter(Boolean);
  if (!text) throw new Error('empty text');
  if (suggestions.length !== list.length || suggestions.length < MIN_SUGGESTIONS || suggestions.length > MAX_SUGGESTIONS) throw new Error('wrong number of suggestions');
  return { text, suggestions };
}

/** The payload is a tree of numbers, short strings, booleans and null only: nothing that could carry free text or a whole document. */
export function isPlainPayload(value: unknown, depth = 0): boolean {
  if (value === null || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value === 'string') return value.length <= MAX_STRING_CHARS;
  if (depth >= MAX_DEPTH || typeof value !== 'object') return false;
  const items = Array.isArray(value) ? value : Object.values(value);
  return items.every(v => isPlainPayload(v, depth + 1));
}

const reply = (status: number, error: string): Reply => ({ status, body: { error } });

/**
 * One request. Order matters: sign-in, then the shape of the request, then the daily counter, and only then the AI (RG10, RG11): a refused
 * request never reaches Claude. A generation that fails after the counter was taken still counts (the call was made).
 */
export async function handleGenerate(signedIn: boolean, body: unknown, deps: Deps): Promise<Reply> {
  if (!signedIn) return reply(401, 'auth');
  const b = body as { year?: unknown; payload?: unknown; fingerprint?: unknown } | null;
  const valid =
    typeof b === 'object' && b !== null && Number.isInteger(b.year) && (b.year as number) >= MIN_YEAR && (b.year as number) <= MAX_YEAR && typeof b.fingerprint === 'string' && b.fingerprint !== '' &&
    typeof b.payload === 'object' && b.payload !== null && !Array.isArray(b.payload) && JSON.stringify(b.payload).length <= MAX_PAYLOAD_CHARS && isPlainPayload(b.payload);
  if (!valid) return reply(400, 'request');
  const { year, payload, fingerprint } = b as { year: number; payload: unknown; fingerprint: string };

  let allowed: boolean;
  try {
    allowed = await deps.consume(DAILY_LIMIT);
  } catch {
    return reply(500, 'storage');
  }
  if (!allowed) return reply(429, 'limit');

  let answer: { text: string; suggestions: string[] };
  try {
    answer = parseModelReply(await deps.complete(SYSTEM_PROMPT, buildUserPrompt(year, payload)));
  } catch {
    return reply(502, 'ai');
  }

  const analysis: StoredAnalysis = { year, ...answer, fingerprint, generatedAt: deps.now(), model: deps.model };
  try {
    await deps.save(analysis);
  } catch {
    return reply(500, 'storage');
  }
  return { status: 200, body: { analysis } };
}

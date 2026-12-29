import { round2 } from './format';
import type { YearReport } from './yearReport';

/*
 * Analyse IA du bilan annuel (spec 0058, phase 2). Pure functions. `AnalysisPayload` is the ONLY thing the model receives (RG9): the aggregated report,
 * rebuilt field by field so that no id, no bank label and no account name can slip in. Its fingerprint tells whether a stored analysis is still
 * up to date (RG15).
 */

/** Bounds of the three sections the model writes, and of each bullet (RG21). Also written in the JSON Schema sent to Ollama (`ollamaAnalysis.ts`). */
export const FINDINGS_MIN = 2;
export const FINDINGS_MAX = 5;
export const WARNINGS_MAX = 4;
export const SUGGESTIONS_MIN = 3;
export const SUGGESTIONS_MAX = 5;
export const BULLET_MAX_CHARS = 200;

/**
 * What the data cover (RG19): the model must not take a partial year for a full one, nor invent a previous year. All of it is part of the
 * payload, hence of the fingerprint (RG15): a change of coverage makes a stored analysis obsolete.
 */
export interface AnalysisCoverage {
  /** Months that have figures (initialized, not in the future), `YYYY-MM`, oldest first. */
  months: string[];
  firstMonth: string | null;
  lastMonth: string | null;
  count: number;
  /** Fewer than 12 months have figures. */
  partialYear: boolean;
  /** The year is the current one: figures are partial by nature (RG2). */
  provisional: boolean;
  /** No previous year is available to compare with. */
  noPreviousYear: boolean;
}

export interface AnalysisPayload {
  year: number;
  provisional: boolean;
  coverage: AnalysisCoverage;
  months: { month: string; income: number; expenses: number; balance: number; savingsRate: number | null }[];
  totals: { income: number; expenses: number; balance: number; savingsRate: number | null } | null;
  wealth: { start: number | null; end: number | null; change: number | null; changePct: number | null };
  topCategories: { name: string; budget: number | null; actual: number; gap: number | null }[];
  envelopes: { name: string; budget: number; actual: number; gap: number }[];
  goals: { name: string; kind: string; reached: boolean; progressPct: number }[];
  highlights: {
    bestMonth: { month: string; balance: number } | null;
    worstMonth: { month: string; balance: number } | null;
    /** Amount, category and date only: never the bank label (RG7, RG9). */
    biggestExpense: { amount: number; category: string | null; date: string } | null;
    drifts: { kind: 'category' | 'envelope'; name: string; months: number }[];
    overruns: { month: string; envelopes: string[] }[];
  };
}

/** The report as the AI may read it (RG9). The date the wealth is read at is left out: it changes every day and would make the fingerprint stale for nothing. */
export function analysisPayload(r: YearReport): AnalysisPayload {
  const h = r.highlights;
  const changePct = r.wealth.change?.pct ?? null;
  const known = r.months.filter(m => m.known);
  return {
    year: r.year,
    provisional: r.provisional,
    coverage: {
      months: known.map(m => m.month),
      firstMonth: known[0]?.month ?? null,
      lastMonth: known[known.length - 1]?.month ?? null,
      count: known.length,
      partialYear: known.length < 12,
      provisional: r.provisional,
      noPreviousYear: !r.previousYearAvailable,
    },
    months: known.map(m => ({ month: m.month, income: m.income!, expenses: m.expenses!, balance: m.balance!, savingsRate: m.rate })),
    totals: r.totals ? { income: r.totals.income, expenses: r.totals.expenses, balance: r.totals.balance, savingsRate: r.totals.rate } : null,
    wealth: {
      start: r.wealth.start,
      end: r.wealth.end,
      change: r.wealth.change?.amount ?? null,
      changePct: changePct === null ? null : round2(changePct),
    },
    topCategories: r.topCategories.map(c => ({ name: c.name, budget: c.budget, actual: c.actual, gap: c.gap })),
    envelopes: r.envelopes.map(e => ({ name: e.label, budget: e.budget, actual: e.actual, gap: e.gap })),
    goals: r.goals.map(g => ({ name: g.name, kind: g.kind, reached: g.reached, progressPct: round2(g.pct) })),
    highlights: {
      bestMonth: h.bestMonth ? { month: h.bestMonth.month, balance: h.bestMonth.balance } : null,
      worstMonth: h.worstMonth ? { month: h.worstMonth.month, balance: h.worstMonth.balance } : null,
      biggestExpense: h.biggestExpense ? { amount: h.biggestExpense.amount, category: h.biggestExpense.category, date: h.biggestExpense.date } : null,
      drifts: h.drifts.map(d => ({ kind: d.kind, name: d.name, months: d.months })),
      overruns: h.overruns.map(o => ({ month: o.month, envelopes: [...o.envelopes] })),
    },
  };
}

/**
 * Fingerprint of a payload (RG14, RG15): a 53-bit hash (cyrb53) of its JSON text, in hexadecimal. The payload is always built in the same key order,
 * so the same figures give the same text. Not a security feature: it only detects a change.
 */
export function fingerprintOf(payload: AnalysisPayload): string {
  const text = JSON.stringify(payload);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

/** What the model writes (RG21): short bullets in three sections. */
export interface AnalysisContent {
  /** 2 to 5 findings. */
  findings: string[];
  /** 0 to 4 points of attention. */
  warnings: string[];
  /** 3 to 5 suggestions for the next year; each can be taken to the goals screen (RG16). */
  suggestions: string[];
}

export type ReplyCheck = { ok: true; content: AnalysisContent } | { ok: false; problem: string };

const bad = (problem: string): { ok: false; problem: string } => ({ ok: false, problem });
const key = (s: string) => s.trim().toLowerCase();

/** One bullet: a string, or an object with a single text field (the text is taken). Null when it cannot be recovered without inventing anything (RG21). */
function bulletOf(raw: unknown): string | { problem: string } {
  let text = raw;
  if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
    const values = Object.values(raw);
    if (values.length !== 1) return { problem: 'une puce est un objet à plusieurs champs' };
    text = values[0];
  }
  if (typeof text !== 'string') return { problem: 'une puce n’est pas du texte' };
  const bullet = text.trim();
  if (!bullet) return { problem: 'une puce est vide' };
  if (bullet.length > BULLET_MAX_CHARS) return { problem: `une puce dépasse ${BULLET_MAX_CHARS} caractères` };
  if (/[\r\n]/.test(bullet)) return { problem: 'une puce contient un retour à la ligne' };
  return bullet;
}

/** A section: a list of bullets, truncated to `max` (more is tolerated, never cut inside a bullet), and at least `min`. */
function sectionOf(raw: unknown, name: string, min: number, max: number, required: boolean): string[] | { problem: string } {
  if (raw === undefined) return required ? { problem: `la rubrique « ${name} » est absente` } : [];
  if (!Array.isArray(raw)) return { problem: `la rubrique « ${name} » n’est pas une liste` };
  const bullets: string[] = [];
  for (const item of raw.slice(0, max)) {
    const b = bulletOf(item);
    if (typeof b !== 'string') return { problem: `rubrique « ${name} » : ${b.problem}` };
    bullets.push(b);
  }
  if (bullets.length < min) return { problem: `la rubrique « ${name} » a ${bullets.length} puce${bullets.length > 1 ? 's' : ''} au lieu de ${min} au moins` };
  return bullets;
}

/**
 * Reads the answer of the model (RG13, RG21). Recoverable slips are tolerated: bullets given as one-field objects, extra bullets (cut after the
 * 5th findings, 4th warning or 5th suggestion), extra spaces, extra keys, a missing `attention`. Anything else is refused with the reason, so the
 * user can be told what is wrong. Nothing is ever invented or cut inside a bullet.
 */
export function parseAnalysisReply(reply: string): ReplyCheck {
  let parsed: unknown;
  try {
    parsed = JSON.parse(reply.trim());
  } catch {
    return bad('la réponse n’est pas un JSON lisible');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return bad('la réponse n’est pas un objet JSON');
  const o = parsed as Record<string, unknown>;
  const findings = sectionOf(o.constats, 'constats', FINDINGS_MIN, FINDINGS_MAX, true);
  if (!Array.isArray(findings)) return bad(findings.problem);
  const warnings = sectionOf(o.attention, 'attention', 0, WARNINGS_MAX, false);
  if (!Array.isArray(warnings)) return bad(warnings.problem);
  const suggestions = sectionOf(o.pistes, 'pistes', SUGGESTIONS_MIN, SUGGESTIONS_MAX, true);
  if (!Array.isArray(suggestions)) return bad(suggestions.problem);
  // A suggestion repeated word for word in another section is a slip (RG21).
  const others = new Set([...findings, ...warnings].map(key));
  if (suggestions.some(p => others.has(key(p)))) return bad('une piste est reprise mot pour mot dans les constats ou les points d’attention');
  return { ok: true, content: { findings, warnings, suggestions } };
}

/** A stored analysis (RG14). */
export interface YearAnalysis {
  year: number;
  /** Findings and points of attention (`constats`, `attention`; column `sections`). */
  sections: { findings: string[]; warnings: string[] };
  /** 3 to 5 suggestions for the next year (RG13, RG21). */
  suggestions: string[];
  /** Fingerprint of the payload the analysis was made from. */
  fingerprint: string;
  /** ISO date and time of the generation. */
  generatedAt: string;
  model: string;
}

export type AnalysisStatus = 'none' | 'fresh' | 'obsolete';

/** Absent, up to date, or obsolete: the report changed since the generation (RG15). An obsolete analysis stays readable. */
export const analysisStatus = (stored: YearAnalysis | null, currentFingerprint: string): AnalysisStatus =>
  stored === null ? 'none' : stored.fingerprint === currentFingerprint ? 'fresh' : 'obsolete';

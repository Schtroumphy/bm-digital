import { round2 } from './format';
import type { YearReport } from './yearReport';

/*
 * Analyse IA du bilan annuel (spec 0058, phase 2). Pure functions. `AnalysisPayload` is the ONLY thing the AI receives (RG9): the aggregated report,
 * rebuilt field by field so that no id, no bank label and no account name can slip in. Its fingerprint tells whether a stored analysis is still
 * up to date (RG15).
 */

/** Number of suggestions the AI gives for the next year (RG13). */
export const MIN_SUGGESTIONS = 3;
export const MAX_SUGGESTIONS = 5;

export interface AnalysisPayload {
  year: number;
  provisional: boolean;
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
  return {
    year: r.year,
    provisional: r.provisional,
    months: r.months.filter(m => m.known).map(m => ({ month: m.month, income: m.income!, expenses: m.expenses!, balance: m.balance!, savingsRate: m.rate })),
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

/** A stored analysis (RG14). */
export interface YearAnalysis {
  year: number;
  /** Trends, in natural language. */
  text: string;
  /** 3 to 5 suggestions for the next year (RG13). */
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

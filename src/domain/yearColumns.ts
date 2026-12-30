import { round2 } from './format';
import type { YearBlockId, YearMonthHead, YearValues } from './yearView';

/*
 * What depends on the months the user chose to display (spec 0060): Total, Moyenne, period shortcuts, empty lines and the comparison of two months.
 * A month is designated by its index, 0 (January) to 11. These functions never change a monthly amount (RG42).
 */

export const ALL_MONTHS: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

const sum = (xs: number[]) => round2(xs.reduce((a, b) => a + b, 0));

/** Total and mean over the displayed months that have a value (RG20, RG21); both null when none has one. Zeros count in the mean. */
export function totalAndMean(values: YearValues, months: readonly number[]): { total: number | null; mean: number | null } {
  const vs = months.map(i => values[i]).filter((v): v is number => v !== null);
  if (vs.length === 0) return { total: null, mean: null };
  const total = sum(vs);
  return { total, mean: round2(total / vs.length) };
}

/**
 * Change in % of month `i` from the previous calendar month, displayed or not (RG24), rounded to 0,1 %; null for January, when either month is
 * unknown, when the previous one is zero or when nothing changed.
 */
export function evolution(values: YearValues, i: number): number | null {
  const prev = i === 0 ? null : values[i - 1];
  const v = values[i];
  if (prev === null || v === null || prev === 0) return null;
  const pct = Math.round(((v - prev) / Math.abs(prev)) * 1000) / 10;
  return pct === 0 ? null : pct;
}

/** « Masquer les lignes vides » (RG47): zero or no value on every displayed month. */
export const isEmptyLine = (values: YearValues, months: readonly number[]): boolean => months.every(i => !values[i]);

/** Indexes of the filled months of the year. */
export const filledMonths = (heads: YearMonthHead[]): number[] => heads.flatMap((h, i) => (h.filled ? [i] : []));

export interface PeriodShortcut {
  label: string;
  /** Empty when the shortcut is not available (« 3 derniers mois » of a year without data). */
  months: number[];
}

const range = (from: number, length: number) => Array.from({ length }, (_, i) => from + i);

/** RG44, RG45: « 3 derniers mois » = the last 3 FILLED months of the displayed year, not necessarily consecutive. */
export function periodShortcuts(heads: YearMonthHead[]): PeriodShortcut[] {
  return [
    { label: 'Année', months: range(0, 12) },
    ...[0, 1, 2, 3].map(q => ({ label: `T${q + 1}`, months: range(q * 3, 3) })),
    ...[0, 1].map(s => ({ label: `S${s + 1}`, months: range(s * 6, 6) })),
    { label: '3 derniers mois', months: filledMonths(heads).slice(-3) },
  ];
}

/** True when the selection is exactly these months (both sorted). */
export const sameMonths = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

/** Checks or unchecks a month, in calendar order; unchecking the last one does nothing (RG43). */
export function toggleMonth(selection: readonly number[], month: number): number[] {
  const next = selection.includes(month) ? selection.filter(m => m !== month) : [...selection, month].sort((a, b) => a - b);
  return next.length ? next : [...selection];
}

export interface ComparedMonths {
  a: number;
  b: number;
}

/**
 * The two compared months (RG52): the user's choice, else the last two filled months. With one filled month, it is B and A is its neighbour;
 * with none, November and December (both shown « — », RG55).
 */
export function comparedMonths(heads: YearMonthHead[], choice: ComparedMonths | null): ComparedMonths {
  if (choice) return choice;
  const filled = filledMonths(heads);
  if (filled.length >= 2) return { a: filled[filled.length - 2], b: filled[filled.length - 1] };
  if (filled.length === 1) return { a: filled[0] === 0 ? 1 : filled[0] - 1, b: filled[0] };
  return { a: 10, b: 11 };
}

/** Which direction is good news for a row: income and savings should go up, expenses down (RG54). */
export type Good = 'up' | 'down';

export const BLOCK_GOOD: Record<YearBlockId, Good> = { rev: 'up', inv: 'up', epa: 'up', env: 'up', fix: 'down', var: 'down', cre: 'down' };

export interface Comparison {
  /** B − A; null when A or B has no data (RG55): a month without data is never read as zero. */
  diff: number | null;
  /** diff / |A|, in %; null also when A is zero (RG53). */
  pct: number | null;
  /** Null when there is no difference or nothing to compare. */
  favourable: boolean | null;
}

/**
 * « Écart » and « Écart % » of a row. `filled` says whether both months have data; in a filled month, a line that is absent counts for zero (RG56).
 */
export function compareMonthsOfRow(values: YearValues, { a, b }: ComparedMonths, heads: YearMonthHead[], good: Good): Comparison {
  if (!heads[a].filled || !heads[b].filled) return { diff: null, pct: null, favourable: null };
  const from = values[a] ?? 0;
  const diff = round2((values[b] ?? 0) - from);
  return {
    diff,
    pct: from === 0 ? null : (diff / Math.abs(from)) * 100,
    favourable: diff === 0 ? null : (diff > 0) === (good === 'up'),
  };
}

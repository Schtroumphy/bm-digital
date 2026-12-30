import { parseBudgetInput } from './categoryBudgets';
import { round2 } from './format';
import type { BudgetData, YearExtra } from './types';

/*
 * Additions outside the budget of the year closing (spec 0065). Pure functions: the totals are computed on reading, never stored, and nothing
 * here is read by the balances, the closing groups or the dashboard.
 */

export interface YearExtrasView {
  /** Additions of the year, in typing order (RG6). */
  rows: YearExtra[];
  /** Totals of the year (RG7). */
  virtual: number;
  cash: number;
  total: number;
  /** « Reporté »: every addition of the earlier years (RG8). */
  carried: number;
  /** « Total avec les ajouts » = base of 1 January + additions of the year + carried (RG10). */
  grandTotal: number;
  /** False when there is neither an addition this year nor a carried amount: the side panel says nothing (RG11). */
  visible: boolean;
}

const sum = (rows: YearExtra[]) => round2(rows.reduce((s, r) => s + r.amount, 0));

/** `base` is the « Base reportée au 1er janvier » of the closing of `year`. */
export function yearExtrasView(d: BudgetData, year: number, base: number): YearExtrasView {
  const all = d.yearExtras ?? [];
  const rows = all.filter(e => e.year === year);
  const total = sum(rows);
  const carried = sum(all.filter(e => e.year < year));
  return {
    rows,
    virtual: sum(rows.filter(r => r.payMode === 'virtuel')),
    cash: sum(rows.filter(r => r.payMode === 'especes')),
    total,
    carried,
    grandTotal: round2(base + total + carried),
    visible: rows.length > 0 || carried !== 0,
  };
}

/**
 * The amount typed for an addition, new or edited, or null when it is empty, unreadable, not strictly positive or has more than two decimals (RG4).
 * Stricter than `parseAmount`: « 1.378 » (thousands dot) must not become 1,38 €.
 */
export function parseExtraAmount(text: string): number | null {
  if (/[.,]\d{3}/.test(text.replace(/\s/g, ''))) return null;
  const parsed = parseBudgetInput(text); // same strict reading as a category budget, but 0 is refused below
  return 'value' in parsed && parsed.value !== null && parsed.value > 0 ? parsed.value : null;
}

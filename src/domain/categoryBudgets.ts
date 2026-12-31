import { addMonths, monthKey, monthLabel, MONTH_NAMES, parseMonth, round2 } from './format';
import { isMonthLocked } from './ledger';
import type { BudgetData, CategoryBudget, MonthKey } from './types';

/*
 * Budgets of the categories (spec 0054). Pure functions. A budget is indicative: it never changes the real amounts, the balances or the lines
 * of the Budget (RG12). No entry for a (category, month) = no budget, which is not the same as a budget of 0 (RG3).
 */

/** Budget of a category for a month; null = no budget (RG3). */
export function budgetOf(d: BudgetData, categoryId: string, month: MonthKey): number | null {
  return d.categoryBudgets?.find(b => b.categoryId === categoryId && b.month === month)?.amount ?? null;
}

/** Gap between the real amount and the budget (RG10). `percent` is null when the budget is 0. */
export interface BudgetGap {
  delta: number;
  percent: number | null;
}

/** Real − budget: positive = over the budget. */
export function budgetGap(actual: number, budget: number): BudgetGap {
  const delta = round2(actual - budget);
  return { delta, percent: budget > 0 ? (delta / budget) * 100 : null };
}

/** Largest budget the database holds (`numeric(12,2)`). */
export const BUDGET_MAX = 9_999_999_999.99;

/**
 * Reads what the user typed for a budget (RG5, RG6): empty = remove the budget (`value: null`); a number >= 0 with a comma or a point, rounded
 * to the cent; anything else is refused with a message in French.
 */
export function parseBudgetInput(text: string): { value: number | null } | { error: string } {
  const t = text.trim().replace(/[\s  €]/g, '');
  if (t === '') return { value: null };
  if (!/^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/.test(t)) return { error: 'Saisissez un montant en euros' };
  const n = round2(parseFloat(t.replace(',', '.')));
  if (n < 0) return { error: 'Le budget ne peut pas être négatif' };
  if (n > BUDGET_MAX) return { error: 'Le budget ne peut pas dépasser 9 999 999 999,99 €' };
  return { value: n === 0 ? 0 : n }; // « -0 » becomes 0
}

/** Result of the copy of the budgets of the previous month (spec 0057). */
export interface BudgetCopyPlan {
  /** Civil month just before the month shown (RG1). */
  source: MonthKey;
  /** Budgets of the source month, for categories that still exist. */
  sourceCount: number;
  /** Budgets to create in the month shown: categories with a budget in the source and none in the month (RG3, RG4). */
  toCopy: CategoryBudget[];
  /** Source budgets left alone because the category already has a budget in the month (RG4). */
  ignored: number;
}

/** Computes what the copy from the previous month would create. Pure: nothing is written. */
export function planBudgetCopy(d: BudgetData, month: MonthKey): BudgetCopyPlan {
  const source = addMonths(month, -1);
  const known = new Set((d.categories ?? []).map(c => c.id));
  const fromSource = (d.categoryBudgets ?? []).filter(b => b.month === source && known.has(b.categoryId));
  const toCopy: CategoryBudget[] = [];
  for (const b of fromSource) {
    if (budgetOf(d, b.categoryId, month) === null) toCopy.push({ categoryId: b.categoryId, month, amount: b.amount });
  }
  return { source, sourceCount: fromSource.length, toCopy, ignored: fromSource.length - toCopy.length };
}

/** What applying the budget of a month to the following months would do (spec 0067). */
export interface BudgetSpreadPlan {
  /** Budget of the month shown; null = none, so nothing can be applied (RG6). */
  amount: number | null;
  /** From the month after the month shown to December of the same year; empty in December (RG7). */
  following: MonthKey[];
  /** Following months to fill: no budget for the category and not closed (RG2). */
  toFill: MonthKey[];
  /** Following months left alone because they already have a budget, 0 included (RG3). */
  kept: number;
  /** Following months without budget left alone because they are closed, alone or with their year (RG2). */
  closed: number;
}

/** Computes what « Appliquer aux mois suivants » would write. Pure: nothing is written. Each following month is counted once. */
export function planBudgetSpread(d: BudgetData, categoryId: string, month: MonthKey): BudgetSpreadPlan {
  const { year, month: index } = parseMonth(month);
  const following = Array.from({ length: 11 - index }, (_, i) => monthKey(year, index + 1 + i));
  const amount = budgetOf(d, categoryId, month);
  const toFill: MonthKey[] = [];
  let kept = 0;
  let closed = 0;
  for (const m of following) {
    if (budgetOf(d, categoryId, m) !== null) kept += 1;
    else if (isMonthLocked(d, m)) closed += 1;
    else toFill.push(m);
  }
  return { amount, following, toFill: amount === null ? [] : toFill, kept, closed };
}

/** « octobre 2026 » (lower case, for a sentence). */
export const monthInSentence = (k: MonthKey) => monthLabel(k).toLowerCase();

/** « octobre », « d’octobre » : month name with its « de » (elision before a vowel). */
export function ofMonthName(k: MonthKey): string {
  const name = MONTH_NAMES[parseMonth(k).month];
  return /^[aeiouéh]/.test(name) ? `d’${name}` : `de ${name}`;
}

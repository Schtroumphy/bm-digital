import { BUDGET_MAX } from '../domain/categoryBudgets';
import { round2 } from '../domain/format';
import { isYearClosed } from '../domain/ledger';
import type { BudgetData, PayMode, YearExtra } from '../domain/types';

/*
 * Use cases on the additions outside the budget (spec 0065). Each one changes the data it is given, or changes nothing and tells why.
 * A closed year is read only (RG14). They never touch the closing itself (RG15).
 */

export type YearExtraResult =
  | 'ok'
  /** The year is closed (RG14). */
  | 'locked'
  /** Empty label, amount not strictly positive, or no type chosen (RG3 to RG5). */
  | 'invalid'
  /** No addition with this id. */
  | 'unknown';

/** What the user typed: the amount and the type are null while missing. */
export interface YearExtraDraft {
  label: string;
  amount: number | null;
  payMode: PayMode | null;
}

/** The fields to store, or null when the draft breaks a rule. */
function checked({ label, amount, payMode }: YearExtraDraft): Pick<YearExtra, 'label' | 'amount' | 'payMode'> | null {
  const name = label.trim();
  if (!name || amount === null || payMode === null || !Number.isFinite(amount)) return null;
  const value = round2(amount);
  return value > 0 && value <= BUDGET_MAX ? { label: name, amount: value, payMode } : null;
}

export function addYearExtra(d: BudgetData, year: number, draft: YearExtraDraft, id: string): Exclude<YearExtraResult, 'unknown'> {
  if (isYearClosed(d, year)) return 'locked';
  const fields = checked(draft);
  if (!fields) return 'invalid';
  (d.yearExtras ??= []).push({ id, year, ...fields });
  return 'ok';
}

/** Changes some fields of an addition; refused as a whole when the result would be invalid, so the old values stay. */
export function updateYearExtra(d: BudgetData, id: string, patch: Partial<YearExtraDraft>): YearExtraResult {
  const extra = d.yearExtras?.find(e => e.id === id);
  if (!extra) return 'unknown';
  if (isYearClosed(d, extra.year)) return 'locked';
  const fields = checked({ ...extra, ...patch });
  if (!fields) return 'invalid';
  Object.assign(extra, fields);
  return 'ok';
}

export function deleteYearExtra(d: BudgetData, id: string): Exclude<YearExtraResult, 'invalid'> {
  const extra = d.yearExtras?.find(e => e.id === id);
  if (!extra) return 'unknown';
  if (isYearClosed(d, extra.year)) return 'locked';
  d.yearExtras = d.yearExtras!.filter(e => e.id !== id);
  // Absent = none, like the other optional lists of the model.
  if (d.yearExtras.length === 0) delete d.yearExtras;
  return 'ok';
}

import { archiveBlockers } from '../domain/archiveClosing';
import { Ledger } from '../domain/ledger';
import type { BudgetData, YearClose } from '../domain/types';

/* Use cases of the year closing: close and reopen. */

const closeOf = (d: BudgetData, year: number): YearClose => (d.closes[year] ??= { closed: false, overrides: {} });

/** Closes a year. Refused (false) while an archived envelope still holds money (spec 0070, RG17). */
export function closeYear(d: BudgetData, year: number): boolean {
  if (archiveBlockers(d, new Ledger(d), year).length > 0) return false;
  closeOf(d, year).closed = true;
  return true;
}

export function reopenYear(d: BudgetData, year: number): void {
  closeOf(d, year).closed = false;
}

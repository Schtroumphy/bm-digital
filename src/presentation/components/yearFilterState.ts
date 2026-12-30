import { ALL_MONTHS, type ComparedMonths } from '../../domain/yearColumns';
import type { YearBlockId } from '../../domain/yearView';

/** Filters of the « Tableau » tab (spec 0060). Kept by the screen, never stored: they start again from here when the Vue annuelle is left. */
export interface YearFilterState {
  /** Displayed months (0 to 11), sorted, at least one. */
  months: number[];
  hiddenBlocks: ReadonlySet<YearBlockId>;
  hideEmpty: boolean;
  totalsOnly: boolean;
  /** What the « Enveloppes » lines show (RG65); only offered, and only applied, in real mode. */
  envelopes: 'alloc' | 'spent';
  /** « Centimes »: the amounts of the table with two decimals (RG23). */
  cents: boolean;
  compare: boolean;
  /** Months picked in « Comparer »; null = the two last filled months. */
  choice: ComparedMonths | null;
}

export const initialFilters = (): YearFilterState => ({ months: [...ALL_MONTHS], hiddenBlocks: new Set(), hideEmpty: false, totalsOnly: false, envelopes: 'alloc', cents: false, compare: false, choice: null });

/** A new set with `id` added or removed. */
export function toggled<T>(set: ReadonlySet<T>, id: T): Set<T> {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);
  return next;
}

import { provisionMoves } from './envelopeArchive';
import { compareMonths, monthKey, round2 } from './format';
import type { Ledger } from './ledger';
import { periodOf } from './periods';
import type { BudgetData, Envelope } from './types';

/* What keeps a year from being closed because of the archived envelopes (spec 0070, RG17, RG18). Cash is informative and never counts. */

export interface ArchiveBlocker {
  envelope: Envelope;
  /** Provision without cash still on the envelope, > 0. */
  amount: number;
}

/**
 * The archived envelopes (archive month ≤ January N+1) that still hold a Provision: the one at the end of December N (or of the last
 * computed month before it), plus every later transfer counted by RG14, even dated after the year.
 */
export function archiveBlockers(d: BudgetData, ledger: Ledger, year: number): ArchiveBlocker[] {
  const dec = monthKey(year, 11);
  return d.envelopes.flatMap((envelope): ArchiveBlocker[] => {
    if (!envelope.archive || compareMonths(envelope.archive.from, monthKey(year + 1, 0)) > 0) return [];
    // A year closed in advance: December may not be computed yet. Start from the last computed month, then add what moved after it.
    const last = [...ledger.months].reverse().find(m => compareMonths(m, dec) <= 0 && ledger.envMonth(envelope.id, m));
    const end = periodOf(d, last ?? dec).end;
    const later = provisionMoves(d, envelope.id).filter(x => x.date > end).reduce((s, x) => s + x.amount, 0);
    const amount = round2((last ? ledger.envMonth(envelope.id, last)!.balance : 0) + later);
    return amount > 0 ? [{ envelope, amount }] : [];
  });
}

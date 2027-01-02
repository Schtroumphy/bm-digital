import { addMonths, compareMonths, monthKey, round2 } from './format';
import { inPeriod, periodOf } from './periods';
import { debitDateOf } from './internalTransfers';
import type { BudgetData, Envelope, MonthKey, PlannedItem } from './types';

/*
 * Archived envelopes (spec 0070). `Envelope.archive.from` is the first month the envelope is gone; before it, nothing changes. This file holds
 * the two rules: « is this envelope there in month M? » and « how much does a real transfer move a Provision? ». Pure functions only.
 */

/** The single rule of visibility (RG9, RG10): it depends on the month shown, never on today. */
export function isEnvelopeActive(d: BudgetData, envelopeId: string, m: MonthKey): boolean {
  const from = d.envelopes.find(e => e.id === envelopeId)?.archive?.from;
  return from === undefined || compareMonths(m, from) < 0;
}

export const activeEnvelopes = (d: BudgetData, m: MonthKey): Envelope[] => d.envelopes.filter(e => isEnvelopeActive(d, e.id, m));

/** The envelope owning this account when it is archived in month `m`; undefined for any other account. */
export const archivedEnvelopeOfAccount = (d: BudgetData, accountId: string, m: MonthKey): Envelope | undefined =>
  d.envelopes.find(e => e.accountId === accountId && !isEnvelopeActive(d, e.id, m));

/** True when a transfer of month `m` from this account counts against a Provision: from the month before the archive month on (RG14). */
export const isEmptyingSource = (d: BudgetData, accountId: string, m: MonthKey): boolean =>
  d.envelopes.some(e => e.accountId === accountId && !!e.archive && compareMonths(m, addMonths(e.archive.from, -1)) >= 0);

/** One real transfer changing the Provision of an envelope. `amount` is signed. */
export interface ProvisionMove {
  /** `YYYY-MM-DD`, the debit date of the transfer. */
  date: string;
  amount: number;
}

/**
 * The transfers that change the Provision of an envelope (RG14, RG15): those leaving an archived envelope's account, dated in the month before
 * its archive month or later. Out of the archived one, into the receiving envelope. Nothing is created nor stored (RG16).
 */
export function provisionMoves(d: BudgetData, envelopeId: string): ProvisionMove[] {
  const envelope = d.envelopes.find(e => e.id === envelopeId);
  if (!envelope) return [];
  const sources = d.envelopes.flatMap(e => (e.archive ? [{ accountId: e.accountId, start: periodOf(d, addMonths(e.archive.from, -1)).start }] : []));
  if (sources.length === 0) return [];
  return (d.accountMovements ?? []).flatMap((mv): ProvisionMove[] => {
    const source = sources.find(s => s.accountId === mv.fromAccountId);
    const out = mv.fromAccountId === envelope.accountId;
    if (!source || (!out && mv.toAccountId !== envelope.accountId)) return [];
    const date = debitDateOf(mv, d);
    return date >= source.start ? [{ date, amount: out ? -mv.amount : mv.amount }] : [];
  });
}

/** Net change of a Provision in the period of month `m`. */
export function provisionChange(d: BudgetData, envelopeId: string, m: MonthKey): number {
  const moves = provisionMoves(d, envelopeId);
  return moves.length === 0 ? 0 : round2(moves.filter(x => inPeriod(d, m, x.date)).reduce((s, x) => s + x.amount, 0));
}

/** What left the Provision in the period of month `m`, as a positive amount. */
export function provisionSent(d: BudgetData, envelopeId: string, m: MonthKey): number {
  return round2(provisionMoves(d, envelopeId).filter(x => x.amount < 0 && inPeriod(d, m, x.date)).reduce((s, x) => s - x.amount, 0));
}

/** The envelope that pays a planned expense, as displayed (RG6): none from its archive month on. The expense itself is never rewritten (RG8). */
export const plannedEnvelopeId = (d: BudgetData, p: Pick<PlannedItem, 'envelopeId' | 'year' | 'month'>): string =>
  isEnvelopeActive(d, p.envelopeId, monthKey(p.year, p.month)) ? p.envelopeId : '';

/** True when the envelope has received a transfer from the account of an archived envelope (RG23). */
export function hasReceivedFromArchived(d: BudgetData, envelopeId: string): boolean {
  const account = d.envelopes.find(e => e.id === envelopeId)?.accountId;
  const archived = new Set(d.envelopes.filter(e => e.archive && e.id !== envelopeId).map(e => e.accountId));
  return (d.accountMovements ?? []).some(mv => mv.toAccountId === account && archived.has(mv.fromAccountId));
}

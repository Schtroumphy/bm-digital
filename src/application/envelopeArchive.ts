import { hasReceivedFromArchived } from '../domain/envelopeArchive';
import { addMonths, compareMonths, currentMonthKey, monthKey, monthLabel, round2 } from '../domain/format';
import { isMonthLocked } from '../domain/ledger';
import type { BudgetData, Envelope, MonthKey, RemovedAllocations } from '../domain/types';

/*
 * Use cases « Archiver » and « Désarchiver » an envelope (spec 0070). Archiving takes the allocations from the archive month on out of the model
 * and of the months, and keeps them to give them back. No transfer is ever created (RG16). A refusal changes nothing.
 */

/** Number of months offered after the proposed one. */
const HORIZON = 12;

/**
 * First month that can be chosen: after every locked month (RG3) and after the first month the envelope exists, so that it stays visible on at
 * least one month, from which it can be unarchived (RG7).
 */
function firstArchiveMonth(d: BudgetData, e: Envelope, today: MonthKey): MonthKey {
  const opening = d.accounts.find(a => a.id === e.accountId)?.openingMonth;
  let first = d.firstMonth ?? today;
  if (opening && compareMonths(opening, first) > 0) first = opening;
  let min = addMonths(first, 1);
  const locked = [
    ...Object.keys(d.months).filter(m => isMonthLocked(d, m)),
    ...Object.entries(d.closes).filter(([, c]) => c.closed).map(([year]) => monthKey(Number(year), 11)),
  ];
  for (const m of locked) if (compareMonths(m, min) >= 0) min = addMonths(m, 1);
  return min;
}

/** The month proposed (RG2): the one after the current month, or the first possible one when that is too early. */
export function defaultArchiveMonth(d: BudgetData, envelopeId: string, today = currentMonthKey()): MonthKey {
  const e = d.envelopes.find(x => x.id === envelopeId);
  const next = addMonths(today, 1);
  if (!e) return next;
  const first = firstArchiveMonth(d, e, today);
  return compareMonths(next, first) < 0 ? first : next;
}

/** The months that can be chosen in the window. */
export function archiveMonthChoices(d: BudgetData, envelopeId: string, today = currentMonthKey()): MonthKey[] {
  const e = d.envelopes.find(x => x.id === envelopeId);
  if (!e) return [];
  const last = addMonths(defaultArchiveMonth(d, envelopeId, today), HORIZON - 1);
  const out: MonthKey[] = [];
  for (let m = firstArchiveMonth(d, e, today); compareMonths(m, last) <= 0; m = addMonths(m, 1)) out.push(m);
  return out;
}

export interface ArchivePlan {
  /** Why the envelope cannot be archived from this month, or null. */
  refusal: string | null;
  /** Allocations and cash parts that will be removed, after confirmation (RG5); zero amounts are not listed. */
  allocations: { month: MonthKey; alloc: number; cashPart: number }[];
  /** Planned expenses that will be left without envelope: a warning only (RG6). */
  planned: { count: number; total: number };
}

function refusalOf(d: BudgetData, e: Envelope, from: MonthKey, today: MonthKey): string | null {
  if (e.archive) return `« ${e.name} » est déjà archivée.`;
  if (compareMonths(from, firstArchiveMonth(d, e, today)) < 0) return `Le mois d’archive doit suivre les mois clôturés et le premier mois de l’enveloppe.`;
  const label = monthLabel(from).toLowerCase();
  if (d.transactions.some(t => (t.type === 'env' || t.type === 'envin') && t.target === e.id && compareMonths(t.month, from) >= 0))
    return `« ${e.name} » a des dépenses ou des entrées d’argent à partir de ${label}. Supprime-les ou change leur enveloppe.`;
  return null;
}

export function archivePlan(d: BudgetData, envelopeId: string, from: MonthKey, today = currentMonthKey()): ArchivePlan {
  const e = d.envelopes.find(x => x.id === envelopeId);
  if (!e) return { refusal: 'Enveloppe introuvable.', allocations: [], planned: { count: 0, total: 0 } };
  const allocations = Object.keys(d.months)
    .filter(m => compareMonths(m, from) >= 0)
    .sort(compareMonths)
    .map(month => ({ month, alloc: d.months[month].alloc[e.id] ?? 0, cashPart: d.months[month].cashPart?.[e.id] ?? 0 }))
    .filter(a => a.alloc !== 0 || a.cashPart !== 0);
  const planned = d.planned.filter(p => p.envelopeId === e.id && compareMonths(monthKey(p.year, p.month), from) >= 0);
  return {
    refusal: refusalOf(d, e, from, today),
    allocations,
    planned: { count: planned.length, total: round2(planned.reduce((s, p) => s + p.amount, 0)) },
  };
}

/** Takes the envelope out of the model and of the months from `from` on, and returns what was taken (RG5, RG11). */
function removeAllocations(d: BudgetData, envelopeId: string, from: MonthKey): RemovedAllocations {
  const removed: RemovedAllocations = { months: {} };
  const template = d.template.envAlloc[envelopeId];
  if (template !== undefined) removed.template = template;
  delete d.template.envAlloc[envelopeId];
  for (const [m, md] of Object.entries(d.months)) {
    if (compareMonths(m, from) < 0) continue;
    const alloc = md.alloc[envelopeId];
    const cashPart = md.cashPart?.[envelopeId];
    if (alloc === undefined && cashPart === undefined) continue;
    removed.months[m] = { ...(alloc === undefined ? {} : { alloc }), ...(cashPart === undefined ? {} : { cashPart }) };
    delete md.alloc[envelopeId];
    if (md.cashPart) {
      delete md.cashPart[envelopeId];
      if (Object.keys(md.cashPart).length === 0) delete md.cashPart;
    }
  }
  return removed;
}

/** Archives an envelope from `from` on (RG1 to RG6). The caller confirms the removals first. Returns the refusal, or null when done. */
export function archiveEnvelope(d: BudgetData, envelopeId: string, from: MonthKey, today = currentMonthKey()): string | null {
  const { refusal } = archivePlan(d, envelopeId, from, today);
  if (refusal) return refusal;
  const e = d.envelopes.find(x => x.id === envelopeId)!;
  e.archive = { from, removed: removeAllocations(d, envelopeId, from) };
  return null;
}

/** Cancels the archive: the removed amounts come back, except on a month closed since (RG7, RG8). False when the envelope is not archived. */
export function unarchiveEnvelope(d: BudgetData, envelopeId: string): boolean {
  const e = d.envelopes.find(x => x.id === envelopeId);
  if (!e?.archive) return false;
  const { removed } = e.archive;
  delete e.archive;
  if (removed.template !== undefined) d.template.envAlloc[e.id] = removed.template;
  for (const [m, saved] of Object.entries(removed.months)) {
    const md = d.months[m];
    if (!md || isMonthLocked(d, m)) continue;
    if (saved.alloc !== undefined) md.alloc[e.id] = saved.alloc;
    if (saved.cashPart !== undefined) (md.cashPart ??= {})[e.id] = saved.cashPart;
  }
  return true;
}

/** Why an envelope cannot be deleted because of the archive (RG23), or null. */
export function archiveDeleteRefusal(d: BudgetData, envelopeId: string): 'archived' | 'receiver' | null {
  if (d.envelopes.find(e => e.id === envelopeId)?.archive) return 'archived';
  return hasReceivedFromArchived(d, envelopeId) ? 'receiver' : null;
}

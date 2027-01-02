import { isEnvelopeActive } from '../domain/envelopeArchive';
import { monthKey } from '../domain/format';
import type { BudgetData } from '../domain/types';

/** Source of a planned expense: an envelope, or a medium-term savings line (spec 0062, RG1). */
export type PlannedSource = { envelopeId: string } | { savingsKey: string };

/** Changes the source of a planned expense: one replaces the other, and no balance, budget or entry is touched (RG12). Unknown id = nothing done. */
export function setPlannedSource(d: BudgetData, id: string, source: PlannedSource): void {
  const item = d.planned.find(p => p.id === id);
  if (!item) return;
  // An archived envelope cannot be chosen from its archive month on (spec 0070, RG10).
  if ('envelopeId' in source && !isEnvelopeActive(d, source.envelopeId, monthKey(item.year, item.month))) return;
  if ('savingsKey' in source) {
    item.envelopeId = '';
    item.savingsKey = source.savingsKey;
  } else {
    item.envelopeId = source.envelopeId;
    delete item.savingsKey;
  }
}

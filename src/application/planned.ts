import type { BudgetData } from '../domain/types';

/** Source of a planned expense: an envelope, or a medium-term savings line (spec 0062, RG1). */
export type PlannedSource = { envelopeId: string } | { savingsKey: string };

/** Changes the source of a planned expense: one replaces the other, and no balance, budget or entry is touched (RG12). Unknown id = nothing done. */
export function setPlannedSource(d: BudgetData, id: string, source: PlannedSource): void {
  const item = d.planned.find(p => p.id === id);
  if (!item) return;
  if ('savingsKey' in source) {
    item.envelopeId = '';
    item.savingsKey = source.savingsKey;
  } else {
    item.envelopeId = source.envelopeId;
    delete item.savingsKey;
  }
}

import { round2 } from '../domain/format';
import { moveInZone } from '../domain/ordering';
import type { BlockKey, BudgetData, TemplateLine } from '../domain/types';
import { CASH_ACCOUNT_ID, isEnvelopeAccount, isLineInBudget } from '../domain/bank';
import type { PaymentPatch } from './payment';

/*
 * Edition of the budget model (`BudgetData.template`) from the « Modèle » screen.
 * Only the model changes: months already created keep their own lines until the model is applied to them.
 */

/** Adds an empty line at the end of a block (or of one of its sections). */
export function addTemplateLine(d: BudgetData, block: BlockKey, key: string, section = ''): void {
  const lines = d.template.lines;
  let idx = -1;
  lines.forEach((l, i) => {
    if (l.block === block && (section === '' || l.section === section)) idx = i;
  });
  const sec = section || (idx >= 0 ? lines[idx].section : '');
  lines.splice(idx >= 0 ? idx + 1 : lines.length, 0, { key, block, section: sec, name: 'Nouvelle ligne', budget: 0 });
}

/** Edits a model line. Returns false for an unknown line or an invalid budget. */
export function updateTemplateLine(d: BudgetData, key: string, patch: Partial<Pick<TemplateLine, 'name' | 'budget'>>): boolean {
  const l = d.template.lines.find(x => x.key === key);
  if (!l || (patch.budget !== undefined && !(patch.budget >= 0))) return false;
  Object.assign(l, patch);
  if (patch.budget !== undefined) l.budget = round2(patch.budget);
  return true;
}

/**
 * Payment mode and/or account of a variable model line. An account out of the budget makes the line « hors budget » (spec 0009, RG114).
 * Only the model changes. Refused for another block, an unknown line, « Espèces » as account or an envelope's account.
 */
export function setTemplateLinePayment(d: BudgetData, key: string, patch: PaymentPatch): boolean {
  const l = d.template.lines.find(x => x.block === 'var' && x.key === key);
  if (!l) return false;
  if (patch.accountId != null && (patch.accountId === CASH_ACCOUNT_ID || !d.accounts.some(a => a.id === patch.accountId && !isEnvelopeAccount(a)))) return false;
  if (patch.payMode !== undefined) l.payMode = patch.payMode;
  if (patch.accountId === null) delete l.accountId;
  else if (patch.accountId !== undefined) l.accountId = patch.accountId;
  return true;
}

/**
 * True when the screen lists the line under the « Hors budget » sub-title of its block: variable lines paid from an account out of
 * the budget, and savings or investment lines that are transfers between accounts (both left out of the totals).
 */
export const isInTemplateOffBudgetGroup = (d: BudgetData, l: TemplateLine): boolean =>
  (l.block === 'var' || l.block === 'epa' || l.block === 'inv') && !isLineInBudget(d, { ...l, actual: null });

/**
 * The model lines a line can be swapped with, in display order (spec 0061, RG3): same block, same section, and same side of the
 * « Hors budget » group. Empty for an unknown line.
 */
export function templateLineZone(d: BudgetData, key: string): TemplateLine[] {
  const line = d.template.lines.find(l => l.key === key);
  if (!line) return [];
  const off = isInTemplateOffBudgetGroup(d, line);
  return d.template.lines.filter(l => l.block === line.block && l.section === line.section && isInTemplateOffBudgetGroup(d, l) === off);
}

/**
 * Moves a model line to `toIndex` (0 = first) among the lines of its zone. Only the order of the model changes.
 * Refused (false) for an unknown line, a position outside the zone, or when nothing moves.
 */
export function moveTemplateLine(d: BudgetData, key: string, toIndex: number): boolean {
  const inZone = new Set(templateLineZone(d, key).map(l => l.key));
  const lines = moveInZone(d.template.lines, l => inZone.has(l.key), l => l.key === key, toIndex);
  if (!lines) return false;
  d.template.lines = lines;
  return true;
}

export function deleteTemplateLine(d: BudgetData, key: string): boolean {
  const before = d.template.lines.length;
  d.template.lines = d.template.lines.filter(l => l.key !== key);
  return d.template.lines.length < before;
}

/** Default monthly allocation of an envelope in the model. Returns false for an unknown envelope or a negative amount. */
export function setTemplateAllocation(d: BudgetData, envelopeId: string, amount: number): boolean {
  const envelope = d.envelopes.find(e => e.id === envelopeId);
  if (!envelope || envelope.archive || !(amount >= 0)) return false;
  d.template.envAlloc[envelopeId] = round2(amount);
  return true;
}

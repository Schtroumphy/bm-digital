import { isAccountTransfer } from './bank';
import { envelopeLabel } from './envelopeLabel';
import { addMonths, compareMonths, monthKey, parseMonth, round2 } from './format';
import type { Ledger } from './ledger';
import type { BudgetData, MonthKey, TemplateLine } from './types';

/*
 * Planned expenses paid by a medium-term savings line (spec 0062). Read-only: nothing is stored and no balance moves (RG12).
 */

/** Sections of the savings block: the horizon of a savings line is its section. */
export const SAVINGS_SECTIONS = { LT: 'Épargne long terme', MT: 'Épargne moyen terme' } as const;

export interface SavingsSource {
  key: string;
  /** Name of the savings line, which may differ from the name of its account. */
  name: string;
  /** Colour and emoji of the dedicated account of the line (spec 0062, RG15, RG16); absent without one (RG17). */
  hue?: number;
  emoji?: string;
}

export interface SavingsAlert {
  key: string;
  /** Name of the line preceded by the emoji of its account, the same on every screen (RG16). */
  name: string;
  planned: number;
  available: number;
  missing: number;
  labels: string[];
}

/** The latest month created in the budget (« dernier mois ouvert »), or null before the first one. */
function lastOpenMonth(d: BudgetData): MonthKey | null {
  const open = Object.keys(d.months).filter(k => d.months[k].initialized).sort();
  return open.at(-1) ?? null;
}

/**
 * The savings lines a planned expense can be paid by (RG2): those of « Épargne moyen terme ». A line is read from the latest open month, or from the
 * budget model when that month does not have it, so that its name is the same whatever month is displayed (RG3). A line found in neither of them
 * no longer exists (RG10). A transfer between accounts (spec 0050) is not a savings line of the block, so it is not offered.
 * The dedicated account is read from that same line, so it does not change with the month displayed either (RG18).
 */
export function savingsSources(d: BudgetData): SavingsSource[] {
  const last = lastOpenMonth(d);
  const lines = new Map<string, TemplateLine>();
  for (const l of [...(last ? d.months[last].lines : []), ...d.template.lines]) if (!lines.has(l.key)) lines.set(l.key, l);
  return [...lines.values()]
    .filter(l => l.block === 'epa' && l.section === SAVINGS_SECTIONS.MT && !isAccountTransfer(d, l))
    .map(l => {
      const account = d.accounts.find(a => a.id === l.linkedAccountId);
      return { key: l.key, name: l.name, ...(account ? { hue: account.hue } : {}), ...(account?.emoji ? { emoji: account.emoji } : {}) };
    });
}

/** Total of the planned expenses of a month paid by a savings line. */
function plannedOn(d: BudgetData, key: string, m: MonthKey): number {
  const { year, month } = parseMonth(m);
  return round2(d.planned.filter(p => p.savingsKey === key && p.year === year && p.month === month).reduce((s, p) => s + p.amount, 0));
}

/** Balance of the line at the start of an open month, plus the payment planned that month. */
function openAvailable(d: BudgetData, ledger: Ledger, key: string, m: MonthKey): number {
  const budget = d.months[m].lines.find(l => l.key === key)?.budget ?? 0;
  return round2((ledger.accMonth(key, m)?.start ?? 0) + budget);
}

/**
 * What a savings line can pay in a month, before that month's planned expenses.
 * Open month (RG4): balance at the start of the month + planned payment; what is already entered in the month changes nothing.
 * Month after the latest open one (RG5): the balance left is carried from month to month (never below 0), and each month adds the payment of the
 * budget model. Null for a month that is not open and not after the latest open one.
 */
export function savingsAvailable(d: BudgetData, ledger: Ledger, key: string, year: number, month: number): number | null {
  const m = monthKey(year, month);
  if (d.months[m]?.initialized) return openAvailable(d, ledger, key, m);
  const last = lastOpenMonth(d);
  if (!last || compareMonths(m, last) < 0) return null;
  let left = Math.max(0, openAvailable(d, ledger, key, last) - plannedOn(d, key, last));
  const payment = d.template.lines.find(l => l.key === key)?.budget ?? 0;
  for (let k = addMonths(last, 1); ; k = addMonths(k, 1)) {
    const available = round2(left + payment);
    if (k === m) return available;
    left = Math.max(0, available - plannedOn(d, key, k));
  }
}

/** Savings lines whose planned expenses of the month exceed what they can pay (RG6). A deleted line raises none (RG10). */
export function savingsAlerts(d: BudgetData, ledger: Ledger, year: number, month: number): SavingsAlert[] {
  return savingsSources(d).flatMap(source => {
    const { key } = source;
    const items = d.planned.filter(p => p.savingsKey === key && p.year === year && p.month === month);
    const planned = plannedOn(d, key, monthKey(year, month));
    if (planned <= 0) return [];
    const available = savingsAvailable(d, ledger, key, year, month);
    if (available === null || planned <= available) return [];
    return [{ key, name: envelopeLabel(source), planned, available, missing: round2(planned - available), labels: items.map(p => p.label) }];
  });
}

import { assignedToSavingsNet, lineTransferredNet } from './lineActuals';
import { isLineInBudget, isOnMainAccount, isSavingsBlock, isTransactionInBudget } from './bank';
import { addMonths, compareMonths, parseMonth, round2 } from './format';
import { savingsFundedTransactions } from './savingsFunded';
import { accounts, isYearClosed, Ledger, monthAlloc, monthLines } from './ledger';
import type { BlockKey, BudgetData, Line, MonthKey } from './types';

/** Blocks where getting more than budgeted is favourable. */
export const isIncomeLike = (b: BlockKey) => b === 'rev' || b === 'epa' || b === 'inv';

const sum = (xs: number[]) => round2(xs.reduce((a, b) => a + b, 0));

/** Écart: positive when favourable. Null while the actual is not entered. */
export function lineGap(l: Line): number | null {
  if (l.actual === null) return null;
  return round2(isIncomeLike(l.block) ? l.actual - l.budget : l.budget - l.actual);
}

/**
 * Restant of a variable line: what is left to spend (budget − actual), an empty actual counting for 0.
 * Same value as the écart of a variable line, but defined even before any expense (spec 0008, RG9, RG11).
 */
export const lineRemaining = (l: Line): number => round2(l.budget - (l.actual ?? 0));

export function blockTotals(lines: Line[], block: BlockKey) {
  const ls = lines.filter(l => l.block === block);
  const budget = sum(ls.map(l => l.budget));
  const actual = sum(ls.map(l => l.actual ?? 0));
  return { budget, actual, gap: round2(isIncomeLike(block) ? actual - budget : budget - actual) };
}

/** The month's lines that count in the budget figures: those of an out-of-budget account are left out (RG17). */
export const budgetLines = (d: BudgetData, m: MonthKey): Line[] => monthLines(d, m).filter(l => isLineInBudget(d, l));

/** « Restant des variables »: budget − actual of the variable lines that count in the budget (a line out of the budget is informative, spec 0009, RG106). */
export function variableRemaining(d: BudgetData, m: MonthKey): number {
  const t = blockTotals(budgetLines(d, m), 'var');
  return round2(t.budget - t.actual);
}

/** The plan of the month: budgeted income − budgeted expenses (envelope allocations included) − budgeted savings. */
function remainingToPlace(d: BudgetData, m: MonthKey): number {
  const lines = budgetLines(d, m);
  const b = (k: BlockKey) => blockTotals(lines, k).budget;
  const allocSum = sum(Object.values(monthAlloc(d, m)));
  return round2(b('rev') - (b('cre') + b('fix') + b('var') + allocSum) - (b('epa') + b('inv')));
}

/**
 * Money the user can place now (RG1): the planned « Reste à placer », minus the
 * budgets of income that does not land on the main account, plus the income
 * gaps of the main account, minus what is paid into savings and investments
 * beyond (or short of) their budget. Null for a month that is not initialized (RG9).
 */
export function availableReal(d: BudgetData, m: MonthKey): number | null {
  return availableRealBreakdown(d, m)?.total ?? null;
}

/** The four terms of `availableReal` (shown in its explanation); null for a month that is not initialized. */
export function availableRealBreakdown(d: BudgetData, m: MonthKey): { remaining: number; elsewhere: number; mainGaps: number; paidIn: number; paidInSavings: number; paidInInvest: number; total: number } | null {
  if (!d.months[m]?.initialized) return null;
  const lines = budgetLines(d, m);
  const income = lines.filter(l => l.block === 'rev');
  const remaining = remainingToPlace(d, m);
  const elsewhere = sum(income.filter(l => !isOnMainAccount(d, l.accountId)).map(l => l.budget));
  const mainGaps = sum(income.filter(l => isOnMainAccount(d, l.accountId)).map(l => lineGap(l) ?? 0));
  // Only what was transferred INTO a savings/investment line counts (amended 2026-11-21): the expenses and transfers out of its account do not make more
  // money available. Every line counts, one with nothing transferred as « 0 − budget »: the gap is « viré − budget » per block (savings, investments).
  const paidGap = (block: 'epa' | 'inv') => sum(lines.filter(l => l.block === block).map(l => round2((lineTransferredNet(d, m, l) ?? 0) - l.budget)));
  const paidInSavings = paidGap('epa');
  const paidInInvest = paidGap('inv');
  const paidIn = round2(paidInSavings + paidInInvest);
  return { remaining, elsewhere, mainGaps, paidIn, paidInSavings, paidInInvest, total: round2(remaining - elsewhere + mainGaps - paidIn) };
}

/**
 * Budgets of the savings/investment lines that have no actual yet, month by month from `from` to `to`
 * (months not initialized or closed count 0), for the lines picked by `keep` (RG22bis: only these lines fall back to their budget).
 */
function pendingBudgets(d: BudgetData, ledger: Ledger, from: MonthKey, to: MonthKey, keep: (l: Line) => boolean): number {
  let total = 0;
  for (const k of ledger.months) {
    if (compareMonths(k, from) < 0 || compareMonths(k, to) > 0) continue;
    const md = d.months[k];
    // A closed month is over: a transfer it did not make will not happen, so its budget no longer stands for money still to come.
    if (!md?.initialized || md.closed) continue;
    for (const l of md.lines) if (isSavingsBlock(l.block) && l.actual === null && keep(l)) total += l.budget;
  }
  return round2(total);
}

/** First month the estimate accumulates from: the first of the budget, or the January after the latest closed year up to `m` (RG22ter). */
function accumulationStart(d: BudgetData, ledger: Ledger, m: MonthKey): MonthKey {
  let start = ledger.months[0];
  for (const k of ledger.months) {
    if (compareMonths(k, m) > 0) break;
    const { year, month } = parseMonth(k);
    if (month === 0 && isYearClosed(d, year - 1)) start = k;
  }
  return start;
}

/**
 * Estimated end-of-month balance shown for a savings/investment line (spec 0007, RG20 to RG23), with the
 * key of what it measures: the dedicated bank account, or the line's own account when it has none.
 * It is the real balance of the Ledger plus the budgets of the lines still without an actual, over every
 * month since the account opened (or since the last closed year, or the last statement for a line without
 * dedicated account). An actual replaces the budget of its month. Null when the month is not initialized
 * or the dedicated account is not open yet. The Ledger itself is untouched.
 */
export function estimatedBalance(d: BudgetData, ledger: Ledger, m: MonthKey, l: Line): { subject: string; value: number } | null {
  const md = d.months[m];
  if (!md?.initialized || !isSavingsBlock(l.block)) return null;
  const restart = accumulationStart(d, ledger, m);
  if (l.linkedAccountId) {
    const id = l.linkedAccountId;
    const bank = ledger.bankMonth(id, m);
    const opening = d.accounts.find(a => a.id === id)?.openingMonth;
    if (!bank || !opening) return null;
    const from = compareMonths(opening, restart) > 0 ? opening : restart;
    return { subject: `bank:${id}`, value: round2(bank.balance + pendingBudgets(d, ledger, from, m, x => x.linkedAccountId === id)) };
  }
  const acc = ledger.accMonth(l.key, m);
  if (!acc) return null;
  // A statement restarts the line's balance: budgets up to its month no longer count.
  let from = restart;
  for (const k of ledger.months) {
    if (compareMonths(k, m) > 0) break;
    if (d.statements[k]?.[l.key] === undefined) continue;
    // A statement only counts when it moves the starting point forward (a closed year may have restarted it later).
    const next = addMonths(k, 1);
    if (compareMonths(next, from) > 0) from = next;
  }
  return { subject: `line:${l.key}`, value: round2(acc.balance + pendingBudgets(d, ledger, from, m, x => x.key === l.key)) };
}

/** Sum of the estimated balances of a block's lines; an account shared by several lines counts once (RG24). */
export function estimatedBalanceTotal(d: BudgetData, ledger: Ledger, m: MonthKey, block: BlockKey): number {
  const bySubject = new Map<string, number>();
  for (const l of monthLines(d, m).filter(x => x.block === block)) {
    const e = estimatedBalance(d, ledger, m, l);
    if (e) bySubject.set(e.subject, e.value);
  }
  return sum([...bySubject.values()]);
}

/**
 * « Écart dépenses » (spec 0038): budget − actual over credits, fixed and variable expenses. Positive = spent less than planned.
 * A line without an actual counts at its budget (gap 0), as when the month is validated. Income is not involved.
 */
function expenseGap(d: BudgetData, m: MonthKey): number {
  const lines = budgetLines(d, m);
  const spent = lines.filter(l => l.block === 'cre' || l.block === 'fix' || l.block === 'var');
  return sum(spent.map(l => l.budget - (l.actual ?? l.budget)));
}

/**
 * « Écart épargne » (spec 0038): actual − budget over savings and investments. Positive = saved more than planned.
 * Envelope allocations are part of the definition but have no actual: they count at their budget, so they add 0.
 */
function savingsGap(d: BudgetData, m: MonthKey): number {
  const lines = budgetLines(d, m).filter(l => l.block === 'epa' || l.block === 'inv');
  return sum(lines.map(l => (l.actual ?? l.budget) - l.budget));
}

export interface MonthSummary {
  /** Budget − actual of credits, fixed and variable expenses; positive = spent less than planned. */
  expenseGap: number;
  /** Actual − budget of savings and investments; positive = saved more than planned. */
  savingsGap: number;
  income: number;
  expenses: number;
  savings: number;
  remaining: number;
  /** Money that can really be placed now; null while the month is not initialized. */
  availableReal: number | null;
  /** Savings + investments + monthly envelope allocations, as budgeted. */
  grossSavings: number;
  /** Real savings over income, in %. */
  savingsRate: number;
  /** Gross savings over income, in %. */
  grossSavingsRate: number;
  paidIn: number;
  envelopeSpent: number;
  savingsOut: number;
  /** Expenses paid from a savings account and categorised by a savings line (`epd`, spec 0035): they lower the real savings, never the available money. */
  fundedBySavings: number;
  /** Real expenses of the month: actuals of the credit, fixed and variable lines plus the expenses funded by savings (spec 0035, RG6). Budgets are untouched. */
  expensesReal: number;
  realSavings: number;
  /** Sum of the balances of every `inv` line at the end of the month (« Total global » of the Investissements block). */
  investTotal: number;
}

export function monthSummary(d: BudgetData, ledger: Ledger, m: MonthKey): MonthSummary {
  const lines = budgetLines(d, m);
  const b = (k: BlockKey) => blockTotals(lines, k).budget;
  const allocSum = sum(Object.values(monthAlloc(d, m)));
  const income = b('rev');
  // Envelope allocations are counted once, in the gross savings: Dépenses + Épargne budgétisée = Revenus when nothing is left to place.
  const expenses = round2(b('cre') + b('fix') + b('var'));
  const savings = round2(b('epa') + b('inv'));
  const paidIn = round2(blockTotals(lines, 'epa').actual + blockTotals(lines, 'inv').actual);
  const txs = d.transactions.filter(t => t.month === m && isTransactionInBudget(d, t));
  // Net spending of the envelopes: expenses minus the money that came back to them (spec 0036, RG6).
  const envelopeSpent = round2(sum(txs.filter(t => t.type === 'env').map(t => t.amount)) - sum(txs.filter(t => t.type === 'envin').map(t => t.amount)));
  const savingsOut = sum(txs.filter(t => t.type === 'epa').map(t => t.amount));
  const fundedBySavings = sum(savingsFundedTransactions(d, m).map(t => t.amount));
  const expensesReal = round2(blockTotals(lines, 'cre').actual + blockTotals(lines, 'fix').actual + blockTotals(lines, 'var').actual + fundedBySavings);
  const rate = (v: number) => (income ? (v / income) * 100 : 0);
  const grossSavings = round2(savings + allocSum);
  // Operations paid by another account on behalf of a savings account lower the real savings, like an expense funded by savings (spec 0028, RG26).
  const realSavings = round2(grossSavings - envelopeSpent - savingsOut - fundedBySavings - assignedToSavingsNet(d, m));
  const bal = (key: string) => ledger.accMonth(key, m)?.balance ?? 0;
  return {
    expenseGap: expenseGap(d, m),
    savingsGap: savingsGap(d, m),
    income,
    expenses,
    savings,
    remaining: remainingToPlace(d, m),
    availableReal: availableReal(d, m),
    grossSavings,
    savingsRate: rate(realSavings),
    grossSavingsRate: rate(grossSavings),
    paidIn,
    envelopeSpent,
    savingsOut,
    fundedBySavings,
    expensesReal,
    realSavings,
    investTotal: sum(accounts(d).filter(a => a.block === 'inv').map(a => bal(a.key))),
  };
}

export interface TemplateSummary {
  /** Same plan as the month's « Reste à placer », computed on the budget model. */
  remaining: number;
  /** (épargnes + investissements + allocations) / revenus, as the month's gross savings rate. */
  savingsRate: number;
}

/** Indications of the budget model: what a month created from it would show. */
export function templateSummary(d: BudgetData): TemplateSummary {
  const lines = d.template.lines.map((l): Line => ({ ...l, actual: null })).filter(l => isLineInBudget(d, l));
  const b = (k: BlockKey) => blockTotals(lines, k).budget;
  const allocSum = sum(Object.values(d.template.envAlloc));
  const income = b('rev');
  const saved = round2(b('epa') + b('inv') + allocSum);
  return {
    remaining: round2(income - (b('cre') + b('fix') + b('var') + allocSum) - (b('epa') + b('inv'))),
    savingsRate: income ? (saved / income) * 100 : 0,
  };
}

export interface EnvelopeAlert {
  envelopeId: string;
  planned: number;
  available: number;
  missing: number;
  labels: string[];
}

/** Envelopes whose planned expenses for the month exceed what they can spend. */
export function envelopeAlerts(d: BudgetData, ledger: Ledger, year: number, month: number): EnvelopeAlert[] {
  const out: EnvelopeAlert[] = [];
  for (const e of d.envelopes) {
    const items = d.planned.filter(p => p.envelopeId === e.id && p.year === year && p.month === month);
    if (!items.length) continue;
    const planned = sum(items.map(p => p.amount));
    const available = ledger.envAvailable(e.id, year, month);
    if (available !== null && planned > available)
      out.push({ envelopeId: e.id, planned, available, missing: round2(planned - available), labels: items.map(p => p.label) });
  }
  return out;
}

/** Popover figures for a line: year-to-date budget and actual (the first month equals its own cells), and the previous month's écart (restant for a variable line). */
export function lineHistory(d: BudgetData, m: MonthKey, key: string) {
  const { year } = parseMonth(m);
  let cumul = 0;
  let cumulBudget = 0;
  for (const [k, md] of Object.entries(d.months)) {
    if (!md.initialized || parseMonth(k).year !== year || compareMonths(k, m) > 0) continue;
    const line = md.lines.find(l => l.key === key);
    cumul += line?.actual ?? 0;
    cumulBudget += line?.budget ?? 0;
  }
  const prev = d.months[addMonths(m, -1)];
  const pl = prev?.initialized ? prev.lines.find(l => l.key === key) : undefined;
  return { cumul: round2(cumul), cumulBudget: round2(cumulBudget), prevGap: pl ? (pl.block === 'var' ? lineRemaining(pl) : lineGap(pl)) : null };
}

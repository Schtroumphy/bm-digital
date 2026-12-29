import { blockTotals, budgetLines, monthSummary } from './budget';
import { isTransactionInBudget } from './bank';
import { categoryBreakdown, isCategorizableType } from './categories';
import { budgetOf } from './categoryBudgets';
import { wealthAt } from './dashboard';
import { envelopeLabel } from './envelopeLabel';
import { compareMonths, monthKey, parseMonth, round2 } from './format';
import { goalsOfYear, goalView, type GoalStatus } from './goals';
import { bankDateOf } from './lineExpenses';
import { monthAlloc, type Ledger } from './ledger';
import type { BudgetData, GoalKind, MonthKey } from './types';

/*
 * Bilan annuel (spec 0058, phase 1). Read-only assembly of existing calculations (`monthSummary`, `categoryBreakdown`, `goalView`, `wealthAt`, the
 * envelope months of the Ledger): nothing is stored. The screen only displays what `yearReport` returns, which holds no bank label and no
 * account name, so the same value can later be sent to the AI as it is (phase 2).
 */

/** Number of months over budget from which a category or an envelope is a « dérive récurrente » (RG7). */
export const DRIFT_MONTHS = 3;
/** Categories listed in the « Top » table (RG5). */
export const TOP_CATEGORIES = 5;

const inYear = (month: MonthKey, year: number) => parseMonth(month).year === year;

/** Years the selector offers (RG1): every year that has at least one entry (transaction or transfer) or one budget (initialized month, category budget). Ascending. */
export function reportYears(d: BudgetData): number[] {
  const years = new Set<number>();
  for (const t of d.transactions) years.add(parseMonth(t.month).year);
  for (const m of d.accountMovements ?? []) years.add(parseMonth(m.month).year);
  for (const [k, md] of Object.entries(d.months)) if (md.initialized) years.add(parseMonth(k).year);
  for (const b of d.categoryBudgets ?? []) years.add(parseMonth(b.month).year);
  return [...years].sort((a, b) => a - b);
}

/** Year shown when the screen opens (RG1): the current year when it is offered, else the most recent one; null without any data. */
export function defaultReportYear(years: number[], today: string): number | null {
  const current = +today.slice(0, 4);
  return years.includes(current) ? current : (years[years.length - 1] ?? null);
}

export interface ReportMonth {
  month: MonthKey;
  /** The month has figures: initialized and not in the future (RG2). A future month stays empty and out of the averages. */
  known: boolean;
  income: number | null;
  expenses: number | null;
  /** Income − expenses. */
  balance: number | null;
  /** Balance over income, in %; null without income. */
  rate: number | null;
}

/** Totals or averages of the months that have figures (RG4). */
export interface ReportTotals {
  income: number;
  expenses: number;
  balance: number;
  rate: number | null;
}

export interface ReportWealth {
  /** Month whose end gives the value of 1 January (December of the previous year). */
  startMonth: MonthKey;
  start: number | null;
  end: number | null;
  /** `YYYY-MM-DD` the end value is read at: today for the current year, else the last day of the last known month; null without end value. */
  endDate: string | null;
  /** Null when the start or the end is unknown: « non disponible », never 0 (RG3). `pct` is null when the start is not above 0. */
  change: { amount: number; pct: number | null } | null;
  /**
   * Wealth over the year, oldest first (RG22): 1 January when known, then the end of every month that has figures (the current month at today's date).
   * Same `wealthAt` as `start` and `end`, so the curve and the three figures always agree.
   */
  points: { date: string; amount: number }[];
}

export interface ReportCategoryRow {
  id: string;
  name: string;
  emoji?: string;
  /** Sum of the monthly budgets of the months that have figures; null when the category has none (not the same as 0). */
  budget: number | null;
  actual: number;
  /** Actual − budget; null without budget. Positive = over the budget. */
  gap: number | null;
}

export interface ReportEnvelopeRow {
  id: string;
  /** Name preceded by its emoji (spec 0056). */
  label: string;
  /** Sum of the monthly allocations. */
  budget: number;
  /** Net spending of the envelope over the year. */
  actual: number;
  gap: number;
}

export interface ReportGoal {
  id: string;
  name: string;
  kind: GoalKind;
  status: GoalStatus;
  /** « Atteint »: target reached, or ceiling not exceeded (RG6). */
  reached: boolean;
  /** Progress in %, 0 to 100. */
  pct: number;
}

export interface ReportDrift {
  kind: 'category' | 'envelope';
  name: string;
  /** Number of months where the real exceeds the budget. */
  months: number;
}

export interface ReportOverrun {
  month: MonthKey;
  /** Envelopes whose spending exceeds their allocation that month; can be empty (the overrun then comes from the budget lines). */
  envelopes: string[];
}

export interface ReportHighlights {
  /** Months with the highest and lowest balance; null when fewer than two months have figures or the balances are equal (RG7). */
  bestMonth: { month: MonthKey; balance: number } | null;
  worstMonth: { month: MonthKey; balance: number } | null;
  /** The single biggest expense: amount, category and date only, never the bank label (RG7). */
  biggestExpense: { amount: number; category: string | null; date: string } | null;
  drifts: ReportDrift[];
  overruns: ReportOverrun[];
}

export interface YearReport {
  year: number;
  /** The year has at least one entry or one budget (RG1). */
  hasData: boolean;
  /** Current (or future) year: figures are partial (RG2). */
  provisional: boolean;
  /** The previous calendar year has data (an entry or a budget): the analysis is told there is none to compare with (spec 0058, RG19). */
  previousYearAvailable: boolean;
  months: ReportMonth[];
  /** Null when no month has figures. */
  totals: ReportTotals | null;
  averages: ReportTotals | null;
  wealth: ReportWealth;
  topCategories: ReportCategoryRow[];
  envelopes: ReportEnvelopeRow[];
  goals: ReportGoal[];
  highlights: ReportHighlights;
}

const rateOf = (balance: number, income: number): number | null => (income > 0 ? round2((balance / income) * 100) : null);

const lastDayOf = (m: MonthKey): string => {
  const { year, month } = parseMonth(m);
  return `${m}-${String(new Date(year, month + 1, 0).getDate()).padStart(2, '0')}`;
};

/** Whether a goal counts as reached (RG6): a ceiling must not be exceeded, any other goal must be « Atteint ». */
const goalReached = (kind: GoalKind, status: GoalStatus, current: number, target: number): boolean => (kind === 'cap' ? current <= target : status === 'Atteint');

/** Year report of `year`. `today` is `YYYY-MM-DD`, injected so the result does not depend on the clock. */
export function yearReport(d: BudgetData, ledger: Ledger, year: number, today: string): YearReport {
  const todayMonth = today.slice(0, 7);
  const keys = Array.from({ length: 12 }, (_, i) => monthKey(year, i));
  const known = keys.map(k => !!d.months[k]?.initialized && compareMonths(k, todayMonth) <= 0);
  const knownKeys = keys.filter((_, i) => known[i]);

  // RG4: real income and real expenses, like the dashboard. Transfers and envelope entries never reach these figures.
  const months: ReportMonth[] = keys.map((k, i) => {
    if (!known[i]) return { month: k, known: false, income: null, expenses: null, balance: null, rate: null };
    const income = blockTotals(budgetLines(d, k), 'rev').actual;
    const expenses = monthSummary(d, ledger, k).expensesReal;
    const balance = round2(income - expenses);
    return { month: k, known: true, income, expenses, balance, rate: rateOf(balance, income) };
  });
  const filled = months.filter(m => m.known);
  const sum = (f: (m: ReportMonth) => number) => round2(filled.reduce((a, m) => a + f(m), 0));
  const totalsOf = (div: number): ReportTotals => {
    const income = round2(sum(m => m.income!) / div);
    const expenses = round2(sum(m => m.expenses!) / div);
    const balance = round2(income - expenses);
    return { income, expenses, balance, rate: rateOf(balance, income) };
  };
  const totals = filled.length ? totalsOf(1) : null;
  const averages = filled.length ? totalsOf(filled.length) : null;

  const startMonth = monthKey(year - 1, 11);
  const lastKnown = knownKeys[knownKeys.length - 1] ?? null;
  const start = d.months[startMonth]?.initialized ? wealthAt(d, ledger, startMonth).total : null;
  const end = lastKnown ? wealthAt(d, ledger, lastKnown).total : null;
  const provisional = year >= +todayMonth.slice(0, 4);
  const change = start === null || end === null ? null : { amount: round2(end - start), pct: start > 0 ? ((end - start) / start) * 100 : null };
  const dateOf = (m: MonthKey) => (m === todayMonth ? today : lastDayOf(m));
  const points = [
    ...(start === null ? [] : [{ date: `${year}-01-01`, amount: start }]),
    ...knownKeys.map(k => ({ date: dateOf(k), amount: wealthAt(d, ledger, k).total })),
  ];
  const wealth: ReportWealth = { startMonth, start, end, endDate: lastKnown ? dateOf(lastKnown) : null, change, points };

  // Categories: real from the same breakdown as the « Analyse » tab, budget from the category budgets (spec 0054), both over the months with figures.
  const breakdowns = knownKeys.map(k => ({ month: k, b: categoryBreakdown(d, k) }));
  const categories = (d.categories ?? []).map(c => {
    const perMonth = breakdowns.map(({ month, b }) => ({ actual: b.rows.find(r => r.category!.id === c.id)?.amount ?? 0, budget: budgetOf(d, c.id, month) }));
    const budgets = perMonth.filter(p => p.budget !== null).map(p => p.budget as number);
    const actual = round2(perMonth.reduce((a, p) => a + p.actual, 0));
    const budget = budgets.length ? round2(budgets.reduce((a, v) => a + v, 0)) : null;
    const overMonths = perMonth.filter(p => p.budget !== null && p.actual > p.budget).length;
    const row: ReportCategoryRow = { id: c.id, name: c.name, ...(c.emoji ? { emoji: c.emoji } : {}), budget, actual, gap: budget === null ? null : round2(actual - budget) };
    return { row, overMonths };
  });
  const topCategories = categories
    .map(c => c.row)
    .filter(r => r.actual > 0)
    .sort((a, b) => b.actual - a.actual || a.name.localeCompare(b.name, 'fr'))
    .slice(0, TOP_CATEGORIES);

  // Envelopes: allocation = budget, net spending = real (same reading as the Vue annuelle).
  const envPerMonth = d.envelopes.map(e => ({
    e,
    perMonth: knownKeys.map(k => ({ month: k, budget: monthAlloc(d, k)[e.id] ?? 0, actual: ledger.envMonth(e.id, k)?.spent ?? 0 })),
  }));
  const envelopes: ReportEnvelopeRow[] = envPerMonth
    .map(({ e, perMonth }) => {
      const budget = round2(perMonth.reduce((a, p) => a + p.budget, 0));
      const actual = round2(perMonth.reduce((a, p) => a + p.actual, 0));
      return { id: e.id, label: envelopeLabel(e), budget, actual, gap: round2(actual - budget) };
    })
    .sort((a, b) => b.gap - a.gap || a.label.localeCompare(b.label, 'fr'));

  const goals: ReportGoal[] = goalsOfYear(d, year).map(g => {
    const v = goalView(d, ledger, g, todayMonth);
    return { id: g.id, name: g.name, kind: g.kind, status: v.status, reached: goalReached(g.kind, v.status, v.current, v.target), pct: v.pct };
  });

  const highlights = highlightsOf(d, ledger, year, months, categories, envPerMonth);
  const years = reportYears(d);
  return { year, hasData: years.includes(year), provisional, previousYearAvailable: years.includes(year - 1), months, totals, averages, wealth, topCategories, envelopes, goals, highlights };
}

function highlightsOf(
  d: BudgetData,
  ledger: Ledger,
  year: number,
  months: ReportMonth[],
  categories: { row: ReportCategoryRow; overMonths: number }[],
  envPerMonth: { e: BudgetData['envelopes'][number]; perMonth: { month: MonthKey; budget: number; actual: number }[] }[],
): ReportHighlights {
  const filled = months.filter(m => m.known);
  // Best and worst month: first one in the calendar order on a tie; nothing to compare with fewer than two months or no difference.
  const best = filled.reduce<ReportMonth | null>((a, m) => (a === null || m.balance! > a.balance! ? m : a), null);
  const worst = filled.reduce<ReportMonth | null>((a, m) => (a === null || m.balance! < a.balance! ? m : a), null);
  const comparable = filled.length >= 2 && best !== null && worst !== null && best.balance !== worst.balance;

  // Biggest expense: one operation, from the same selection as the category breakdown (budget expenses only).
  const expenses = d.transactions.filter(t => inYear(t.month, year) && isCategorizableType(t.type) && isTransactionInBudget(d, t) && t.amount > 0);
  const top = expenses.reduce<(typeof expenses)[number] | null>((a, t) => {
    if (a === null || t.amount > a.amount) return t;
    return t.amount === a.amount && bankDateOf(t, d) < bankDateOf(a, d) ? t : a;
  }, null);
  const biggestExpense = top ? { amount: top.amount, category: (d.categories ?? []).find(c => c.id === top.categoryId)?.name ?? null, date: bankDateOf(top, d) } : null;

  const drifts: ReportDrift[] = [
    ...categories.filter(c => c.overMonths >= DRIFT_MONTHS).map(c => ({ kind: 'category' as const, name: c.row.name, months: c.overMonths })),
    ...envPerMonth
      .map(({ e, perMonth }) => ({ kind: 'envelope' as const, name: envelopeLabel(e), months: perMonth.filter(p => p.actual > p.budget).length }))
      .filter(x => x.months >= DRIFT_MONTHS),
  ].sort((a, b) => b.months - a.months || a.name.localeCompare(b.name, 'fr'));

  // Overrun month: total real expenses above the total budgeted expenses of the month (same notions as the dashboard).
  const overruns: ReportOverrun[] = filled
    .filter(m => m.expenses! > monthSummary(d, ledger, m.month).expenses)
    .map(m => ({
      month: m.month,
      envelopes: envPerMonth.filter(({ perMonth }) => perMonth.some(p => p.month === m.month && p.actual > p.budget)).map(({ e }) => envelopeLabel(e)),
    }));

  return {
    bestMonth: comparable ? { month: best.month, balance: best.balance! } : null,
    worstMonth: comparable ? { month: worst.month, balance: worst.balance! } : null,
    biggestExpense,
    drifts,
    overruns,
  };
}

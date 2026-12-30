import { blockTotals, budgetLines, envelopeAlerts, lineRemaining, monthSummary, variableRemaining, type MonthSummary } from './budget';
import { savingsAlerts } from './savingsPlan';
import { assignedOperations, assignedTotals, monthAssignedSummary, type AssignedSummary } from './assignedOperations';
import { envelopeAccountAt, isAccountTransfer, isLineInBudget, kindOf, lineDisplayName } from './bank';
import { periodTest } from './bankMovements';
import { creditDateOf, debitDateOf } from './internalTransfers';
import { envelopeAccountTotal, envelopeConsumption } from './envelopeCash';
import { effectiveDueDay } from './checkoff';
import { isLate, leftOfAllocation, leftOfLine } from './comingUp';
import { currentYear, firstGoalOfKind, goalView, referenceMonth, summaryGoals, type GoalView } from './goals';
import { addMonths, compareMonths, parseMonth, round2 } from './format';
import { accounts, isMonthLocked, monthAlloc, monthLines, type Ledger } from './ledger';
import { releveFailures } from './releve';
import type { BudgetData, MonthKey, MonthNote } from './types';
import { envelopeLabel } from './envelopeLabel';

/*
 * Tableau de bord (spec 0027). Pure assembly of existing calculations (`monthSummary`, `goalView`, `envelopeAlerts`, `leftOfLine`,
 * `isLate`, `variableRemaining`): nothing is recomputed here, the screen only displays what `dashboardView` returns.
 */

/** KPI band, as budgeted like the Budget screen (RG3). */
export interface DashboardKpis {
  remaining: number;
  /** Money really available to place; null while unknown. */
  availableReal: number | null;
  income: number;
  /** Sum of the actuals of the revenue lines. */
  incomeActual: number;
  expenses: number;
  /** Real expenses of the month, with the ones funded by savings (spec 0035, RG6). */
  expensesReal: number;
  variableRemaining: number;
  /** Real savings rate, in %. */
  savingsRate: number;
  /** Target of the first savings rate goal of the current year (spec 0032); null when there is none. */
  savingsRateTarget: number | null;
  grossSavings: number;
  realSavings: number;
  /** Real minus gross savings. */
  savingsVsGross: number;
}

export type DonutId = 'cre' | 'var' | 'epa' | 'remaining' | 'fix' | 'env' | 'inv';

export interface DonutSlice {
  id: DonutId;
  label: string;
  amount: number;
  /** Share of the income in %; null when the income is 0 (« — »). */
  pct: number | null;
  /** False for a negative amount (a negative « Reste à placer » stays in the legend only) or when the income is 0. */
  drawn: boolean;
}

/** « Où va chaque euro de revenu » (RG4): slices in legend order (left column then right column). */
export interface DashboardDonut {
  income: number;
  slices: DonutSlice[];
}

export interface VariableRow {
  key: string;
  name: string;
  budget: number;
  actual: number | null;
  /** Share consumed in %, from 0 to 100. */
  consumed: number;
  /** Budget minus actual; red when it is 0 or below (RG5). */
  remaining: number;
}

export interface DashboardVariables {
  remaining: number;
  budget: number;
  /** Variable expenses of the month marked « hors budget » (spec 0031): listed for information, counted neither in `remaining` nor in the rows. Null when there are none. */
  offBudget: number | null;
  rows: VariableRow[];
}

export interface EnvelopeRow {
  id: string;
  name: string;
  hue: number;
  balance: number;
  /** Virtual part of the balance (the envelope's account), shown when hovering the row. */
  virtual: number;
  /** Cash part of the balance, shown when hovering the row. */
  cash: number;
  /** Spent in the month, shown when hovering the bar. */
  spent: number;
  /** Balance available at the start of the month, the month's allocation included. */
  start: number;
  /** start − spent: what the bar shows, whatever is allocated in the month. */
  remaining: number;
  /** Share consumed in %, from 0 to 100: spent in the month over the starting balance (a provision). */
  consumed: number;
}

export interface DashboardEnvelopes {
  /** Sum of the balances shown on the rows. */
  total: number;
  /** Allocations of the month. */
  allocated: number;
  rows: EnvelopeRow[];
}

export interface YearlyMonth {
  /** 0 = January. */
  month: number;
  amount: number;
  selected: boolean;
}

/** « Dépenses prévues sur l'année » (RG9): planned expenses of the chosen month's year, all sources together. */
export interface DashboardYearly {
  year: number;
  months: YearlyMonth[];
  total: number;
  average: number;
}

/** An envelope or a savings line whose planned expenses exceed what it can pay (same figures as the Budget, RG10; spec 0062, RG6). */
export interface DashboardAlert {
  kind: 'envelope' | 'savings';
  /** Envelope id, or savings line key. */
  id: string;
  sourceName: string;
  /** The planned expense's label when there is only one, else the source's name. */
  label: string;
  planned: number;
  missing: number;
}

/** A transfer of the month: a savings or investment line, or an envelope allocation (RG11). */
export interface DashboardTransfer {
  kind: 'line' | 'envelope';
  /** Line key, or envelope id. */
  id: string;
  name: string;
  /** Planned day of the month (brought back to the month's last day); undefined = no planned day. */
  day?: number;
  amount: number;
  done: boolean;
  late: boolean;
}

export interface DashboardTodo {
  alerts: DashboardAlert[];
  /** Transfers not made yet. */
  transfers: DashboardTransfer[];
  /** Sum of the transfers not made yet. */
  transfersTotal: number;
  /** Transfers already checked, and all the transfers of the month. */
  transfersDone: number;
  transfersAll: number;
  /** Names of the savings and investment lines with no balance entered for the month (RG10). */
  balancesToEnter: string[];
}

export interface DashboardNotes {
  items: MonthNote[];
  done: number;
}

export interface DashboardWealth {
  total: number;
  savings: number;
  invest: number;
  /** Savings share of the total, from 0 to 1; 0 when the total is 0 (grey bar). */
  savingsShare: number;
}

/** One savings or investment account at the end of a month; `real` when its balance is the entered statement, else the calculated one. */
export interface WealthAccountRow {
  name: string;
  block: 'epa' | 'inv';
  balance: number;
  real: boolean;
}

/** « Évolution du patrimoine » (spec 0030, RG5): the wealth at the end of the reference month against the month before. */
export interface DashboardWealthEvolution {
  /** Reference month (the one of `wealth`) and the month before it; null before the first month of the budget. */
  month: MonthKey;
  previous: MonthKey | null;
  total: number;
  savings: number;
  invest: number;
  /** End of month minus end of previous month; null without a previous month (« — »). */
  change: { total: number; savings: number; invest: number } | null;
  /** Variation of the total in %; null without a previous month or when the previous wealth is not above 0 (« — »). */
  pct: number | null;
  /** Evolution of the total up to the end of the reference month since the start of the budget, the year start: the budget start (end of its first month) when the budget began in the reference year, else January (baseline: end of December before); null on the baseline month itself or earlier. */
  sinceStart: { change: number; pct: number | null; from: 'budget' | 'january' } | null;
  /** Total wealth at the end of each of the last 6 months, oldest first, the reference month last; only existing months. */
  series: { month: MonthKey; total: number }[];
  /** Account balances behind the figures, for the explanation bubbles: end of the month, of the previous month and of the baseline of `sinceStart`. */
  rows: { now: WealthAccountRow[]; previous: WealthAccountRow[] | null; base: WealthAccountRow[] | null; baseMonth: MonthKey | null };
}

export interface DashboardView {
  month: MonthKey;
  /** False while the month is not initialized: the blocks of the month show « — » or their empty state (RG2). */
  initialized: boolean;
  kpis: DashboardKpis | null;
  donut: DashboardDonut | null;
  variables: DashboardVariables | null;
  envelopes: DashboardEnvelopes | null;
  yearly: DashboardYearly | null;
  todo: DashboardTodo | null;
  /** Notes are always available, whatever the month. */
  notes: DashboardNotes;
  /** Wealth, emergency fund and goals are those of the reference month of the Objectifs screen, whatever the chosen month (RG13 to RG15). Null before the first month exists. */
  wealth: DashboardWealth | null;
  /** Same reference month as `wealth`. */
  wealthEvolution: DashboardWealthEvolution | null;
  /** First `amount` goal of the current year (the emergency fund once migrated), spec 0032, Q2. Null when there is none. */
  emergency: GoalView | null;
  /** The first 3 goals of the current year, by creation order, and that year (spec 0032, RG16). */
  goals: GoalView[];
  goalsYear: number;
  /** « Épargne » card (spec 0029): month movements of the savings and investment accounts, outside the figures above; null when the month is not initialized or there is no account to show. */
  savingsAccounts: DashboardSavingsAccounts | null;
  /** Mention under the KPI band (spec 0028, RG25): operations assigned to a savings account, outside the figures above; null when the month is not initialized or has none. */
  assigned: AssignedSummary | null;
}

export interface SavingsAccountRow {
  id: string;
  name: string;
  hue: number;
  kind: 'epargne' | 'invest';
  /** Real money in and out of the account in the month (`bankMonth`). */
  received: number;
  spent: number;
  /** End balance minus start balance. */
  change: number;
  /** Operations assigned to the account in the month, outside its balance (spec 0028); savings accounts only, absent when there is none. */
  assigned?: { received: number; spent: number };
}

export interface DashboardSavingsAccounts {
  rows: SavingsAccountRow[];
  total: { received: number; spent: number; change: number; assigned?: { received: number; spent: number } };
}

/** Every transfer of a month (done or not), sorted by planned day, no day last (RG11). */
export function monthTransfers(d: BudgetData, month: MonthKey, today: string): DashboardTransfer[] {
  if (!d.months[month]?.initialized) return [];
  const out: DashboardTransfer[] = [];
  for (const l of monthLines(d, month)) {
    if ((l.block !== 'epa' && l.block !== 'inv') || l.execMode === 'informatif' || (!isLineInBudget(d, l) && !isAccountTransfer(d, l))) continue;
    if (l.budget === 0) continue;
    // A transfer is « faite » when nothing is left of the line (spec 0043, RG13): the amount shown is what is left, or the budget once done.
    const left = leftOfLine(d, l, month);
    out.push({ kind: 'line', id: l.key, name: lineDisplayName(d, l), ...(l.dueDay !== undefined ? { day: effectiveDueDay(l.dueDay, month) } : {}), amount: left || l.budget, done: left === 0, late: isLate(d, month, l, today) });
  }
  const alloc = monthAlloc(d, month);
  for (const e of d.envelopes) {
    if (!envelopeAccountAt(d, e, month) || (alloc[e.id] ?? 0) <= 0) continue;
    const left = leftOfAllocation(d, month, e.id);
    out.push({ kind: 'envelope', id: e.id, name: `Alloc. ${envelopeLabel(e)}`, amount: left || alloc[e.id], done: left === 0, late: false });
  }
  // Array.sort is stable: transfers with the same day keep their order.
  return out.sort((a, b) => (a.day ?? Infinity) - (b.day ?? Infinity));
}

/** Transfers still to make in a month (RG10). */
export const transfersToMake = (d: BudgetData, month: MonthKey, today: string): DashboardTransfer[] => monthTransfers(d, month, today).filter(t => !t.done);

const pctOf = (amount: number, income: number) => (income > 0 ? (amount / income) * 100 : null);

function donutOf(d: BudgetData, month: MonthKey, s: MonthSummary): DashboardDonut {
  const lines = budgetLines(d, month);
  const b = (k: 'cre' | 'var' | 'fix' | 'epa' | 'inv') => blockTotals(lines, k).budget;
  const envelopes = round2(Object.values(monthAlloc(d, month)).reduce((a, v) => a + v, 0));
  const slice = (id: DonutId, label: string, amount: number): DonutSlice => ({ id, label, amount, pct: pctOf(amount, s.income), drawn: s.income > 0 && amount > 0 });
  return {
    income: s.income,
    slices: [
      slice('cre', 'Crédits', b('cre')),
      slice('var', 'Variables', b('var')),
      slice('epa', 'Épargnes', b('epa')),
      slice('remaining', 'Reste à placer', s.remaining),
      slice('fix', 'Dépenses fixes', b('fix')),
      slice('env', 'Enveloppes', envelopes),
      slice('inv', 'Investissements', b('inv')),
    ],
  };
}

/** Everything the dashboard shows, assembled from the existing calculations. `today` is `YYYY-MM-DD`. */
export function dashboardView(d: BudgetData, ledger: Ledger, month: MonthKey, today: string): DashboardView {
  const initialized = !!d.months[month]?.initialized;
  const { year, month: m0 } = parseMonth(month);
  const todayMonth = today.slice(0, 7);
  const notes = d.months[month]?.notes ?? [];
  const notesView: DashboardNotes = { items: notes, done: notes.filter(n => n.done).length };

  // Goals and wealth: reference month of the Objectifs screen (spec 0025), not the chosen month.
  const ref = referenceMonth(d, todayMonth);
  const wealth = ref === null ? null : wealthAt(d, ledger, ref);
  // The evolution card follows the chosen month (the other wealth blocks keep the reference month).
  const wealthEvolution = d.firstMonth === null || compareMonths(month, d.firstMonth) < 0 ? null : wealthEvolutionAt(d, ledger, month);
  const year0 = currentYear(todayMonth);
  const firstAmount = firstGoalOfKind(d, 'amount', todayMonth);
  const goals = {
    emergency: firstAmount ? goalView(d, ledger, firstAmount, todayMonth) : null,
    goals: summaryGoals(d, ledger, todayMonth),
    goalsYear: year0,
  };
  if (!initialized) return { month, initialized, kpis: null, donut: null, variables: null, envelopes: null, yearly: null, todo: null, notes: notesView, wealth, wealthEvolution, ...goals, savingsAccounts: null, assigned: null };

  const s = monthSummary(d, ledger, month);
  const lines = budgetLines(d, month);
  const kpis: DashboardKpis = {
    remaining: s.remaining,
    availableReal: s.availableReal,
    income: s.income,
    incomeActual: blockTotals(lines, 'rev').actual,
    expenses: s.expenses,
    expensesReal: s.expensesReal,
    variableRemaining: variableRemaining(d, month),
    savingsRate: s.savingsRate,
    savingsRateTarget: firstGoalOfKind(d, 'rate', todayMonth)?.target ?? null,
    grossSavings: s.grossSavings,
    realSavings: s.realSavings,
    savingsVsGross: round2(s.realSavings - s.grossSavings),
  };

  const vars = lines.filter(l => l.block === 'var');
  const offBudgetVars = d.transactions.filter(t => t.month === month && t.type === 'var' && t.offBudget === true);
  const variables: DashboardVariables = {
    remaining: kpis.variableRemaining,
    budget: round2(vars.reduce((a, l) => a + l.budget, 0)),
    offBudget: offBudgetVars.length > 0 ? round2(offBudgetVars.reduce((a, t) => a + t.amount, 0)) : null,
    rows: vars.map(l => ({
      key: l.key,
      name: l.name,
      budget: l.budget,
      actual: l.actual,
      consumed: l.budget > 0 ? Math.min(100, ((l.actual ?? 0) / l.budget) * 100) : (l.actual ?? 0) > 0 ? 100 : 0,
      remaining: lineRemaining(l),
    })),
  };

  const balances = d.envelopes.map(e => {
    const c = envelopeConsumption(d, ledger, e.id, month);
    // The real balance of the envelope's account + its cash (like the Comptes screen); before the account exists, the budgetary balance.
    const real = envelopeAccountTotal(d, ledger, e.id, month);
    const balance = real?.total ?? ledger.envMonth(e.id, month)?.balance ?? 0;
    return { e, balance, virtual: real?.virtual ?? balance, cash: real?.cash ?? 0, start: c?.start ?? 0, spent: c?.spent ?? 0, remaining: c?.remaining ?? 0, consumed: c?.consumed ?? 0 };
  });
  const envelopes: DashboardEnvelopes = {
    total: round2(balances.reduce((a, x) => a + x.balance, 0)),
    allocated: round2(Object.values(monthAlloc(d, month)).reduce((a, v) => a + v, 0)),
    rows: balances.map(({ e, balance, virtual, cash, start, spent, remaining, consumed }) => ({ id: e.id, name: envelopeLabel(e), hue: e.hue, balance, virtual, cash, start, spent, remaining, consumed })),
  };

  const perMonth = Array.from({ length: 12 }, (_, i) => round2(d.planned.filter(p => p.year === year && p.month === i).reduce((a, p) => a + p.amount, 0)));
  const total = round2(perMonth.reduce((a, v) => a + v, 0));
  const yearly: DashboardYearly = { year, months: perMonth.map((amount, i) => ({ month: i, amount, selected: i === m0 })), total, average: round2(total / 12) };

  const alerts: DashboardAlert[] = envelopeAlerts(d, ledger, year, m0).flatMap(a => {
    const env = d.envelopes.find(e => e.id === a.envelopeId);
    return env ? [{ kind: 'envelope', id: env.id, sourceName: envelopeLabel(env), label: a.labels.length === 1 ? a.labels[0] : envelopeLabel(env), planned: a.planned, missing: a.missing }] : [];
  });
  for (const a of savingsAlerts(d, ledger, year, m0)) alerts.push({ kind: 'savings', id: a.key, sourceName: a.name, label: a.labels.length === 1 ? a.labels[0] : a.name, planned: a.planned, missing: a.missing });
  const all = monthTransfers(d, month, today);
  const transfers = all.filter(t => !t.done);
  const todo: DashboardTodo = {
    alerts,
    transfers,
    transfersTotal: round2(transfers.reduce((a, t) => a + t.amount, 0)),
    transfersDone: all.length - transfers.length,
    transfersAll: all.length,
    // Accounts concerned by the month's statement page that are not in order yet (spec 0041, RG22); nothing to enter on a locked month.
    balancesToEnter: isMonthLocked(d, month) ? [] : releveFailures(d, month, today).map(f => f.name),
  };

  return { month, initialized, kpis, donut: donutOf(d, month, s), variables, envelopes, yearly, todo, notes: notesView, wealth, wealthEvolution, ...goals, savingsAccounts: savingsAccountsOf(d, ledger, month), assigned: assignedOf(d, month) };
}

const assignedOf = (d: BudgetData, month: MonthKey): AssignedSummary | null => {
  const s = monthAssignedSummary(d, month);
  return s.count > 0 ? s : null;
};

/** « Avec évolution » filter of the « Épargne » card: an account that moved or has assigned operations in the month (spec 0029). */
export const hasMovement = (r: SavingsAccountRow): boolean => r.received !== 0 || r.spent !== 0 || r.change !== 0 || !!r.assigned;

/** Savings accounts, then investment accounts, with their real movements of the month and what is assigned to them (spec 0029, RG3 to RG6). */
function savingsAccountsOf(d: BudgetData, ledger: Ledger, month: MonthKey): DashboardSavingsAccounts | null {
  const rows: SavingsAccountRow[] = [];
  for (const kind of ['epargne', 'invest'] as const) {
    for (const a of d.accounts.filter(x => kindOf(x) === kind)) {
      const b = ledger.bankMonth(a.id, month);
      const ops = kind === 'epargne' ? assignedOperations(d, a.id, month) : [];
      const t = assignedTotals(ops);
      const received = b?.in ?? 0;
      const spent = (b?.out ?? 0) || 0; // `|| 0` turns a -0 into 0
      // An archived account only shows when it moved or has assigned operations in the month (RG3).
      if (a.archived && received === 0 && spent === 0 && ops.length === 0) continue;
      rows.push({
        id: a.id,
        name: a.name,
        hue: a.hue,
        kind,
        received,
        spent,
        change: b ? round2(b.balance - b.start) : 0,
        ...(ops.length > 0 ? { assigned: { received: t.entries, spent: t.expenses } } : {}),
      });
    }
  }
  if (rows.length === 0) return null;
  const sum = (f: (r: SavingsAccountRow) => number) => round2(rows.reduce((acc, r) => acc + f(r), 0));
  // A transfer between two accounts of the card is neither received nor spent overall: it only shows on each account's row.
  const shown = new Set(rows.map(r => r.id));
  const within = periodTest(d, month);
  let internal = 0;
  for (const mv of d.accountMovements ?? []) {
    if (mv.amount === 0 || !shown.has(mv.fromAccountId) || !shown.has(mv.toAccountId)) continue;
    if (within(debitDateOf(mv, d)) && within(creditDateOf(mv, d))) internal += mv.amount;
  }
  const withAssigned = rows.filter(r => r.assigned);
  return {
    rows,
    total: {
      received: round2(sum(r => r.received) - internal),
      spent: round2(sum(r => r.spent) - internal),
      change: sum(r => r.change),
      ...(withAssigned.length > 0 ? { assigned: { received: round2(withAssigned.reduce((a, r) => a + r.assigned!.received, 0)), spent: round2(withAssigned.reduce((a, r) => a + r.assigned!.spent, 0)) } } : {}),
    },
  };
}

/** Savings + investments at the end of `ref` (sum of the line balances of the Ledger), over the lines of that month that count in the budget, plus the transfers between accounts, whose balances do not change (spec 0050, RG35). */
export function wealthAt(d: BudgetData, ledger: Ledger, ref: MonthKey): DashboardWealth {
  const inMonth = new Map(monthLines(d, ref).filter(l => isLineInBudget(d, l) || isAccountTransfer(d, l)).map(l => [l.key, l]));
  const sum = (block: 'epa' | 'inv') => round2(accounts(d).filter(a => a.block === block && inMonth.has(a.key)).reduce((t, a) => t + (ledger.accMonth(a.key, ref)?.balance ?? 0), 0));
  const savings = sum('epa');
  const invest = sum('inv');
  const total = round2(savings + invest);
  return { total, savings, invest, savingsShare: total > 0 ? savings / total : 0 };
}

/** Balance of each savings or investment account at the end of `m` (lines of that month that count in the budget), flagged real when a statement was entered. */
function wealthRows(d: BudgetData, ledger: Ledger, m: MonthKey): WealthAccountRow[] {
  const inMonth = new Set(monthLines(d, m).filter(l => isLineInBudget(d, l) || isAccountTransfer(d, l)).map(l => l.key));
  return accounts(d).filter(a => inMonth.has(a.key)).map(a => {
    const am = ledger.accMonth(a.key, m);
    return { name: a.name, block: a.block, balance: round2(am?.balance ?? 0), real: am?.statement != null };
  });
}

/** Wealth of `ref` compared with the month before, plus the 6 last months of total wealth (spec 0030). Same `wealthAt` as the « Patrimoine » block. */
function wealthEvolutionAt(d: BudgetData, ledger: Ledger, ref: MonthKey): DashboardWealthEvolution {
  const first = d.firstMonth;
  const exists = (m: MonthKey) => first !== null && compareMonths(m, first) >= 0;
  const now = wealthAt(d, ledger, ref);
  const previous = addMonths(ref, -1);
  const before = exists(previous) ? wealthAt(d, ledger, previous) : null;
  const change = before ? { total: round2(now.total - before.total), savings: round2(now.savings - before.savings), invest: round2(now.invest - before.invest) } : null;
  const series = [5, 4, 3, 2, 1, 0].map(n => addMonths(ref, -n)).filter(exists).map(month => ({ month, total: wealthAt(d, ledger, month).total }));
  let sinceStart: DashboardWealthEvolution['sinceStart'] = null;
  let baseMonth: MonthKey | null = null;
  if (first !== null) {
    const fromBudget = parseMonth(ref).year <= parseMonth(first).year;
    const base = fromBudget ? first : addMonths(`${parseMonth(ref).year}-01` as MonthKey, -1);
    if (compareMonths(ref, base) > 0) {
      baseMonth = base;
      const start = wealthAt(d, ledger, base).total;
      sinceStart = { change: round2(now.total - start), pct: start > 0 ? ((now.total - start) / start) * 100 : null, from: fromBudget ? 'budget' : 'january' };
    }
  }
  return {
    month: ref,
    previous: before ? previous : null,
    total: now.total,
    savings: now.savings,
    invest: now.invest,
    change,
    pct: change && before && before.total > 0 ? (change.total / before.total) * 100 : null,
    sinceStart,
    series,
    rows: { now: wealthRows(d, ledger, ref), previous: before ? wealthRows(d, ledger, previous) : null, base: baseMonth ? wealthRows(d, ledger, baseMonth) : null, baseMonth },
  };
}

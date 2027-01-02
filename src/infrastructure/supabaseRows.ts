import type {
  AccountBalanceEntry, AccountMovement, Adjustment, CashAdjustment, ImportAccountLink, ImportNature, ImportRule, ImportTarget, BankAccount, BlockKey, Category, CategoryBudget, BudgetData, SimBlockKey, Simulation, Envelope, EnvelopeArchive, EnvHistory, ExecMode, Line, LineCheck,
  MonthData, MovementTarget, Goal, GoalKind, GoalScope, PayMode, PlannedItem, TemplateLine, Transaction, Transfer, TxType, YearClose, YearExtra, AccountKind,
} from '../domain/types';
import { emptyRows, type ReadRows, type SelectRow, type TableRows } from './supabaseSchema';

/*
 * Conversion between the BudgetData aggregate and the rows of the relational schema (spec 0012).
 * Pure functions: `toRows` then `fromRows` gives back the same data. Two things cannot be told apart
 * in the database and come back as « absent »: an empty optional record (`checks`, `accountBalances`,
 * `adjustments`). `settings.pointage_start` and `template_lines.actual` are no longer read nor written (spec 0019).
 */

const orNull = <T>(v: T | undefined): T | null => v ?? null;
const orUndefined = <T>(v: T | null): T | undefined => v ?? undefined;

/** The object without its `undefined` fields, so an absent optional field is really absent. */
function compact<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

/** The targets of a transfer read from its jsonb column (spec 0045): unknown shapes are dropped, an empty list is « absent ». */
function movementTargetsOf(json: unknown): MovementTarget[] | undefined {
  if (!Array.isArray(json)) return undefined;
  const out: MovementTarget[] = [];
  for (const t of json as Record<string, unknown>[]) {
    if (t?.kind === 'line' && typeof t.key === 'string') out.push({ kind: 'line', key: t.key });
    else if (t?.kind === 'env' && typeof t.id === 'string') out.push({ kind: 'env', id: t.id });
  }
  return out.length > 0 ? out : undefined;
}

const byPosition = <R extends { position: number }>(rows: R[]): R[] => [...rows].sort((a, b) => a.position - b.position);

export function toRows(d: BudgetData): TableRows {
  const rows = emptyRows();

  rows.settings.push({
    first_month: d.firstMonth,
    emergency_accounts: d.settings.emergencyAccounts,
    emergency_target: d.settings.emergencyTarget,
    invest_target: d.settings.investTarget,
    savings_rate_target: d.settings.savingsRateTarget,
    invest_accounts: orNull(d.settings.investAccounts),
    emergency_due: orNull(d.settings.emergencyDue),
    invest_due: orNull(d.settings.investDue),
    goals_migrated: d.settings.goalsMigrated === true,
    // « Liste jamais initialisée » (absente) se distingue d'une « liste vidée » (spec 0046, RG2).
    categories_initialized: d.categories !== undefined,
    start_date: orNull(d.settings.startDate),
  });

  (d.categories ?? []).forEach((c, position) => rows.categories.push({ id: c.id, name: c.name, hue: c.hue, emoji: c.emoji ?? null, parent_id: c.parentId ?? null, position }));

  (d.categoryBudgets ?? []).forEach(b => rows.category_budgets.push({ category_id: b.categoryId, month: b.month, amount: b.amount }));

  (d.goals ?? []).forEach(g =>
    rows.goals.push({
      id: g.id,
      year: g.year,
      kind: g.kind,
      name: g.name,
      target: g.target,
      due: orNull(g.due),
      // Spec 0063: null = never marked, false = mark moved to another goal.
      emergency: g.emergency ?? null,
      // Parameters of the kind: the ticked lines (`amount`, `saved`) or the scope of a ceiling (`cap`).
      params: compact({ accounts: g.accounts, scope: g.scope }),
      position: g.position,
    }),
  );
  (d.simulations ?? []).forEach((s, position) => {
    rows.simulations.push({ id: s.id, name: s.name, notes: s.notes, position });
    s.rows.forEach((r, rowPosition) =>
      rows.simulation_rows.push({ simulation_id: s.id, id: r.id, block: r.block, name: r.name, amount: r.amount, position: rowPosition }),
    );
  });

  d.accounts.forEach((a, position) =>
    rows.bank_accounts.push({
      id: a.id,
      name: a.name,
      hue: a.hue,
      is_default: a.isDefault,
      opening_balance: a.openingBalance,
      opening_month: a.openingMonth,
      in_budget: a.inBudget,
      archived: a.archived,
      kind: orNull(a.kind),
      envelope_id: orNull(a.envelopeId),
      opening_confirmed: orNull(a.openingConfirmed),
      joint: orNull(a.joint),
      favorite: orNull(a.favorite),
      emoji: orNull(a.emoji),
      position,
    }),
  );

  d.envelopes.forEach((e, position) =>
    rows.envelopes.push({
      id: e.id,
      name: e.name,
      hue: e.hue,
      cash: e.openingCash, // the column keeps its name; since spec 0026 it holds the opening cash balance
      account_id: e.accountId,
      emoji: e.emoji ?? null,
      archive: (e.archive as unknown as TableRows['envelopes'][number]['archive']) ?? null,
      template_alloc: orNull(d.template.envAlloc[e.id]),
      position,
    }),
  );

  d.template.lines.forEach((l, position) =>
    rows.template_lines.push({
      key: l.key,
      block: l.block,
      section: l.section,
      name: l.name,
      budget: l.budget,
      position,
      account_id: orNull(l.accountId),
      pay_mode: orNull(l.payMode),
      linked_account_id: orNull(l.linkedAccountId),
      due_day: orNull(l.dueDay),
      exec_mode: orNull(l.execMode),
    }),
  );

  for (const [month, md] of Object.entries(d.months)) {
    rows.months.push({ month, initialized: md.initialized, closed: orNull(md.closed), end_date: orNull(md.endDate) });
    md.lines.forEach((l, position) =>
      rows.budget_lines.push({
        month,
        key: l.key,
        block: l.block,
        section: l.section,
        name: l.name,
        budget: l.budget,
        actual: l.actual,
        position,
        account_id: orNull(l.accountId),
        pay_mode: orNull(l.payMode),
        linked_account_id: orNull(l.linkedAccountId),
        due_day: orNull(l.dueDay),
        exec_mode: orNull(l.execMode),
      }),
    );
    for (const [line_key, c] of Object.entries(md.checks ?? {})) {
      rows.line_checks.push({ month, line_key, done_on: c.doneOn, account_id: orNull(c.accountId) });
    }
    (md.notes ?? []).forEach((n, position) => rows.month_notes.push({ month, id: n.id, text: n.text, done: n.done, position }));
    for (const [account_id, b] of Object.entries(md.accountBalances ?? {})) {
      rows.account_balances.push({ month, account_id, amount: b.amount, entered_on: b.on });
    }
    // The cash part of the month (spec 0037) lives in the allocation row of its envelope; a part with no allocation (a converted old transfer) gets a row of 0.
    for (const envelope_id of new Set([...Object.keys(md.alloc), ...Object.keys(md.cashPart ?? {})])) {
      rows.envelope_allocations.push({ month, envelope_id, amount: md.alloc[envelope_id] ?? 0, cash_part: orNull(md.cashPart?.[envelope_id]) });
    }
    for (const [transfer_id, done] of Object.entries(md.transfersDone)) {
      rows.transfers_done.push({ month, transfer_id, done });
    }
  }

  for (const [month, byEnvelope] of Object.entries(d.envHistory)) {
    for (const [envelope_id, h] of Object.entries(byEnvelope)) {
      rows.envelope_history.push({ month, envelope_id, alloc: h.alloc, spent: h.spent, balance: h.balance });
    }
  }
  for (const [month, byAccount] of Object.entries(d.statements)) {
    for (const [account_key, amount] of Object.entries(byAccount)) {
      rows.account_statements.push({ month, account_key, amount });
    }
  }

  d.transactions.forEach((t, position) =>
    rows.transactions.push({
      id: t.id,
      month: t.month,
      day: t.day,
      label: t.label,
      amount: t.amount,
      type: t.type,
      target: t.target,
      account_id: orNull(t.accountId),
      import_account_id: orNull(t.importAccountId),
      fingerprint: orNull(t.fingerprint),
      rank: orNull(t.rank),
      category: orNull(t.category),
      category_id: orNull(t.categoryId),
      annotation: orNull(t.annotation),
      bank_date: orNull(t.bankDate),
      source: orNull(t.source),
      pay_mode: orNull(t.payMode),
      assigned_account_id: orNull(t.assignedAccountId),
      transfer_line_key: orNull(t.transferLineKey),
      off_budget: orNull(t.offBudget),
      flagged: orNull(t.flagged),
      position,
    }),
  );

  (d.accountMovements ?? []).forEach((m, position) =>
    rows.account_movements.push({
      id: m.id,
      month: m.month,
      day: m.day,
      label: m.label,
      amount: m.amount,
      from_account_id: m.fromAccountId,
      to_account_id: m.toAccountId,
      import_account_id: orNull(m.importAccountId),
      fingerprint: orNull(m.fingerprint),
      rank: orNull(m.rank),
      category: orNull(m.category),
      annotation: orNull(m.annotation),
      bank_date: orNull(m.bankDate),
      pass_through: m.passThrough === true,
      credit_import_account_id: orNull(m.creditTrace?.importAccountId),
      credit_fingerprint: orNull(m.creditTrace?.fingerprint),
      credit_rank: orNull(m.creditTrace?.rank),
      credit_bank_date: orNull(m.creditTrace?.bankDate),
      targets: (m.targets ?? []).map(t => (t.kind === 'line' ? { kind: t.kind, key: t.key } : { kind: t.kind, id: t.id })),
      position,
    }),
  );

  (d.importRules ?? []).forEach((r, position) =>
    rows.import_rules.push({
      id: r.id,
      pattern: r.pattern,
      nature: r.nature,
      target_kind: r.target?.kind ?? null,
      category_id: orNull(r.categoryId),
      target_id: !r.target ? null : r.target.kind === 'var' || r.target.kind === 'line' || r.target.kind === 'savings' ? r.target.key : r.target.id,
      position,
    }),
  );

  (d.importAccountLinks ?? []).forEach((l, position) =>
    rows.import_account_links.push({ id: l.id, account_name: l.accountName, connection_name: l.connectionName, account_id: orNull(l.accountId), position }),
  );

  d.transfers.forEach((t, position) =>
    rows.transfers.push({
      id: t.id,
      name: t.name,
      amount: t.amount,
      position,
      from_account_id: t.fromAccountId,
      to_kind: t.to?.kind ?? null,
      to_id: t.to ? (t.to.kind === 'bank' ? t.to.id : t.to.key) : null,
    }),
  );

  (d.adjustments ?? []).forEach((a, position) =>
    rows.adjustments.push({
      id: a.id,
      account_id: a.accountId,
      date: a.date,
      amount: a.amount,
      label: a.label,
      created_on: a.createdOn,
      cancelled_on: orNull(a.cancelledOn),
      position,
    }),
  );

  (d.cashAdjustments ?? []).forEach((a, position) =>
    rows.cash_adjustments.push({ id: a.id, envelope_id: a.envelopeId, date: a.date, amount: a.amount, position }),
  );

  d.planned.forEach((p, position) =>
    rows.planned_items.push({ id: p.id, year: p.year, month: p.month, label: p.label, amount: p.amount, envelope_id: p.envelopeId, savings_key: orNull(p.savingsKey), position }),
  );

  for (const [year, c] of Object.entries(d.closes)) {
    rows.year_closes.push({ year: Number(year), closed: c.closed, overrides: c.overrides });
  }

  (d.yearExtras ?? []).forEach((e, position) =>
    rows.year_extras.push({ id: e.id, year: e.year, label: e.label, amount: e.amount, pay_mode: e.payMode, position }),
  );

  return rows;
}

/** Back to the aggregate. `null` when the user has no `settings` row yet: nothing has ever been saved. */
export function fromRows(rows: ReadRows): BudgetData | null {
  const s = rows.settings[0];
  if (!s) return null;

  const envAlloc: Record<string, number> = {};
  const envelopes: Envelope[] = byPosition(rows.envelopes).map(e => {
    if (e.template_alloc !== null) envAlloc[e.id] = e.template_alloc;
    return { id: e.id, name: e.name, hue: e.hue, openingCash: e.cash, accountId: e.account_id ?? '', ...(e.emoji ? { emoji: e.emoji } : {}), ...(e.archive ? { archive: e.archive as unknown as EnvelopeArchive } : {}) };
  });

  const lineOf = (r: SelectRow<'budget_lines'>): Line =>
    compact({
      key: r.key,
      block: r.block as BlockKey,
      section: r.section,
      name: r.name,
      budget: r.budget,
      actual: r.actual,
      accountId: orUndefined(r.account_id),
      payMode: orUndefined(r.pay_mode) as PayMode | undefined,
      linkedAccountId: orUndefined(r.linked_account_id),
      dueDay: orUndefined(r.due_day),
      execMode: orUndefined(r.exec_mode) as ExecMode | undefined,
    });

  const templateLines: TemplateLine[] = byPosition(rows.template_lines).map(r =>
    compact({
      key: r.key,
      block: r.block as BlockKey,
      section: r.section,
      name: r.name,
      budget: r.budget,
      accountId: orUndefined(r.account_id),
      payMode: orUndefined(r.pay_mode) as PayMode | undefined,
      linkedAccountId: orUndefined(r.linked_account_id),
      dueDay: orUndefined(r.due_day),
      execMode: orUndefined(r.exec_mode) as ExecMode | undefined,
    }),
  );

  const months: Record<string, MonthData> = {};
  for (const m of rows.months) {
    months[m.month] = compact({
      initialized: m.initialized,
      lines: [],
      alloc: {},
      transfersDone: {},
      closed: orUndefined(m.closed),
      endDate: orUndefined(m.end_date),
    });
  }
  for (const r of byPosition(rows.budget_lines)) months[r.month]?.lines.push(lineOf(r));
  for (const r of rows.envelope_allocations) {
    if (!months[r.month]) continue;
    months[r.month].alloc[r.envelope_id] = r.amount;
    if (r.cash_part) (months[r.month].cashPart ??= {})[r.envelope_id] = r.cash_part;
  }
  for (const r of rows.transfers_done) {
    if (months[r.month]) months[r.month].transfersDone[r.transfer_id] = r.done;
  }
  for (const r of rows.line_checks) {
    const md = months[r.month];
    if (!md) continue;
    const check: LineCheck = compact({ doneOn: r.done_on, accountId: orUndefined(r.account_id) });
    (md.checks ??= {})[r.line_key] = check;
  }
  for (const r of byPosition(rows.month_notes)) {
    const md = months[r.month];
    if (md) (md.notes ??= []).push({ id: r.id, text: r.text, done: r.done });
  }
  for (const r of rows.account_balances) {
    const md = months[r.month];
    if (!md) continue;
    const entry: AccountBalanceEntry = { amount: r.amount, on: r.entered_on };
    (md.accountBalances ??= {})[r.account_id] = entry;
  }

  const envHistory: Record<string, Record<string, EnvHistory>> = {};
  for (const r of rows.envelope_history) {
    (envHistory[r.month] ??= {})[r.envelope_id] = { alloc: r.alloc, spent: r.spent, balance: r.balance };
  }
  const statements: Record<string, Record<string, number>> = {};
  for (const r of rows.account_statements) (statements[r.month] ??= {})[r.account_key] = r.amount;

  const accounts: BankAccount[] = byPosition(rows.bank_accounts).map(r =>
    compact({
      id: r.id,
      name: r.name,
      hue: r.hue,
      isDefault: r.is_default,
      openingBalance: r.opening_balance,
      openingMonth: r.opening_month,
      inBudget: r.in_budget,
      archived: r.archived,
      kind: orUndefined(r.kind) as AccountKind | undefined,
      envelopeId: orUndefined(r.envelope_id),
      openingConfirmed: orUndefined(r.opening_confirmed),
      joint: orUndefined(r.joint),
      favorite: orUndefined(r.favorite),
      emoji: orUndefined(r.emoji),
    }),
  );

  const transactions: Transaction[] = byPosition(rows.transactions).map(r =>
    compact({
      id: r.id,
      month: r.month,
      day: r.day,
      label: r.label,
      amount: r.amount,
      type: r.type as TxType,
      target: r.target,
      accountId: orUndefined(r.account_id),
      importAccountId: orUndefined(r.import_account_id),
      fingerprint: orUndefined(r.fingerprint),
      rank: orUndefined(r.rank),
      category: orUndefined(r.category),
      categoryId: orUndefined(r.category_id),
      annotation: orUndefined(r.annotation),
      bankDate: orUndefined(r.bank_date),
      source: orUndefined(r.source),
      payMode: orUndefined(r.pay_mode) as PayMode | undefined,
      assignedAccountId: orUndefined(r.assigned_account_id),
      transferLineKey: orUndefined(r.transfer_line_key),
      offBudget: r.off_budget ? true : undefined,
      flagged: r.flagged ? true : undefined,
    }),
  );

  const accountMovements: AccountMovement[] = byPosition(rows.account_movements).map(r =>
    compact({
      id: r.id,
      month: r.month,
      day: r.day,
      label: r.label,
      amount: r.amount,
      fromAccountId: r.from_account_id,
      toAccountId: r.to_account_id,
      importAccountId: orUndefined(r.import_account_id),
      fingerprint: orUndefined(r.fingerprint),
      rank: orUndefined(r.rank),
      category: orUndefined(r.category),
      annotation: orUndefined(r.annotation),
      bankDate: orUndefined(r.bank_date),
      ...(r.pass_through ? { passThrough: true } : {}),
      creditTrace: r.credit_import_account_id !== null && r.credit_fingerprint !== null && r.credit_rank !== null && r.credit_bank_date !== null
        ? { importAccountId: r.credit_import_account_id, fingerprint: r.credit_fingerprint, rank: r.credit_rank, bankDate: r.credit_bank_date }
        : undefined,
      targets: movementTargetsOf(r.targets),
    }),
  );

  const importRules: ImportRule[] = byPosition(rows.import_rules).map(r => {
    const id = r.target_id;
    const target: ImportTarget | undefined =
      id === null ? undefined : r.target_kind === 'var' ? { kind: 'var', key: id } : r.target_kind === 'line' ? { kind: 'line', key: id } : r.target_kind === 'savings' ? { kind: 'savings', key: id } : r.target_kind === 'env' ? { kind: 'env', id } : { kind: 'account', id };
    return { id: r.id, pattern: r.pattern, nature: r.nature as ImportNature, ...(target ? { target } : {}), ...(r.category_id ? { categoryId: r.category_id } : {}) };
  });

  const importAccountLinks: ImportAccountLink[] = byPosition(rows.import_account_links).map(r => ({
    id: r.id, accountName: r.account_name, connectionName: r.connection_name, accountId: r.account_id,
  }));

  const transfers: Transfer[] = byPosition(rows.transfers).map(r => {
    const t: Transfer = { id: r.id, name: r.name, amount: r.amount, fromAccountId: r.from_account_id };
    if (r.to_kind === 'bank' && r.to_id !== null) t.to = { kind: 'bank', id: r.to_id };
    if (r.to_kind === 'saving' && r.to_id !== null) t.to = { kind: 'saving', key: r.to_id };
    return t;
  });

  const adjustments: Adjustment[] = byPosition(rows.adjustments).map(r =>
    compact({
      id: r.id,
      accountId: r.account_id,
      date: r.date,
      amount: r.amount,
      label: r.label,
      createdOn: r.created_on,
      cancelledOn: orUndefined(r.cancelled_on),
    }),
  );

  const cashAdjustments: CashAdjustment[] = byPosition(rows.cash_adjustments).map(r => ({ id: r.id, envelopeId: r.envelope_id, date: r.date, amount: r.amount }));

  const planned: PlannedItem[] = byPosition(rows.planned_items).map(r => ({
    id: r.id,
    year: r.year,
    month: r.month,
    label: r.label,
    amount: r.amount,
    envelopeId: r.envelope_id,
    savingsKey: orUndefined(r.savings_key),
  }));

  const categories: Category[] = byPosition(rows.categories).map(r => ({ id: r.id, name: r.name, hue: r.hue, ...(r.emoji ? { emoji: r.emoji } : {}), ...(r.parent_id ? { parentId: r.parent_id } : {}) }));
  const categoryBudgets: CategoryBudget[] = rows.category_budgets.map(r => ({ categoryId: r.category_id, month: r.month, amount: r.amount }));
  const goals: Goal[] = byPosition(rows.goals).map(r => {
    const params = (r.params ?? {}) as { accounts?: unknown; scope?: unknown };
    return compact({
      id: r.id,
      year: r.year,
      kind: r.kind as GoalKind,
      name: r.name,
      target: r.target,
      due: orUndefined(r.due),
      accounts: Array.isArray(params.accounts) ? params.accounts.filter((k): k is string => typeof k === 'string') : undefined,
      scope: params.scope && typeof params.scope === 'object' ? (params.scope as GoalScope) : undefined,
      emergency: orUndefined(r.emergency),
      position: r.position,
    });
  });
  const simulations: Simulation[] = byPosition(rows.simulations).map(r => ({
    id: r.id,
    name: r.name,
    notes: r.notes,
    rows: byPosition(rows.simulation_rows.filter(x => x.simulation_id === r.id)).map(x => ({ id: x.id, block: x.block as SimBlockKey, name: x.name, amount: x.amount })),
  }));

  const closes: Record<string, YearClose> = {};
  for (const r of rows.year_closes) closes[String(r.year)] = { closed: r.closed, overrides: r.overrides as Record<string, number> };

  const yearExtras: YearExtra[] = byPosition(rows.year_extras).map(r => ({ id: r.id, year: r.year, label: r.label, amount: r.amount, payMode: r.pay_mode as PayMode }));

  return {
    version: 1,
    firstMonth: s.first_month,
    template: { lines: templateLines, envAlloc },
    months,
    envelopes,
    accounts,
    envHistory,
    statements,
    transactions,
    transfers,
    ...(accountMovements.length ? { accountMovements } : {}),
    ...(importRules.length ? { importRules } : {}),
    ...(importAccountLinks.length ? { importAccountLinks } : {}),
    ...(adjustments.length ? { adjustments } : {}),
    ...(cashAdjustments.length ? { cashAdjustments } : {}),
    // Liste présente (même vide) seulement si elle a été initialisée (spec 0046, RG2).
    ...(s.categories_initialized ? { categories } : {}),
    ...(categoryBudgets.length ? { categoryBudgets } : {}),
    ...(goals.length ? { goals } : {}),
    ...(simulations.length ? { simulations } : {}),
    planned,
    closes,
    ...(yearExtras.length ? { yearExtras } : {}),
    settings: compact({
      emergencyAccounts: s.emergency_accounts,
      emergencyTarget: s.emergency_target,
      investTarget: s.invest_target,
      savingsRateTarget: s.savings_rate_target,
      investAccounts: orUndefined(s.invest_accounts),
      emergencyDue: orUndefined(s.emergency_due),
      investDue: orUndefined(s.invest_due),
      goalsMigrated: s.goals_migrated ? (true as const) : undefined,
      startDate: orUndefined(s.start_date),
    }),
  };
}

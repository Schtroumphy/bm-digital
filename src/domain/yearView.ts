import { isEnvelopeActive } from './envelopeArchive';
import { budgetLines, estimatedBalance, estimatedBalanceTotal } from './budget';
import { isSavingsBlock, mainAccount } from './bank';
import { envelopeAccountTotal } from './envelopeCash';
import { addMonths, compareMonths, monthKey, parseMonth, round2 } from './format';
import type { Ledger } from './ledger';
import { savingsLineEntries } from './lineActuals';
import { bankDateOf } from './lineExpenses';
import { lineKeysOf } from './movementTargets';
import type { AccountMovement, BlockKey, BudgetData, Line, MonthKey, TxType } from './types';

/*
 * Vue annuelle, the cascade table (spec 0060, partly replacing 0044). Read-only: nothing is stored, the screen only displays what `yearView` returns.
 * A month is either « filled » (« renseigné » in the spec: it has figures) or not (null cells).
 */

export type YearMode = 'budget' | 'real';

/** The blocks of the table. */
export type YearBlockId = BlockKey | 'env';

/** One value per month, January first; null for a month without figures. */
export type YearValues = (number | null)[];

export interface YearLine {
  name: string;
  /** Emoji of the envelope of an « Enveloppes » line (spec 0056); shown before the name, never part of it. */
  emoji?: string;
  /** Null also for a month where the line does not exist. */
  values: YearValues;
  /** Balance of the account of the line (« Solde compte »); null when it has none. Only savings, investment and envelope lines have one. */
  balance: number | null;
  /** Envelope lines only: what was spent from the envelope, the other reading of the line (RG65). Shown in « Dépenses », never used in a calculation. */
  spent?: YearValues;
  /** The « Enveloppes supprimées » line: it stands for several envelopes that no longer exist, so it has no entries to open. */
  deleted?: true;
}

export interface YearSection {
  /** Empty for a block without sections (Enveloppes). */
  title: string;
  lines: YearLine[];
}

export interface YearBlock {
  id: YearBlockId;
  label: string;
  /** Total of the block, month by month. */
  values: YearValues;
  sections: YearSection[];
  balance: number | null;
  /** « Enveloppes » only: total of the spending of its lines, month by month. */
  spent?: YearValues;
}

export interface YearMonthHead {
  month: MonthKey;
  filled: boolean;
  caption: '' | 'en cours' | 'non init.' | 'avant le début';
}

/** « Restant » = income of the month − every block above (RG11); it never includes the opening balance. */
export interface YearRemaining {
  fix: YearValues;
  var: YearValues;
  /** After « Total des dépenses ». */
  expenses: YearValues;
  inv: YearValues;
  epa: YearValues;
  /** After « Total épargne et placements »: what the month adds to the balance. */
  savings: YearValues;
}

export interface YearViewData {
  year: number;
  mode: YearMode;
  /** At least one month is filled. */
  hasData: boolean;
  months: YearMonthHead[];
  /** In the order of the table (RG5). */
  blocks: YearBlock[];
  /** « Total des dépenses »: fixed + variable + credits. */
  expenses: YearValues;
  /** « Total épargne et placements »: investments + savings + envelopes. */
  savings: YearValues;
  remaining: YearRemaining;
  /** « Solde de début de période ». */
  opening: YearValues;
  /** « Solde de fin de période » = opening + last « Restant » (RG13). */
  closing: YearValues;
  /** « Total des soldes comptes »; null when no balance is known. */
  balanceTotal: number | null;
}

/** Table order (RG5). */
export const YEAR_BLOCKS: { id: YearBlockId; label: string }[] = [
  { id: 'rev', label: 'Revenus' },
  { id: 'fix', label: 'Dépenses fixes' },
  { id: 'var', label: 'Dépenses variables' },
  { id: 'cre', label: 'Crédits et dettes' },
  { id: 'inv', label: 'Investissements' },
  { id: 'epa', label: 'Épargne' },
  { id: 'env', label: 'Enveloppes' },
];

const sum = (xs: number[]) => round2(xs.reduce((a, b) => a + b, 0));

/** Name of the line that keeps the past allocations of the envelopes deleted since. */
export const DELETED_ENVELOPES = 'Enveloppes supprimées';

/**
 * Money put aside on each savings and investment line of the table in a month, by line key (RG9): the transfers aimed at the line. Withdrawals are
 * not deducted. What a savings account passes on to another line of the TABLE is already counted there, so it is taken off the account it leaves,
 * once, even when several lines share that account: from the first of them up to what it received, then the next ones. Money passed on to a line
 * that is not in the table (a transfer between accounts) stays counted where it was received.
 */
function setAsideAmounts(d: BudgetData, m: MonthKey, lines: Line[]): Map<string, number> {
  const savings = lines.filter(l => isSavingsBlock(l.block));
  const inTable = new Set(savings.map(l => l.key));
  const amounts = new Map<string, number>();
  const passedOn = new Map<string, { movement: AccountMovement; sources: string[] }>();
  for (const l of savings) {
    const entries = savingsLineEntries(d, m, l);
    amounts.set(l.key, sum(entries.toLine.map(mv => mv.amount)));
    for (const mv of entries.passedOn) {
      if (!lineKeysOf(mv).some(k => inTable.has(k))) continue;
      const known = passedOn.get(mv.id);
      if (known) known.sources.push(l.key);
      else passedOn.set(mv.id, { movement: mv, sources: [l.key] });
    }
  }
  const take = (key: string, value: number) => amounts.set(key, round2(amounts.get(key)! - value));
  for (const { movement, sources } of passedOn.values()) {
    let rest = movement.amount;
    for (const key of sources) {
      const part = Math.min(rest, Math.max(0, amounts.get(key)!));
      take(key, part);
      rest = round2(rest - part);
    }
    // More than what the lines of the account received this month: the money came from before.
    if (rest > 0) take(sources[0], rest);
  }
  return amounts;
}

/** Amounts of one month, by block: the only source of the cells, the totals, the « Restant » and the chain of balances. */
interface MonthAmounts {
  lines: { line: Line; amount: number }[];
  blocks: Record<YearBlockId, number>;
  expenses: number;
  savings: number;
}

function monthAmounts(d: BudgetData, m: MonthKey, mode: YearMode): MonthAmounts {
  const budgeted = budgetLines(d, m);
  const setAside = mode === 'real' ? setAsideAmounts(d, m, budgeted) : null;
  // Budgeted: the budget of the line. Real: its actual, except for savings and investments (see `setAsideAmounts`).
  const lines = budgeted.map(line => ({ line, amount: mode === 'budget' ? line.budget : ((setAside!.has(line.key) ? setAside!.get(line.key) : line.actual) ?? 0) }));
  const block = (id: BlockKey) => sum(lines.filter(x => x.line.block === id).map(x => x.amount));
  // Envelopes count their allocation in both modes, never what was spent from them (RG9). Every allocation of the month counts, as on the Budget
  // screen, the ones of envelopes deleted since included.
  const env = sum(Object.values(d.months[m]?.alloc ?? {}));
  const blocks = { rev: block('rev'), fix: block('fix'), var: block('var'), cre: block('cre'), inv: block('inv'), epa: block('epa'), env };
  return { lines, blocks, expenses: sum([blocks.fix, blocks.var, blocks.cre]), savings: sum([blocks.inv, blocks.epa, env]) };
}

/**
 * Filled months (RG16 to RG18): initialized and not before the first month of the budget; in real mode, not in the future either.
 * The budget model never fills a month that is not initialized.
 */
function isFilled(d: BudgetData, m: MonthKey, mode: YearMode, today: MonthKey): boolean {
  if (d.firstMonth === null || compareMonths(m, d.firstMonth) < 0 || !d.months[m]?.initialized) return false;
  return mode === 'budget' || compareMonths(m, today) <= 0;
}

interface Filled {
  amounts: MonthAmounts;
  opening: number;
  closing: number;
}

/**
 * The continuous chain of balances (RG13 to RG15, RG19): starts from the opening balance of the main account on the first month of the budget
 * and runs month after month, across years. A month that is not filled adds nothing: the next one takes the last known closing balance.
 * Returns the filled months of `year`, by month key. Year closings and their adjusted balances are ignored.
 */
function chain(d: BudgetData, year: number, mode: YearMode, today: MonthKey): Map<MonthKey, Filled> {
  const out = new Map<MonthKey, Filled>();
  if (d.firstMonth === null) return out;
  let balance = mainAccount(d)?.openingBalance ?? 0;
  for (let m = d.firstMonth; compareMonths(m, monthKey(year, 11)) <= 0; m = addMonths(m, 1)) {
    if (!isFilled(d, m, mode, today)) continue;
    const amounts = monthAmounts(d, m, mode);
    const closing = round2(balance + amounts.blocks.rev - amounts.expenses - amounts.savings);
    if (compareMonths(m, monthKey(year, 0)) >= 0) out.set(m, { amounts, opening: balance, closing });
    balance = closing;
  }
  return out;
}

export function yearView(d: BudgetData, ledger: Ledger, year: number, mode: YearMode, today: MonthKey): YearViewData {
  const keys = Array.from({ length: 12 }, (_, i) => monthKey(year, i));
  const filled = chain(d, year, mode, today);
  const caption = (k: MonthKey): YearMonthHead['caption'] => {
    if (d.firstMonth === null || compareMonths(k, d.firstMonth) < 0) return 'avant le début';
    if (!d.months[k]?.initialized) return 'non init.';
    return k === today ? 'en cours' : '';
  };
  const months: YearMonthHead[] = keys.map(k => ({ month: k, filled: filled.has(k), caption: caption(k) }));
  const perMonth = (f: (x: Filled) => number): YearValues => keys.map(k => (filled.has(k) ? f(filled.get(k)!) : null));
  const minus = (...ids: YearBlockId[]) => perMonth(({ amounts }) => round2(amounts.blocks.rev - sum(ids.map(id => amounts.blocks[id]))));

  // « Solde compte » is not filtered by the cascade rules: it keeps the months it was read at before this spec (RG25).
  const balanceMonths = keys.map(k =>
    mode === 'budget' ? !!d.months[k]?.initialized : d.firstMonth !== null && compareMonths(k, d.firstMonth) >= 0 && compareMonths(k, today) <= 0,
  );
  const blocks = YEAR_BLOCKS.map(({ id, label }): YearBlock => {
    const values = perMonth(x => x.amounts.blocks[id]);
    if (id === 'env') return { id, label, values, ...envelopeSections(d, ledger, keys, filled, balanceMonths) };
    return { id, label, values, sections: lineSections(d, ledger, keys, filled, balanceMonths, id), balance: blockBalance(d, ledger, keys, balanceMonths, id) };
  });
  const known = blocks.map(b => b.balance).filter((b): b is number => b !== null);

  return {
    year,
    mode,
    hasData: filled.size > 0,
    months,
    blocks,
    expenses: perMonth(x => x.amounts.expenses),
    savings: perMonth(x => x.amounts.savings),
    remaining: {
      fix: minus('fix'),
      var: minus('fix', 'var'),
      expenses: minus('fix', 'var', 'cre'),
      inv: minus('fix', 'var', 'cre', 'inv'),
      epa: minus('fix', 'var', 'cre', 'inv', 'epa'),
      savings: minus('fix', 'var', 'cre', 'inv', 'epa', 'env'),
    },
    opening: perMonth(x => x.opening),
    closing: perMonth(x => x.closing),
    balanceTotal: known.length ? sum(known) : null,
  };
}

const rowId = (section: string, name: string) => `${section}\u0000${name}`;

/**
 * The row of each line key of a block in a year (RG70): the section and name the key has in the latest initialized month of the year, so that a
 * renamed line keeps a single row. Keys that end up with the same section and name share a row. Everything that finds a row by its section and
 * name (cells, recap, « Détails », balance) goes through here.
 */
function rowsByKey(d: BudgetData, year: number, block: BlockKey): Map<string, { section: string; name: string }> {
  const rows = new Map<string, { section: string; name: string }>();
  for (let i = 0; i < 12; i++) {
    const k = monthKey(year, i);
    if (!d.months[k]?.initialized) continue;
    for (const l of budgetLines(d, k)) if (l.block === block) rows.set(l.key, { section: l.section, name: l.name });
  }
  return rows;
}

/** Sections and lines of a budget block: one line per row of `rowsByKey` over the filled months, in order of appearance. */
function lineSections(d: BudgetData, ledger: Ledger, keys: MonthKey[], filled: Map<MonthKey, Filled>, balanceMonths: boolean[], block: BlockKey): YearSection[] {
  const sections = new Map<string, Map<string, YearValues>>();
  const rows = rowsByKey(d, parseMonth(keys[0]).year, block);
  keys.forEach((k, i) => {
    for (const { line, amount } of filled.get(k)?.amounts.lines ?? []) {
      if (line.block !== block) continue;
      const { section, name } = rows.get(line.key)!;
      const lines = sections.get(section) ?? new Map<string, YearValues>();
      sections.set(section, lines);
      // A line absent from a month stays null there: its total and mean only cover the months where it exists (spec 0044, RG9).
      const values = lines.get(name) ?? keys.map(() => null);
      lines.set(name, values);
      values[i] = round2((values[i] ?? 0) + amount);
    }
  });
  // Balance of the account of each line, read at the last month of `balanceMonths` where the line exists.
  const balances = new Map<string, number | null>();
  keys.forEach((k, i) => {
    if (!balanceMonths[i] || !d.months[k]?.initialized) return;
    for (const l of budgetLines(d, k)) {
      if (l.block !== block || !l.linkedAccountId) continue;
      const row = rows.get(l.key)!;
      balances.set(rowId(row.section, row.name), estimatedBalance(d, ledger, k, l)?.value ?? null);
    }
  });
  return [...sections].map(([title, lines]) => ({
    title,
    lines: [...lines].map(([name, values]) => ({ name, values, balance: balances.get(rowId(title, name)) ?? null })),
  }));
}

/** Estimated balance of the accounts of a savings/investment block at its last month (shared accounts count once); null for other blocks. */
function blockBalance(d: BudgetData, ledger: Ledger, keys: MonthKey[], balanceMonths: boolean[], block: BlockKey): number | null {
  if (block !== 'epa' && block !== 'inv') return null;
  const i = balanceMonths.lastIndexOf(true);
  if (i < 0 || !d.months[keys[i]]?.initialized) return null;
  return estimatedBalanceTotal(d, ledger, keys[i], block);
}

/** « Enveloppes »: one line per envelope with its monthly allocation; the balance is the one of its account (virtual + cash). */
function envelopeSections(d: BudgetData, ledger: Ledger, keys: MonthKey[], filled: Map<MonthKey, Filled>, balanceMonths: boolean[]): Pick<YearBlock, 'sections' | 'balance' | 'spent'> {
  const last = balanceMonths.lastIndexOf(true);
  // The same entries as the recap and the click of a cell (`yearCellEntries`): the `env` expenses, money coming back to the envelope not deducted.
  const spentBy = (keep: (envelopeId: string) => boolean): YearValues =>
    keys.map(k => (filled.has(k) ? sum(d.transactions.filter(t => t.month === k && t.type === 'env' && keep(t.target)).map(t => t.amount)) : null));
  // An envelope archived before every month shown has no line (spec 0070, RG10); its past years keep it, under its own name (RG12).
  const lines: YearLine[] = d.envelopes.filter(e => keys.some(k => isEnvelopeActive(d, e.id, k))).map(e => ({
    name: e.name,
    ...(e.emoji ? { emoji: e.emoji } : {}),
    values: keys.map(k => (filled.has(k) ? (d.months[k].alloc[e.id] ?? 0) : null)),
    spent: spentBy(id => id === e.id),
    balance: last < 0 ? null : (envelopeAccountTotal(d, ledger, e.id, keys[last])?.total ?? null),
  }));
  const known = lines.map(l => l.balance).filter((b): b is number => b !== null);
  const existing = new Set(d.envelopes.map(e => e.id));
  const orphans = keys.map(k => (filled.has(k) ? sum(Object.entries(d.months[k].alloc).filter(([id]) => !existing.has(id)).map(([, v]) => v)) : null));
  const orphanSpent = spentBy(id => !existing.has(id));
  if ([...orphans, ...orphanSpent].some(v => !!v)) lines.push({ name: DELETED_ENVELOPES, values: orphans, spent: orphanSpent, balance: null, deleted: true });
  const spent = keys.map((k, i) => (filled.has(k) ? sum(lines.map(l => l.spent![i] ?? 0)) : null));
  return { sections: lines.length ? [{ title: '', lines }] : [], balance: known.length ? sum(known) : null, spent };
}

/**
 * « Détails » of a line (right click): the real entries of the line over the year, oldest first, one block per entry
 * (date, label, amount). No free text: the annotation is not shown here (spec 0051, RG10). Empty text when the line has no entry.
 * A budget row is found by its section and name, which stand for all its line keys (`rowsByKey`); an envelope (block `env`) by its name.
 */
export function yearLineDetails(d: BudgetData, year: number, block: YearBlockId, section: string, name: string): string {
  const targets = new Set<string>();
  if (block === 'env') {
    for (const e of d.envelopes) if (e.name === name) targets.add(e.id);
  } else {
    for (const [key, row] of rowsByKey(d, year, block)) if (row.section === section && row.name === name) targets.add(key);
  }
  const prefix = `${year}-`;
  const txs = d.transactions
    .filter(t => t.month.startsWith(prefix) && targets.has(t.target))
    .sort((a, b) => (bankDateOf(a, d) < bankDateOf(b, d) ? -1 : bankDateOf(a, d) > bankDateOf(b, d) ? 1 : 0));
  return txs
    .map(t => {
      const [, mm, dd] = bankDateOf(t, d).split('-');
      return `${dd}/${mm} · ${t.label} · ${t.amount.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
    })
    .join('\n\n');
}

/** Entries of one line of the annual table for one month: the filter the Opérations tab opens with, and a recap for the tooltip. */
export interface YearCellEntries {
  type: TxType;
  target: string;
  count: number;
  total: number;
  /** The biggest entries of the month, at most `TOP_ENTRIES`. */
  top: { label: string; amount: number; date: string }[];
}

const TOP_ENTRIES = 5;

/** Entry type written by the lines of a block; absent for the blocks whose entries are not shown in Opérations (savings, investments). */
const TX_TYPE_OF_BLOCK: Partial<Record<YearBlockId, TxType>> = { rev: 'rev', var: 'var', fix: 'fix', cre: 'fix', env: 'env' };

/** Entries behind the cell (line `name` of `block`/`section`, `month`); null when the block has no entries to show or the line does not exist that month. */
export function yearCellEntries(d: BudgetData, month: MonthKey, block: YearBlockId, section: string, name: string): YearCellEntries | null {
  const type = TX_TYPE_OF_BLOCK[block];
  if (!type) return null;
  let target: string | undefined;
  if (block === 'env') target = d.envelopes.find(e => e.name === name)?.id;
  else {
    const rows = rowsByKey(d, parseMonth(month).year, block);
    // The line of the row in that month, whatever it was called then.
    target = budgetLines(d, month).find(l => l.block === block && rows.get(l.key)?.section === section && rows.get(l.key)?.name === name)?.key;
  }
  if (!target) return null;
  const txs = d.transactions.filter(t => t.month === month && t.type === type && t.target === target);
  if (txs.length === 0) return null;
  const top = [...txs]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, TOP_ENTRIES)
    .map(t => ({ label: t.label, amount: t.amount, date: bankDateOf(t, d) }));
  return { type, target, count: txs.length, total: round2(txs.reduce((a, t) => a + t.amount, 0)), top };
}

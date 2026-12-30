import { isAccountTransfer, isTransactionInBudget, lineDisplayName } from './bank';
import { bankDateOf } from './lineExpenses';
import { round2 } from './format';
import { monthLines } from './ledger';
import type { BudgetData, MonthKey, Transaction } from './types';

/*
 * Expenses paid by savings (`epd`, spec 0035): which ones a month counts, and their detail by savings line (spec 0064).
 * The amount of the header cell and the list of its bubble both start from `savingsFundedTransactions`: they cannot diverge.
 */

export const savingsFundedTransactions = (d: BudgetData, m: MonthKey): Transaction[] =>
  d.transactions.filter(t => t.month === m && t.type === 'epd' && isTransactionInBudget(d, t));

export interface SavingsFundedExpense {
  id: string;
  /** `YYYY-MM-DD` (date at the bank). */
  date: string;
  label: string;
  amount: number;
}

export interface SavingsFundedGroup {
  /** Key of the savings line. */
  key: string;
  lineName: string;
  accountName: string;
  total: number;
  /** Most recent first. */
  expenses: SavingsFundedExpense[];
}

export interface SavingsFundedDetail {
  groups: SavingsFundedGroup[];
  total: number;
}

const DELETED = 'Supprimé';
const sumOf = (xs: { amount: number }[]) => round2(xs.reduce((s, x) => s + x.amount, 0));

/**
 * Keys of the savings lines in the order the Budget screen shows them: the « Épargne » block (lines gathered by section,
 * sections in order of first appearance), then the transfers between accounts, which have their own card below.
 */
function savingsLineOrder(d: BudgetData, m: MonthKey): string[] {
  const epa = monthLines(d, m).filter(l => l.block === 'epa');
  const inBlock = epa.filter(l => !isAccountTransfer(d, l));
  const sections = [...new Set(inBlock.map(l => l.section))];
  const bySection = sections.flatMap(s => inBlock.filter(l => l.section === s));
  return [...bySection, ...epa.filter(l => isAccountTransfer(d, l))].map(l => l.key);
}

export function savingsFundedDetail(d: BudgetData, m: MonthKey): SavingsFundedDetail {
  const txs = savingsFundedTransactions(d, m);
  const order = savingsLineOrder(d, m);
  const lines = monthLines(d, m);
  // A line that no longer exists goes last.
  const rank = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
  const keys = [...new Set(txs.map(t => t.target))].sort((a, b) => rank(a) - rank(b));
  const groups = keys.map(key => {
    const own = txs.filter(t => t.target === key);
    const line = lines.find(l => l.key === key);
    // One account per line in practice; several names only if the dedicated account of the line changed during the month.
    const accountNames = new Set(own.map(t => d.accounts.find(a => a.id === t.accountId)?.name ?? DELETED));
    return {
      key,
      lineName: line ? lineDisplayName(d, line) : DELETED,
      accountName: [...accountNames].join(', '),
      total: sumOf(own),
      expenses: own
        .map(t => ({ id: t.id, date: bankDateOf(t, d), label: t.label, amount: t.amount }))
        .sort((a, b) => b.date.localeCompare(a.date)),
    };
  });
  return { groups, total: sumOf(txs) };
}

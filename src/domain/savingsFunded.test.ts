import { describe, expect, it } from 'vitest';
import { defaultBankAccounts } from './bank';
import { monthSummary } from './budget';
import { emptyData } from './empty';
import { Ledger } from './ledger';
import { savingsFundedDetail } from './savingsFunded';
import type { BankAccount, BudgetData, Line, Transaction } from './types';

const M = '2027-09';

const account = (id: string, name: string): BankAccount => ({ id, name, hue: 0, isDefault: false, archived: false, inBudget: true, openingBalance: 0, openingMonth: M, kind: 'epargne' });
const savingsLine = (key: string, linkedAccountId: string, section = 'Long terme'): Line => ({ key, block: 'epa', section, name: `ligne ${key}`, budget: 100, actual: null, linkedAccountId });
const tx = (id: string, amount: number, target: string, extra: Partial<Transaction> = {}): Transaction => ({ id, month: M, day: 1, label: id, amount, type: 'epd', target, accountId: target === 'mada' ? 'livret' : 'lydia', ...extra });

function sample(transactions: Transaction[] = [tx('hotel', 15, 'lydia', { day: 3 }), tx('visa', 15, 'mada'), tx('billets', 80, 'lydia', { day: 12 })]): BudgetData {
  const d = emptyData();
  d.firstMonth = M;
  d.accounts = [...defaultBankAccounts(M), account('lydia', 'Lydia'), account('livret', 'Livret')];
  d.months[M] = { initialized: true, lines: [savingsLine('lydia', 'lydia'), savingsLine('mada', 'livret')], alloc: {}, transfersDone: {} };
  d.transactions = transactions;
  return d;
}
const cell = (d: BudgetData) => monthSummary(d, new Ledger(d, M), M).fundedBySavings;

describe('détail des dépenses payées par l’épargne (spec 0064)', () => {
  it('un groupe par ligne, avec compte payeur et sous-total, du plus récent au plus ancien (RG4, RG5, CA2)', () => {
    const { groups } = savingsFundedDetail(sample(), M);
    expect(groups.map(g => [g.lineName, g.accountName, g.total])).toEqual([['ligne lydia', 'Lydia', 95], ['ligne mada', 'Livret', 15]]);
    expect(groups[0].expenses.map(e => [e.date, e.label, e.amount])).toEqual([['2027-09-12', 'billets', 80], ['2027-09-03', 'hotel', 15]]);
  });

  it('la date est la date bancaire quand elle est connue (RG5)', () => {
    const d = sample([tx('a', 1, 'lydia', { bankDate: '2027-08-30' })]);
    expect(savingsFundedDetail(d, M).groups[0].expenses[0].date).toBe('2027-08-30');
  });

  it('les groupes suivent l’ordre du Budget (par section), « Supprimé » en dernier', () => {
    const d = sample([tx('x', 1, 'disparue'), tx('c', 1, 'c'), tx('b', 1, 'b'), tx('a', 1, 'a')]);
    d.months[M].lines = [savingsLine('a', 'lydia', 'Long terme'), savingsLine('b', 'lydia', 'Moyen terme'), savingsLine('c', 'lydia', 'Long terme')];
    expect(savingsFundedDetail(d, M).groups.map(g => g.lineName)).toEqual(['ligne a', 'ligne c', 'ligne b', 'Supprimé']);
  });

  it('le total égale la case et la somme des sous-totaux, au centime (RG6, CA3)', () => {
    const d = sample([tx('a', 0.1, 'lydia'), tx('b', 0.2, 'lydia'), tx('c', 0.7, 'mada'), tx('d', 33.33, 'disparue')]);
    const detail = savingsFundedDetail(d, M);
    expect(detail.total).toBe(34.33);
    expect(detail.total).toBe(cell(d));
    expect(Math.round(detail.groups.reduce((s, g) => s + g.total, 0) * 100) / 100).toBe(detail.total);
  });

  it('écarte les autres mois, les autres types, le hors budget et les opérations affectées (RG3, CA4)', () => {
    const d = sample([
      tx('gardee', 10, 'lydia'),
      tx('autre mois', 20, 'lydia', { month: '2027-08' }),
      tx('autre type', 30, 'lydia', { type: 'epa' }),
      tx('hors budget', 40, 'lydia', { offBudget: true }),
      tx('affectee', 50, 'lydia', { type: 'var', assignedAccountId: 'lydia' }),
    ]);
    const detail = savingsFundedDetail(d, M);
    expect(detail.groups.flatMap(g => g.expenses.map(e => e.label))).toEqual(['gardee']);
    expect(detail.total).toBe(10);
    expect(cell(d)).toBe(10);
  });

  it('aucune dépense : aucun groupe, total nul', () => {
    expect(savingsFundedDetail(sample([]), M)).toEqual({ groups: [], total: 0 });
  });
});

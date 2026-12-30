import { describe, expect, it } from 'vitest';
import { defaultBankAccounts } from './bank';
import { emptyData } from './empty';
import { Ledger } from './ledger';
import type { BlockKey, BudgetData, Line } from './types';
import { yearIndicators } from './yearIndicators';
import { yearView } from './yearView';

const ln = (key: string, block: BlockKey, budget: number): Line => ({ key, block, section: 'Général', name: key, budget, actual: null });

/** One initialized month per entry of `months`: [income, fixed, variable, credit, savings]. */
function budget(months: Record<string, [number, number, number, number, number]>): BudgetData {
  const d = emptyData();
  d.firstMonth = '2027-01';
  d.accounts = defaultBankAccounts('2027-01');
  d.accounts.find(a => a.isDefault)!.openingBalance = 100;
  for (const [m, [rev, fix, vr, cre, epa]] of Object.entries(months))
    d.months[m] = { initialized: true, lines: [ln('r', 'rev', rev), ln('f', 'fix', fix), ln('v', 'var', vr), ln('c', 'cre', cre), ln('e', 'epa', epa)], alloc: {}, transfersDone: {} };
  return d;
}

const run = (d: BudgetData, year = 2027) => yearIndicators(yearView(d, new Ledger(d, '2027-01'), year, 'budget', '2027-01'));

describe('indicateurs (RG32 à RG35, CA16)', () => {
  const d = budget({ '2027-01': [1000, 300, 100, 100, 200], '2027-02': [2000, 300, 200, 0, 800] });

  it('cartes : totaux et moyennes des mois renseignés, solde de début et de fin', () => {
    const k = run(d);
    expect(k.income).toEqual({ total: 3000, mean: 1500 });
    expect(k.expenses).toEqual({ total: 1000, mean: 500 });
    expect(k.savings.total).toBe(1000);
    expect(k.savings.pctOfIncome).toBeCloseTo(33.33, 1);
    expect(k.balance).toEqual({ opening: 100, closing: 1100 });
  });

  it('emploi des revenus : cinq parts dont la somme vaut les revenus', () => {
    const u = run(d).usage;
    expect(u.map(x => [x.id, x.amount])).toEqual([['fix', 600], ['var', 300], ['cre', 100], ['sav', 1000], ['left', 1000]]);
    expect(u[0].pct).toBe(20);
  });

  it('CA29 : taux mensuels, mois sans données absent, moyenne des taux affichés (RG38, RG39)', () => {
    const k = run(budget({ '2027-01': [1000, 0, 0, 0, 200], '2027-03': [500, 0, 0, 0, 200] }));
    expect(k.rates.slice(0, 3)).toEqual([20, null, 40]);
    expect(k.meanRate).toBe(30);
    // Not the percentage of the card: 400 / 1500.
    expect(k.savings.pctOfIncome).toBeCloseTo(26.67, 1);
  });

  it('un mois renseigné sans revenu n’a pas de taux', () => {
    const k = run(budget({ '2027-01': [0, 10, 0, 0, 50] }));
    expect(k.rates[0]).toBeNull();
    expect(k.meanRate).toBeNull();
    expect(k.savings.pctOfIncome).toBeNull();
    expect(k.usage[3].pct).toBeNull();
  });

  it('année sans donnée : tout est nul', () => {
    const k = run(d, 2030);
    expect(k.income).toEqual({ total: null, mean: null });
    expect(k.savings).toEqual({ total: null, pctOfIncome: null });
    expect(k.balance).toEqual({ opening: null, closing: null });
    expect(k.usage).toEqual([]);
    expect(k.meanRate).toBeNull();
  });
});

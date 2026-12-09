import { describe, expect, it } from 'vitest';
import { defaultBankAccounts, newEnvelopeAccount } from './bank';
import { emptyData } from './empty';
import { Ledger } from './ledger';
import type { BlockKey, BudgetData, Line, Transaction } from './types';
import { defaultReportYear, reportYears, yearReport } from './yearReport';

const TODAY = '2026-03-15';

const ln = (key: string, block: BlockKey, budget: number, extra: Partial<Line> = {}): Line => ({ key, block, section: 'Général', name: key, budget, actual: null, ...extra });

const tx = (id: string, month: string, amount: number, extra: Partial<Transaction> = {}): Transaction => ({ id, month, day: 10, label: `LIBELLE-${id}`, amount, type: 'var', target: 'cou', ...extra });

const CATS = ['Alimentation', 'Logement', 'Transport', 'Loisirs', 'Santé', 'Abonnements', 'Autres'];

/**
 * Budget started in 2025-01. 2025 and 2026-01 to 2026-03 (March = current month) are initialized; April 2026 is initialized but in the future.
 * Each month: salary 3 000 €, groceries budget 300 € (spent 200 €), a savings line, two envelopes (allocation 200 € and 100 €).
 */
function base(): BudgetData {
  const d = emptyData();
  d.firstMonth = '2025-01';
  d.accounts = defaultBankAccounts('2025-01');
  d.envelopes = [
    { id: 'vac', name: 'Vacances', hue: 40, openingCash: 0, accountId: 'acc-vac', emoji: '🏖️' },
    { id: 'san', name: 'Santé', hue: 90, openingCash: 0, accountId: 'acc-san' },
  ];
  d.accounts.push(newEnvelopeAccount('acc-vac', 'vac', 'Vacances', 40, 0, '2025-01'), newEnvelopeAccount('acc-san', 'san', 'Santé', 90, 0, '2025-01'));
  d.categories = CATS.map((name, i) => ({ id: `c${i}`, name, hue: i * 40 }));
  const months = [...Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, '0')}`), '2026-01', '2026-02', '2026-03', '2026-04'];
  for (const m of months) {
    d.months[m] = {
      initialized: true,
      lines: [ln('sal', 'rev', 3000, { actual: 3000 }), ln('cou', 'var', 300, { name: 'Courses', actual: 200 }), ln('lt', 'epa', 100, { name: 'Épargne' })],
      alloc: { vac: 200, san: 100 },
      transfersDone: {},
    };
  }
  return d;
}

const line = (d: BudgetData, month: string, key: string) => d.months[month].lines.find(l => l.key === key)!;
const run = (d: BudgetData, year = 2026, today = TODAY) => yearReport(d, new Ledger(d, today.slice(0, 7)), year, today);

describe('années proposées (CA1)', () => {
  it('toutes les années qui ont une écriture ou un budget, croissantes', () => {
    const d = emptyData();
    d.transactions = [tx('a', '2026-02', 10), tx('b', '2025-06', 10)];
    expect(reportYears(d)).toEqual([2025, 2026]);
  });

  it('un mois initialisé, un budget de catégorie ou un virement suffisent', () => {
    const d = emptyData();
    d.months['2024-05'] = { initialized: true, lines: [], alloc: {}, transfersDone: {} };
    d.categoryBudgets = [{ categoryId: 'c0', month: '2027-01', amount: 100 }];
    d.accountMovements = [{ id: 'm', month: '2023-03', day: 1, label: 'x', amount: 5, fromAccountId: 'a', toAccountId: 'b' }];
    expect(reportYears(d)).toEqual([2023, 2024, 2027]);
  });

  it('aucune donnée : aucune année', () => {
    expect(reportYears(emptyData())).toEqual([]);
  });

  it('l’année en cours par défaut, sinon la plus récente', () => {
    expect(defaultReportYear([2025, 2026], '2026-03-15')).toBe(2026);
    expect(defaultReportYear([2024, 2025], '2026-03-15')).toBe(2025);
    expect(defaultReportYear([], '2026-03-15')).toBeNull();
  });

  it('une année sans donnée : hasData faux', () => {
    expect(run(base(), 2030).hasData).toBe(false);
    expect(run(base(), 2026).hasData).toBe(true);
  });
});

describe('patrimoine (CA2, CA3)', () => {
  it('CA2 : 40 000 € fin décembre N-1 et 45 000 € à la fin connue, variation +5 000 € (+12,5 %)', () => {
    const d = base();
    d.statements['2025-12'] = { lt: 40000 };
    d.statements['2026-03'] = { lt: 45000 };
    const w = run(d).wealth;
    expect([w.start, w.end]).toEqual([40000, 45000]);
    expect(w.change).toEqual({ amount: 5000, pct: 12.5 });
  });

  it('année en cours : la fin est lue à la date du jour', () => {
    const d = base();
    expect(run(d).wealth.endDate).toBe(TODAY);
  });

  it('année passée : la fin est le dernier jour du dernier mois connu', () => {
    const d = base();
    expect(run(d, 2025, TODAY).wealth.endDate).toBe('2025-12-31');
  });

  it('CA3 : patrimoine du 1er janvier inconnu, la variation est absente (jamais 0)', () => {
    const d = base();
    // 2025 starts the budget: no December 2024.
    const w = run(d, 2025).wealth;
    expect(w.start).toBeNull();
    expect(w.end).not.toBeNull();
    expect(w.change).toBeNull();
  });

  it('un départ à 0 donne un montant mais pas de pourcentage', () => {
    const d = base();
    d.statements['2026-03'] = { lt: 800 };
    const w = run(d).wealth;
    expect(w.change!.amount).toBe(800);
    expect(w.change!.pct).toBeNull();
  });
});

describe('année en cours (RG2)', () => {
  it('provisoire, mois futurs vides et hors des moyennes', () => {
    const r = run(base());
    expect(r.provisional).toBe(true);
    expect(r.months.map(m => m.known)).toEqual([true, true, true, false, false, false, false, false, false, false, false, false]);
    expect(r.months[3]).toMatchObject({ income: null, expenses: null, balance: null, rate: null });
    // Mean over the 3 months that exist, never over 12.
    expect(r.averages!.income).toBe(3000);
    expect(r.totals!.income).toBe(9000);
  });

  it('année passée : non provisoire', () => {
    expect(run(base(), 2025).provisional).toBe(false);
  });
});

describe('mois par mois (CA5, CA6)', () => {
  it('CA6 : revenus 2 800 €, dépenses 2 450 € : solde +350 €, taux 12,5 %', () => {
    const d = base();
    line(d, '2026-01', 'sal').actual = 2800;
    line(d, '2026-01', 'cou').actual = 2450;
    expect(run(d).months[0]).toMatchObject({ income: 2800, expenses: 2450, balance: 350, rate: 12.5 });
  });

  it('revenus à 0 : pas de taux d’épargne', () => {
    const d = base();
    line(d, '2026-01', 'sal').actual = 0;
    expect(run(d).months[0].rate).toBeNull();
  });

  it('totaux et moyennes sur les mois existants', () => {
    const d = base();
    line(d, '2026-01', 'cou').actual = 500;
    const r = run(d);
    expect(r.totals).toEqual({ income: 9000, expenses: 900, balance: 8100, rate: 90 });
    expect(r.averages).toEqual({ income: 3000, expenses: 300, balance: 2700, rate: 90 });
  });

  it('CA5 : virements entre comptes et entrées d’enveloppes exclus des revenus et dépenses', () => {
    const d = base();
    const before = run(d).months;
    d.accountMovements = [{ id: 'mv', month: '2026-02', day: 3, label: 'Virement', amount: 700, fromAccountId: 'acc-main', toAccountId: 'acc-cash' }];
    d.transactions.push(tx('in', '2026-02', 150, { type: 'envin', target: 'vac', accountId: 'acc-vac' }));
    expect(run(d).months).toEqual(before);
  });
});

describe('top des catégories (CA7)', () => {
  function sevenCategories(): BudgetData {
    const d = base();
    // c0 = 700, c1 = 600, ... c6 = 100 (all in January)
    CATS.forEach((_, i) => d.transactions.push(tx(`t${i}`, '2026-01', (7 - i) * 100, { categoryId: `c${i}` })));
    return d;
  }

  it('5 catégories sur 7, triées par dépenses réelles', () => {
    const top = run(sevenCategories()).topCategories;
    expect(top.map(c => c.name)).toEqual(['Alimentation', 'Logement', 'Transport', 'Loisirs', 'Santé']);
    expect(top.map(c => c.actual)).toEqual([700, 600, 500, 400, 300]);
  });

  it('écart annuel = réel − budget cumulés ; sans budget, ni budget ni écart', () => {
    const d = sevenCategories();
    d.categoryBudgets = [
      { categoryId: 'c0', month: '2026-01', amount: 500 },
      { categoryId: 'c0', month: '2026-02', amount: 100 },
      // March is the current month, so it counts too; April does not (future).
      { categoryId: 'c0', month: '2026-04', amount: 900 },
    ];
    const top = run(d).topCategories;
    expect(top[0]).toMatchObject({ budget: 600, actual: 700, gap: 100 });
    expect(top[1]).toMatchObject({ budget: null, gap: null });
  });

  it('une catégorie sans dépense ne figure pas', () => {
    expect(run(base()).topCategories).toEqual([]);
  });
});

describe('enveloppes (CA8)', () => {
  it('toutes listées, la plus défavorable en premier, écart annuel', () => {
    const d = base();
    d.transactions.push(tx('e1', '2026-01', 300, { type: 'env', target: 'san', accountId: 'acc-san' }));
    const rows = run(d).envelopes;
    // Santé: allocation 3 × 100, spent 300 → gap 0. Vacances: allocation 3 × 200, spent 0 → gap −600.
    expect(rows.map(r => [r.label, r.budget, r.actual, r.gap])).toEqual([
      ['Santé', 300, 300, 0],
      ['🏖️ Vacances', 600, 0, -600],
    ]);
  });

  it('un dépassement passe devant', () => {
    const d = base();
    d.transactions.push(tx('e1', '2026-01', 900, { type: 'env', target: 'san', accountId: 'acc-san' }));
    const rows = run(d).envelopes;
    expect(rows[0]).toMatchObject({ label: 'Santé', gap: 600 });
  });
});

describe('objectifs (CA9)', () => {
  it('un atteint, un non atteint', () => {
    const d = base();
    d.statements['2026-03'] = { lt: 12000 };
    d.goals = [
      { id: 'g1', year: 2026, kind: 'amount', name: 'Fonds de secours', target: 10000, accounts: ['lt'], position: 0 },
      { id: 'g2', year: 2026, kind: 'amount', name: 'Voyage', target: 20000, accounts: ['lt'], position: 1 },
      { id: 'g3', year: 2027, kind: 'amount', name: 'Autre année', target: 1, accounts: ['lt'], position: 0 },
    ];
    const goals = run(d).goals;
    expect(goals.map(g => [g.name, g.reached])).toEqual([['Fonds de secours', true], ['Voyage', false]]);
    expect(goals[1].pct).toBe(60);
  });

  it('un plafond est atteint tant qu’il n’est pas dépassé', () => {
    const d = base();
    d.goals = [
      { id: 'cap1', year: 2026, kind: 'cap', name: 'Plafond', target: 1000, scope: { kind: 'line', key: 'cou' }, position: 0 },
      { id: 'cap2', year: 2026, kind: 'cap', name: 'Plafond serré', target: 100, scope: { kind: 'line', key: 'cou' }, position: 1 },
    ];
    expect(run(d).goals.map(g => g.reached)).toEqual([true, false]);
  });

  it('aucun objectif : liste vide (état vide à l’écran)', () => {
    expect(run(base()).goals).toEqual([]);
  });
});

describe('faits marquants (CA10 à CA13)', () => {
  it('CA10 : meilleur et pire mois', () => {
    const d = base();
    line(d, '2026-01', 'cou').actual = 500; // solde 2 500
    line(d, '2026-02', 'cou').actual = 100; // solde 2 900
    // mars : 2 800
    const h = run(d).highlights;
    expect(h.bestMonth).toEqual({ month: '2026-02', balance: 2900 });
    expect(h.worstMonth).toEqual({ month: '2026-01', balance: 2500 });
  });

  it('un seul mois, ou des soldes égaux : ni meilleur ni pire mois', () => {
    const d = base();
    expect(run(d).highlights.bestMonth).toBeNull(); // 3 months, same balance
    expect(run(d, 2030).highlights.worstMonth).toBeNull();
    const one = base();
    one.months['2026-02'].initialized = false;
    one.months['2026-03'].initialized = false;
    expect(run(one).highlights.bestMonth).toBeNull();
  });

  it('CA11 : la plus grosse dépense a un montant, une catégorie et une date, jamais le libellé', () => {
    const d = base();
    d.transactions.push(tx('big', '2026-02', 1200, { categoryId: 'c4', label: 'CARTE SECRETE CLINIQUE', day: 12 }), tx('small', '2026-02', 90));
    const big = run(d).highlights.biggestExpense!;
    expect(big).toEqual({ amount: 1200, category: 'Santé', date: '2026-02-12' });
    expect(JSON.stringify(run(d))).not.toContain('SECRETE');
  });

  it('plus grosse dépense : sans catégorie, hors budget et revenus écartés ; aucune dépense : omise', () => {
    const d = base();
    expect(run(d).highlights.biggestExpense).toBeNull();
    d.transactions.push(tx('off', '2026-01', 5000, { offBudget: true }), tx('rev', '2026-01', 4000, { type: 'rev', target: 'sal' }), tx('x', '2026-01', 80));
    expect(run(d).highlights.biggestExpense).toMatchObject({ amount: 80, category: null });
  });

  it('CA12 : dérive récurrente à 3 mois de dépassement, pas à 2', () => {
    const d = base();
    const over = (cat: string, months: string[]) =>
      months.forEach(m => {
        d.categoryBudgets = [...(d.categoryBudgets ?? []), { categoryId: cat, month: m, amount: 100 }];
        d.transactions.push(tx(`${cat}-${m}`, m, 150, { categoryId: cat }));
      });
    over('c3', ['2026-01', '2026-02', '2026-03']);
    over('c2', ['2026-01', '2026-02']);
    const drifts = run(d).highlights.drifts;
    expect(drifts).toEqual([{ kind: 'category', name: 'Loisirs', months: 3 }]);
  });

  it('dérive récurrente d’une enveloppe', () => {
    const d = base();
    for (const m of ['2026-01', '2026-02', '2026-03']) d.transactions.push(tx(`e${m}`, m, 150, { type: 'env', target: 'san', accountId: 'acc-san' }));
    expect(run(d).highlights.drifts).toEqual([{ kind: 'envelope', name: 'Santé', months: 3 }]);
  });

  it('CA13 : mois de dépassement avec les enveloppes en dépassement', () => {
    const d = base();
    line(d, '2026-02', 'cou').actual = 450; // 450 > budget 300
    d.transactions.push(tx('e', '2026-02', 130, { type: 'env', target: 'san', accountId: 'acc-san' })); // 130 > allocation 100
    const o = run(d).highlights.overruns;
    expect(o).toEqual([{ month: '2026-02', envelopes: ['Santé'] }]);
  });

  it('aucun dépassement : liste vide', () => {
    expect(run(base()).highlights.overruns).toEqual([]);
  });
});

describe('lecture seule (RG8)', () => {
  it('ne modifie pas les données', () => {
    const d = base();
    d.transactions.push(tx('t', '2026-01', 50, { categoryId: 'c0' }));
    const before = structuredClone(d);
    run(d);
    expect(d).toEqual(before);
  });
});

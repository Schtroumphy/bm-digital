import { envelopeAccountTotal } from './envelopeCash';
import { describe, expect, it } from 'vitest';
import { MAIN_ACCOUNT_ID, defaultBankAccounts, newEnvelopeAccount } from './bank';
import { envelopeAlerts, lineRemaining, monthSummary, variableRemaining } from './budget';
import { dashboardView, monthTransfers } from './dashboard';
import { emptyData } from './empty';
import { goalView } from './goals';
import { seedData } from './seed';
import { Ledger } from './ledger';
import type { BlockKey, BudgetData, Line } from './types';

const TODAY = '2027-03-15';
const M = '2027-03';

const ln = (key: string, block: BlockKey, budget: number, extra: Partial<Line> = {}): Line => ({ key, block, section: '', name: key, budget, actual: null, ...extra });

/** Started in 2027-01, March initialized with income, an expense, savings and investment lines, and two envelopes. */
function started(): BudgetData {
  const d = emptyData();
  d.firstMonth = '2027-01';
  d.accounts = defaultBankAccounts('2027-01');
  d.envelopes = [
    { id: 'vac', name: 'Vacances', hue: 40, openingCash: 0, accountId: 'acc-vac' },
    { id: 'san', name: 'Santé', hue: 90, openingCash: 0, accountId: 'acc-san' },
  ];
  d.accounts.push(newEnvelopeAccount('acc-vac', 'vac', 'Vacances', 40, 0, '2027-01'), newEnvelopeAccount('acc-san', 'san', 'Santé', 90, 0, '2027-01'));
  const lines = [
    ln('sal', 'rev', 3000),
    ln('loyer', 'fix', 900),
    ln('cou', 'var', 300, { name: 'Courses', actual: 120 }),
    ln('loi', 'var', 100, { name: 'Loisirs', actual: 130 }),
    ln('lt', 'epa', 300, { name: 'Épargne LT', dueDay: 5 }),
    ln('mt', 'epa', 100, { name: 'Épargne MT' }),
    ln('etf', 'inv', 140, { name: 'Placement ETF', dueDay: 28 }),
  ];
  for (const m of ['2027-01', '2027-02', M]) {
    d.months[m] = { initialized: true, lines: lines.map(l => ({ ...l })), alloc: { vac: 200, san: 0 }, transfersDone: {} };
  }
  d.statements[M] = { lt: 5000 };
  d.goals = [
    { id: 'g-secours', year: 2027, kind: 'amount', name: 'Fonds de secours', target: 10000, accounts: ['lt'], emergency: true, position: 0 },
    { id: 'g-invest', year: 2027, kind: 'amount', name: 'Investir 21K', target: 21000, accounts: ['etf'], position: 1 },
    { id: 'g-taux', year: 2027, kind: 'rate', name: 'Taux d’épargne', target: 20, position: 2 },
    { id: 'g-resto', year: 2027, kind: 'cap', name: 'Loisirs', target: 600, scope: { kind: 'line', key: 'loi' }, position: 3 },
  ];
  return d;
}
const view = (d: BudgetData) => dashboardView(d, new Ledger(d, '2027-03'), M, TODAY);
const emergencyOf = (v: ReturnType<typeof view>) => {
  if (v.emergency.kind !== 'goal') throw new Error('fonds de secours attendu');
  return v.emergency.view;
};


const todo = (d: BudgetData) => view(d).todo!;

describe('bandeau KPI (CA1, CA2)', () => {
  it('reprend les calculs existants du même mois', () => {
    const d = started();
    const ledger = new Ledger(d, '2027-03');
    const s = monthSummary(d, ledger, M);
    const k = view(d).kpis!;
    expect(k).toMatchObject({ remaining: s.remaining, income: s.income, expenses: s.expenses, grossSavings: s.grossSavings, realSavings: s.realSavings, savingsRate: s.savingsRate, savingsRateTarget: 20 });
    expect(k.variableRemaining).toBe(variableRemaining(d, M));
    expect(k.savingsVsGross).toBe(Math.round((s.realSavings - s.grossSavings) * 100) / 100);
  });

  it('le réel des revenus est la somme des réels des lignes rev', () => {
    const d = started();
    d.months[M].lines.find(l => l.key === 'sal')!.actual = 2950;
    expect(view(d).kpis!.incomeActual).toBe(2950);
  });

  it('revenus à 0 : taux à 0 % et donut vide', () => {
    const d = started();
    for (const l of d.months[M].lines) if (l.block === 'rev') l.budget = 0;
    const v = view(d);
    expect(v.kpis!.savingsRate).toBe(0);
    expect(v.donut!.slices.every(x => !x.drawn && x.pct === null)).toBe(true);
  });
});

describe('donut (CA3)', () => {
  it('sept parts dans l’ordre de la légende, % rapportés aux revenus', () => {
    const d = started();
    const v = view(d);
    expect(v.donut!.slices.map(x => x.id)).toEqual(['cre', 'var', 'epa', 'remaining', 'fix', 'env', 'inv']);
    const by = Object.fromEntries(v.donut!.slices.map(x => [x.id, x]));
    expect(v.donut!.income).toBe(3000);
    expect(by.var.amount).toBe(400);
    expect(by.fix.amount).toBe(900);
    expect(by.epa.amount).toBe(400);
    expect(by.inv.amount).toBe(140);
    expect(by.env.amount).toBe(200);
    expect(by.remaining.amount).toBe(v.kpis!.remaining);
    expect(by.fix.pct).toBe(30);
    expect(v.donut!.slices.reduce((a, x) => a + x.amount, 0)).toBe(3000);
  });

  it('un reste à placer négatif n’est pas dessiné mais reste dans la légende', () => {
    const d = started();
    d.months[M].lines.find(l => l.key === 'loyer')!.budget = 5000;
    const r = view(d).donut!.slices.find(x => x.id === 'remaining')!;
    expect(r.amount).toBeLessThan(0);
    expect(r.drawn).toBe(false);
    expect(r.pct).not.toBeNull();
  });
});

describe('dépenses variables (CA4)', () => {
  it('une rangée par ligne var avec part consommée plafonnée et restant signé', () => {
    const d = started();
    const v = view(d).variables!;
    expect(v.budget).toBe(400);
    expect(v.remaining).toBe(variableRemaining(d, M));
    expect(v.rows.map(r => [r.key, r.consumed, r.remaining])).toEqual([
      ['cou', 40, 180],
      ['loi', 100, -30],
    ]);
    expect(v.rows[1].remaining).toBe(lineRemaining(d.months[M].lines.find(l => l.key === 'loi')!));
  });

  it('une ligne hors budget n’y figure pas', () => {
    const d = started();
    d.accounts.push({ id: 'off', name: 'Hors', hue: 10, isDefault: false, openingBalance: 0, openingMonth: '2027-01', inBudget: false, archived: false });
    d.months[M].lines.find(l => l.key === 'loi')!.accountId = 'off';
    const v = view(d).variables!;
    expect(v.rows.map(r => r.key)).toEqual(['cou']);
    expect(v.budget).toBe(300);
  });
});

describe('enveloppes (CA5)', () => {
  it('spec 0056 : une enveloppe avec emoji est nommée « emoji + nom » dans les lignes du tableau de bord', () => {
    const d = started();
    d.envelopes[0].emoji = '🏖️';
    const rows = view(d).envelopes!.rows;
    expect(rows.find(r => r.id === 'vac')!.name).toBe('🏖️ Vacances');
    expect(rows.find(r => r.id === 'san')!.name).toBe('Santé');
  });

  it('solde cumulé, alloué du mois et part consommée', () => {
    const d = started();
    d.months['2027-02'].alloc = { vac: 600, san: 0 };
    const ledger = new Ledger(d, '2027-03');
    const e = view(d).envelopes!;
    expect(e.allocated).toBe(200);
    // The balance shown is the real one: the envelope's account + its cash, never the budgetary start + allocation.
    const real = (id: string) => envelopeAccountTotal(d, ledger, id, M)!.total;
    expect(e.total).toBe(real('vac') + real('san'));
    for (const r of e.rows) expect(r.balance).toBe(real(r.id));
    for (const r of e.rows) {
      const em = ledger.envMonth(r.id, M)!;
      // Provision: spent against the starting balance (previous balance + money really in on the account), cash included.
      expect(r.remaining).toBe(Math.round((r.start - em.spent) * 100) / 100);
      expect(r.consumed).toBe(r.start > 0 ? Math.min(100, (em.spent / r.start) * 100) : em.spent > 0 ? 100 : 0);
    }
  });

  it('aucune enveloppe : liste vide', () => {
    const d = started();
    d.envelopes = [];
    expect(view(d).envelopes).toMatchObject({ rows: [], total: 0 });
  });
});

describe('dépenses prévues sur l’année (CA6)', () => {
  it('12 mois, total, moyenne sur 12 et mois choisi repéré', () => {
    const d = started();
    d.planned.push(
      { id: 'a', year: 2027, month: 0, label: 'A', amount: 120, envelopeId: 'vac' },
      { id: 'b', year: 2027, month: 0, label: 'B', amount: 30, envelopeId: 'san' },
      { id: 'c', year: 2027, month: 2, label: 'C', amount: 210, envelopeId: 'vac' },
      { id: 'd', year: 2026, month: 5, label: 'Autre année', amount: 999, envelopeId: 'vac' },
    );
    const y = view(d).yearly!;
    expect(y.year).toBe(2027);
    expect(y.months).toHaveLength(12);
    expect(y.months[0].amount).toBe(150);
    expect(y.months[2]).toEqual({ month: 2, amount: 210, selected: true });
    expect(y.months.filter(m => m.selected)).toHaveLength(1);
    expect(y.total).toBe(360);
    expect(y.average).toBe(30);
  });
});

describe('à faire : alertes (CA7)', () => {
  it('une dépense prévue supérieure au disponible donne une alerte avec le prévu et le manque', () => {
    const d = started();
    d.planned.push({ id: 'p1', year: 2027, month: 2, label: 'Voyage', amount: 5000, envelopeId: 'vac' });
    const ledger = new Ledger(d, '2027-03');
    const expected = envelopeAlerts(d, ledger, 2027, 2);
    expect(expected).toHaveLength(1);
    expect(todo(d).alerts).toEqual([{ kind: 'envelope', id: 'vac', sourceName: 'Vacances', label: 'Voyage', planned: 5000, missing: expected[0].missing }]);
  });

  it('plusieurs dépenses prévues : le nom de l’enveloppe', () => {
    const d = started();
    d.planned.push({ id: 'p1', year: 2027, month: 2, label: 'A', amount: 4000, envelopeId: 'vac' }, { id: 'p2', year: 2027, month: 2, label: 'B', amount: 4000, envelopeId: 'vac' });
    expect(todo(d).alerts[0].label).toBe('Vacances');
  });

  it('sans alerte (ou dépense prévue couverte) : liste vide', () => {
    const d = started();
    expect(todo(d).alerts).toEqual([]);
    d.planned.push({ id: 'p1', year: 2027, month: 2, label: 'Voyage', amount: 50, envelopeId: 'vac' });
    expect(todo(d).alerts).toEqual([]);
  });
});

describe('à faire : virements (CA8, spec 0043 CA11)', () => {
  it('à effectuer = reste > 0, triés par jour (sans jour en dernier), total et faits / total', () => {
    const d = started();
    d.months[M].lines.find(l => l.key === 'lt')!.linkedAccountId = 'acc-lt';
    d.accountMovements = [{ id: 'lt-in', month: M, day: 2, label: 'Virement', amount: 300, fromAccountId: MAIN_ACCOUNT_ID, toAccountId: 'acc-lt', targets: [{ kind: 'line', key: 'lt' }] }]; // fully sent: nothing left
    const t = todo(d);
    expect(t.transfers.map(x => [x.id, x.day, x.amount])).toEqual([
      ['etf', 28, 140],
      ['mt', undefined, 100],
      ['vac', undefined, 200],
    ]);
    expect(t.transfers.map(x => x.kind)).toEqual(['line', 'line', 'envelope']);
    expect(t.transfersTotal).toBe(440);
    expect([t.transfersDone, t.transfersAll]).toEqual([1, 4]);
  });

  it('une allocation dont le transfert est fait n’est plus à faire mais compte dans les faits', () => {
    const d = started();
    d.accountMovements = [{ id: 'a', month: M, day: 1, label: 'Allocation', amount: 200, fromAccountId: MAIN_ACCOUNT_ID, toAccountId: 'acc-vac', targets: [{ kind: 'env', id: 'vac' }] }];
    const t = todo(d);
    expect(t.transfers.map(x => x.id)).toEqual(['lt', 'etf', 'mt']);
    expect([t.transfersDone, t.transfersAll]).toEqual([1, 4]);
  });

  it('seuls épargne, investissement et allocations : jamais les autres lignes', () => {
    const ids = todo(started()).transfers.map(x => x.id);
    expect(ids).not.toContain('sal');
    expect(ids).not.toContain('loyer');
    expect(ids).not.toContain('cou');
  });

  it('le montant à faire est le reste : le budget moins le réel déjà viré (l’épargne garde cette règle, spec 0043 RG5 amendée)', () => {
    const d = started();
    d.months[M].lines.find(l => l.key === 'lt')!.linkedAccountId = 'acc-lt';
    d.accountMovements = [{ id: 'lt-in', month: M, day: 2, label: 'Virement', amount: 250, fromAccountId: MAIN_ACCOUNT_ID, toAccountId: 'acc-lt', targets: [{ kind: 'line', key: 'lt' }] }];
    expect(todo(d).transfers.find(x => x.id === 'lt')!.amount).toBe(50);
  });

  it('mode informatif, montant ou allocation à 0 : absents des virements et du total', () => {
    const d = started();
    const lines = d.months[M].lines;
    lines.find(l => l.key === 'mt')!.execMode = 'informatif';
    lines.find(l => l.key === 'etf')!.execMode = 'informatif';
    lines.find(l => l.key === 'lt')!.budget = 0;
    d.months[M].alloc.vac = 0;
    const t = todo(d);
    expect(t.transfers).toEqual([]);
    expect(t.transfersTotal).toBe(0);
    expect(t.transfersAll).toBe(0);
  });
});

// Une ligne d'épargne ou de placement payée par le principal est dans le budget ; payée par un autre compte (transfert entre comptes, spec 0050) elle est hors totaux mais reste dans les virements à effectuer.

describe('retard', () => {
  it('jour prévu passé dans un mois non clôturé : en retard comme isLate', () => {
    const all = monthTransfers(started(), M, TODAY);
    expect(all.find(x => x.id === 'lt')!.late).toBe(true);
    expect(all.find(x => x.id === 'etf')!.late).toBe(false);
    expect(all.find(x => x.id === 'mt')!.late).toBe(false);
  });

  it('un mois clôturé : aucun retard', () => {
    const d = started();
    d.months['2027-02'].closed = true;
    expect(monthTransfers(d, '2027-02', TODAY).some(t => t.late)).toBe(false);
  });
});

describe('à faire : relevés de compte à saisir (spec 0041, RG22, CA19)', () => {
  it('cite les comptes concernés sans relevé en règle, pas ceux sans mouvement ni solde', () => {
    const d = started();
    expect(todo(d).balancesToEnter).toEqual([]);
    d.accounts.find(a => a.id === MAIN_ACCOUNT_ID)!.openingBalance = 500;
    expect(todo(d).balancesToEnter).toEqual(['Compte principal']);
    d.months[M].accountBalances = { [MAIN_ACCOUNT_ID]: { amount: 500, on: '2027-03-15' } };
    expect(todo(d).balancesToEnter).toEqual([]);
    d.months[M].accountBalances[MAIN_ACCOUNT_ID].amount = 499.99;
    expect(todo(d).balancesToEnter).toEqual(['Compte principal']);
  });

  it('rien à saisir sur un mois clôturé', () => {
    const d = started();
    d.accounts.find(a => a.id === MAIN_ACCOUNT_ID)!.openingBalance = 500;
    d.months[M].closed = true;
    expect(todo(d).balancesToEnter).toEqual([]);
  });
});

describe('Patrimoine et fonds de secours (CA11, CA12)', () => {
  it('patrimoine = épargnes + investissements, barre proportionnelle', () => {
    const d = started();
    const ledger = new Ledger(d, '2027-03');
    const w = view(d).wealth!;
    const bal = (k: string) => ledger.accMonth(k, M)?.balance ?? 0;
    expect(w.savings).toBe(Math.round((bal('lt') + bal('mt')) * 100) / 100);
    expect(w.invest).toBe(bal('etf'));
    expect(w.total).toBe(Math.round((w.savings + w.invest) * 100) / 100);
    expect(w.savingsShare).toBeCloseTo(w.savings / w.total, 10);
  });

  it('le fonds de secours est l’objectif marqué et reprend goalView (valeur, cible, reste)', () => {
    const d = started();
    const g = goalView(d, new Ledger(d, '2027-03'), d.goals![0], '2027-03');
    const v = emergencyOf(view(d));
    expect([v.current, v.target, v.left, v.pct, v.status]).toEqual([g.current, g.target, g.left, g.pct, g.status]);
  });

  it('CA14 : la carte montre les 3 premiers objectifs de l’année en cours, par ordre de création', () => {
    const v = view(started());
    expect(v.goalsYear).toBe(2027);
    expect(v.goals.map(g => g.id)).toEqual(['g-secours', 'g-invest', 'g-taux']);
  });

  it('aucun compte coché : « À définir », sans barre', () => {
    const d = started();
    d.goals![0].accounts = [];
    const v = view(d);
    expect(emergencyOf(v).status).toBe('À définir');
    expect(emergencyOf(v).defined).toBe(false);
  });

  it('sans objectif : pas de fonds de secours, pas de cible d’épargne, liste vide', () => {
    const d = started();
    d.goals = [];
    const v = view(d);
    expect([v.emergency.kind, v.goals, v.kpis!.savingsRateTarget]).toEqual(['missing', [], null]);
  });

  it('la cible d’épargne du bandeau est celle du premier objectif de type B', () => {
    expect(view(started()).kpis!.savingsRateTarget).toBe(20);
  });

  it('les objectifs ne changent pas avec le mois choisi', () => {
    const d = started();
    const ledger = new Ledger(d, '2027-03');
    const a = dashboardView(d, ledger, '2027-01', TODAY);
    const b = dashboardView(d, ledger, M, TODAY);
    expect([a.emergency, a.goals, a.wealth]).toEqual([b.emergency, b.goals, b.wealth]);
  });
});

describe('mois non initialisé (RG2)', () => {
  it('pas de chiffres du mois, mais patrimoine, fonds de secours, objectifs et notes', () => {
    const d = started();
    d.months['2027-04'] = { initialized: false, lines: [], alloc: {}, transfersDone: {}, notes: [{ id: 'n', text: 'Note', done: true }] };
    const v = dashboardView(d, new Ledger(d, '2027-03'), '2027-04', TODAY);
    expect(v.initialized).toBe(false);
    expect([v.kpis, v.donut, v.variables, v.envelopes, v.yearly, v.todo]).toEqual([null, null, null, null, null, null]);
    expect(v.wealth).not.toBeNull();
    expect(v.emergency.kind).toBe('goal');
    expect(v.notes).toEqual({ items: [{ id: 'n', text: 'Note', done: true }], done: 1 });
  });

  it('avant le premier mois : ni patrimoine ni objectifs', () => {
    const d = emptyData();
    const v = dashboardView(d, new Ledger(d, '2027-03'), M, TODAY);
    expect([v.wealth, v.emergency.kind]).toEqual([null, 'missing']);
  });
});

describe('maquette : décembre 2026 des données d’exemple', () => {
  it('reprend les chiffres de la maquette qui sont des calculs du Budget', () => {
    const d = seedData();
    const v = dashboardView(d, new Ledger(d, '2026-12'), '2026-12', '2026-12-20');
    expect(v.kpis).toMatchObject({ remaining: 2950, income: 8000, grossSavings: 2060 });
    expect(v.donut!.slices.find(x => x.id === 'remaining')!.amount).toBe(2950);
    expect(v.donut!.slices.reduce((a, x) => a + x.amount, 0)).toBe(8000);
    expect(v.wealth!.invest).toBe(15219);
  });
});

describe('Évolution du patrimoine (spec 0030)', () => {
  const evo = (d: BudgetData) => view(d).wealthEvolution!;

  it('CA3, CA4 : variation signée et pourcentage, calculés sur deux fins de mois', () => {
    const d = started();
    d.statements['2027-02'] = { lt: 4000, mt: 1000, etf: 25000 };
    d.statements[M] = { lt: 4500, mt: 1000, etf: 25740 }; // 30 000 -> 31 240
    const e = evo(d);
    expect(e.previous).toBe('2027-02');
    expect(e.total).toBe(31240);
    expect(e.change!.total).toBe(1240);
    expect(e.pct).toBeCloseTo(4.133, 2);
    d.statements[M] = { lt: 4000, mt: 1000, etf: 24000 };
    expect(evo(d).change!.total).toBe(-1000);
    expect(evo(d).pct!).toBeLessThan(0);
  });

  it('CA5 : détail épargnes / investissements, la somme des variations égale la variation totale', () => {
    const d = started();
    d.statements['2027-02'] = { lt: 4000, mt: 1000, etf: 25000 };
    d.statements[M] = { lt: 4900, mt: 1000, etf: 25340 };
    const e = evo(d);
    expect(e.change).toEqual({ total: 1240, savings: 900, invest: 340 });
    expect(e.change!.savings + e.change!.invest).toBe(e.change!.total);
    expect([e.savings, e.invest]).toEqual([5900, 25340]);
  });

  it('CA6 : le total de fin de mois est celui du bloc « Patrimoine »', () => {
    const d = started();
    expect(evo(d).total).toBe(view(d).wealth!.total);
    expect(evo(d).month).toBe(M);
  });

  it('CA7 : premier mois du budget, pas de variation ni de pourcentage, sans erreur', () => {
    const d = started();
    d.firstMonth = M;
    const e = view(d).wealthEvolution!;
    expect([e.previous, e.change, e.pct]).toEqual([null, null, null]);
    expect(e.series.map(p => p.month)).toEqual([M]);
  });

  it('CA8 : patrimoine nul aux deux mois, variation 0 et pourcentage « — »', () => {
    const d = emptyData();
    d.firstMonth = '2027-02';
    d.accounts = defaultBankAccounts('2027-02');
    for (const m of ['2027-02', M]) d.months[m] = { initialized: true, lines: [], alloc: {}, transfersDone: {} };
    const e = view(d).wealthEvolution!;
    expect(e.change).toEqual({ total: 0, savings: 0, invest: 0 });
    expect(e.pct).toBeNull();
  });

  it('CA9 : la courbe donne les 6 derniers mois (ou moins), le mois de référence en dernier', () => {
    const d = started();
    expect(evo(d).series.map(p => p.month)).toEqual(['2027-01', '2027-02', M]);
    expect(evo(d).series.at(-1)!.total).toBe(evo(d).total);
    d.firstMonth = '2026-06';
    expect(evo(d).series.map(p => p.month)).toEqual(['2026-10', '2026-11', '2026-12', '2027-01', '2027-02', M]);
  });

  it('RG7 : suit le mois du sélecteur', () => {
    const d = started();
    const v = dashboardView(d, new Ledger(d, '2027-03'), '2027-02', TODAY);
    expect(v.wealthEvolution!.month).toBe('2027-02');
    expect(v.wealthEvolution!.previous).toBe('2027-01');
  });

  it('depuis le début du budget la première année, depuis janvier ensuite', () => {
    const d = started();
    const at = (m: string) => dashboardView(d, new Ledger(d, '2027-03'), m, TODAY).wealthEvolution!.sinceStart;
    expect(at('2027-01')).toBeNull();
    expect(at('2027-02')!.from).toBe('budget');
    d.firstMonth = '2026-06';
    expect(at('2027-02')!.from).toBe('january');
    expect(at('2026-09')!.from).toBe('budget');
  });

  it('avant le premier mois : aucune évolution', () => {
    const d = emptyData();
    expect(dashboardView(d, new Ledger(d, '2027-03'), M, TODAY).wealthEvolution).toBeNull();
  });
});

describe('reste à virer d’une ligne d’épargne : seules les virements le réduisent (2026-11-21)', () => {
  it('une dépense affectée au compte de la ligne ne remplace pas le virement attendu', () => {
    const d = started();
    const lt = d.months[M].lines.find(l => l.key === 'lt')!;
    lt.linkedAccountId = 'acc-lt';
    d.transactions.push({ id: 'dep', month: M, day: 3, label: 'Artisan', amount: 1100, type: 'var', target: 'x', assignedAccountId: 'acc-lt' } as never);
    expect(todo(d).transfers.find(x => x.id === 'lt')!.amount).toBe(300);
  });
});

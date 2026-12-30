import { describe, expect, it } from 'vitest';
import { defaultBankAccounts, newEnvelopeAccount } from './bank';
import { estimatedBalance, estimatedBalanceTotal } from './budget';
import { emptyData } from './empty';
import { envelopeAccountTotal } from './envelopeCash';
import { Ledger } from './ledger';
import type { BankAccount, BlockKey, BudgetData, Line } from './types';
import { yearCellEntries, yearLineDetails, yearView, type YearBlockId, type YearMode } from './yearView';

const ln = (key: string, block: BlockKey, budget: number, extra: Partial<Line> = {}): Line => ({ key, block, section: 'Général', name: key, budget, actual: null, ...extra });

const account = (id: string, kind: BankAccount['kind'] = 'epargne'): BankAccount => ({ id, name: id, hue: 10, isDefault: false, openingBalance: 0, openingMonth: '2027-01', inBudget: true, archived: false, kind, openingConfirmed: true });

/**
 * Budget started in 2027-01 with 180 on the main account; January to March (March = current month) initialized; April initialized but in the
 * future; May not created. The amounts are those of CA2.
 */
function started(): BudgetData {
  const d = emptyData();
  d.firstMonth = '2027-01';
  d.accounts = defaultBankAccounts('2027-01');
  d.accounts.find(a => a.isDefault)!.openingBalance = 180;
  d.envelopes = [{ id: 'vac', name: 'Vacances', hue: 40, openingCash: 0, accountId: 'acc-vac' }];
  d.accounts.push(newEnvelopeAccount('acc-vac', 'vac', 'Vacances', 40, 0, '2027-01'));
  const lines = [
    ln('sal', 'rev', 2570, { actual: 2570 }),
    ln('loyer', 'fix', 673, { actual: 673 }),
    ln('cou', 'var', 290, { name: 'Courses', section: 'Quotidien', actual: 100 }),
    ln('pret', 'cre', 202, { actual: 202 }),
    ln('etf', 'inv', 150, { name: 'ETF' }),
    ln('lt', 'epa', 320, { name: 'Épargne LT' }),
  ];
  for (const m of ['2027-01', '2027-02', '2027-03', '2027-04']) d.months[m] = { initialized: true, lines: lines.map(l => ({ ...l })), alloc: { vac: 114 }, transfersDone: {} };
  return d;
}

const TODAY = '2027-03';
const run = (d: BudgetData, mode: YearMode, year = 2027, today = TODAY) => yearView(d, new Ledger(d, today), year, mode, today);
const block = (v: ReturnType<typeof run>, id: YearBlockId) => v.blocks.find(b => b.id === id)!;
const line = (v: ReturnType<typeof run>, id: YearBlockId, name: string) => block(v, id).sections.flatMap(s => s.lines).find(l => l.name === name)!;

/** 2027-12 initialized too, then January 2028. */
function twoYears(): BudgetData {
  const d = started();
  d.months['2027-12'] = { ...structuredClone(d.months['2027-01']) };
  d.months['2028-01'] = { ...structuredClone(d.months['2027-01']) };
  return d;
}

describe('cascade (RG5, RG11, RG13)', () => {
  it('les blocs sont dans l’ordre du tableau', () => {
    expect(run(started(), 'budget').blocks.map(b => b.id)).toEqual(['rev', 'fix', 'var', 'cre', 'inv', 'epa', 'env']);
  });

  it('CA2 : Restant successifs et solde de fin', () => {
    const v = run(started(), 'budget');
    const r = v.remaining;
    expect([r.fix[0], r.var[0], r.expenses[0], r.inv[0], r.epa[0], r.savings[0]]).toEqual([1897, 1607, 1405, 1255, 935, 821]);
    expect(v.opening[0]).toBe(180);
    expect(v.closing[0]).toBe(1001);
    expect(v.expenses[0]).toBe(673 + 290 + 202);
    expect(v.savings[0]).toBe(150 + 320 + 114);
  });

  it('un Restant négatif reste négatif et la chaîne continue', () => {
    const d = started();
    d.months['2027-01'].lines.find(l => l.key === 'sal')!.budget = 0;
    const v = run(d, 'budget');
    expect(v.remaining.savings[0]).toBe(-1749);
    expect(v.closing[0]).toBe(-1569);
    expect(v.opening[1]).toBe(-1569);
  });

  it('seules les lignes comptées dans le budget entrent (RG10)', () => {
    const d = started();
    d.accounts.push({ ...account('ext', 'courant'), inBudget: false });
    d.months['2027-01'].lines.push(ln('x', 'var', 77, { name: 'Hors', accountId: 'ext' }));
    const v = run(d, 'budget');
    expect(line(v, 'var', 'Hors')).toBeUndefined();
    expect(v.remaining.var[0]).toBe(1607);
  });
});

describe('soldes chaînés (RG14 à RG19)', () => {
  it('CA3 : le solde de début d’un mois est le solde de fin du précédent, de décembre à janvier aussi', () => {
    const d = twoYears();
    const v = run(d, 'budget');
    expect(v.opening[1]).toBe(v.closing[0]);
    expect(run(d, 'budget', 2028).opening[0]).toBe(v.closing[11]);
    expect(run(d, 'budget', 2028).opening[0]).toBe(180 + 5 * 821);
  });

  it('CA4 : le premier mois du budget part du solde d’ouverture du compte principal', () => {
    const d = started();
    d.firstMonth = '2027-02';
    const v = run(d, 'budget');
    expect(v.opening[0]).toBeNull();
    expect(v.opening[1]).toBe(180);
    expect(v.months[0]).toMatchObject({ filled: false, caption: 'avant le début' });
  });

  it('CA7 : budgété, mois futurs chaînés ; un mois non initialisé est vide et le suivant reprend le dernier solde', () => {
    const d = started();
    delete d.months['2027-02'];
    const v = run(d, 'budget');
    expect(v.months[1]).toMatchObject({ filled: false, caption: 'non init.' });
    for (const values of [v.opening, v.closing, v.remaining.savings, v.expenses, block(v, 'rev').values, block(v, 'env').values]) {
      expect(values[1]).toBeNull();
      expect(values[4]).toBeNull();
    }
    expect(v.opening[2]).toBe(v.closing[0]);
    // April is in the future: budgeted amounts are chained anyway.
    expect(v.closing[3]).toBe(180 + 3 * 821);
  });

  it('CA8 : réel, un mois futur ou antérieur au budget est vide, soldes compris', () => {
    const d = started();
    d.firstMonth = '2027-02';
    const v = run(d, 'real');
    for (const i of [0, 3, 4]) {
      expect(v.months[i].filled).toBe(false);
      expect(v.opening[i]).toBeNull();
      expect(v.closing[i]).toBeNull();
      for (const b of v.blocks) expect(b.values[i]).toBeNull();
    }
    expect(v.months[2]).toMatchObject({ filled: true, caption: 'en cours' });
  });

  it('réel : un mois passé non initialisé est vide et ne change pas le solde reporté (RG17)', () => {
    const d = started();
    delete d.months['2027-02'];
    const v = run(d, 'real');
    expect(block(v, 'rev').values[1]).toBeNull();
    expect(v.opening[2]).toBe(v.closing[0]);
  });

  it('les soldes ajustés à la clôture d’une année sont ignorés (RG19)', () => {
    const d = twoYears();
    const main = d.accounts.find(a => a.isDefault)!.id;
    d.closes[2027] = { closed: true, overrides: { [`bank:${main}`]: 99999 } };
    expect(run(d, 'budget', 2028).opening[0]).toBe(run(d, 'budget').closing[11]);
  });

  it('année sans donnée ou budget non démarré : tout est vide, sans erreur', () => {
    const v = run(started(), 'real', 2030);
    expect(v.hasData).toBe(false);
    expect(v.closing.every(x => x === null)).toBe(true);
    expect(run(emptyData(), 'budget').hasData).toBe(false);
  });
});

describe('montants (RG8, RG9)', () => {
  it('budgété : budget des lignes et allocations', () => {
    const v = run(started(), 'budget');
    expect(line(v, 'var', 'Courses').values.slice(0, 5)).toEqual([290, 290, 290, 290, null]);
    expect(line(v, 'env', 'Vacances').values[0]).toBe(114);
  });

  it('CA5 : réel, une enveloppe compte son allocation et non ses dépenses', () => {
    const d = started();
    for (const m of Object.values(d.months)) m.alloc.vac = 50;
    d.transactions.push({ id: 'e', month: '2027-01', day: 3, label: 'Hôtel', amount: 20, type: 'env', target: 'vac' });
    const v = run(d, 'real');
    expect(line(v, 'env', 'Vacances').values[0]).toBe(50);
    expect(block(v, 'env').values[0]).toBe(50);
    expect(v.savings[0]).toBe(50);
  });

  it('CA6 : réel, l’épargne compte les versements, sans déduire les retraits', () => {
    const d = started();
    d.accounts.push(account('liv'));
    for (const m of Object.values(d.months)) m.lines.find(l => l.key === 'lt')!.linkedAccountId = 'liv';
    const main = d.accounts.find(a => a.isDefault)!.id;
    d.accountMovements = [
      { id: 'in', month: '2027-01', day: 2, label: 'Versement', amount: 200, fromAccountId: main, toAccountId: 'liv', targets: [{ kind: 'line', key: 'lt' }] },
      { id: 'out', month: '2027-01', day: 20, label: 'Retrait', amount: 80, fromAccountId: 'liv', toAccountId: main },
    ];
    const v = run(d, 'real');
    expect(line(v, 'epa', 'Épargne LT').values[0]).toBe(200);
    expect(block(v, 'epa').values[0]).toBe(200);
    expect(v.remaining.epa[0]).toBe(2570 - 673 - 100 - 202 - 200);
  });

  it('réel : revenus et dépenses au réel, une ligne sans écriture vaut zéro', () => {
    const v = run(started(), 'real');
    expect(line(v, 'var', 'Courses').values[0]).toBe(100);
    expect(line(v, 'inv', 'ETF').values[0]).toBe(0);
  });

  it('CA15 : ni les dépenses prévues ni un déblocage déjà compté en revenu ne sont ajoutés', () => {
    const d = started();
    const before = run(d, 'real');
    d.planned.push({ id: 'p', year: 2027, month: 0, label: 'Voyage', amount: 500, envelopeId: 'vac' });
    d.transactions.push({ id: 't', month: '2027-01', day: 3, label: 'REALISATION DE PRET', amount: 2570, type: 'rev', target: 'sal' });
    const v = run(d, 'real');
    expect(v.expenses).toEqual(before.expenses);
    expect(v.closing).toEqual(before.closing);
    expect(block(v, 'rev').values[0]).toBe(2570);
  });

  it('une ligne absente d’un mois y est nulle (spec 0044, RG9) et les sections gardent leur titre', () => {
    const d = started();
    d.months['2027-02'].lines.push(ln('ext', 'var', 50, { name: 'Sorties', section: 'Quotidien' }));
    const v = run(d, 'budget');
    expect(block(v, 'var').sections.map(s => s.title)).toEqual(['Quotidien']);
    expect(line(v, 'var', 'Sorties').values.slice(0, 4)).toEqual([null, 50, null, null]);
  });
});

describe('reversements d’un compte d’épargne (RG9)', () => {
  const linkedTo = (d: BudgetData, key: string, accountId: string) => {
    for (const m of Object.values(d.months)) m.lines.find(l => l.key === key)!.linkedAccountId = accountId;
  };
  const transfer = (id: string, fromAccountId: string, toAccountId: string, amount: number, key: string) => ({ id, month: '2027-01', day: 5, label: id, amount, fromAccountId, toAccountId, targets: [{ kind: 'line' as const, key }] });

  it('un reversement vers un transfert entre comptes, absent du tableau, n’est pas déduit', () => {
    const d = started();
    d.accounts.push(account('A'), account('B'));
    linkedTo(d, 'lt', 'A');
    // A « transfert entre comptes »: a savings line paid by another account than the main one.
    d.months['2027-01'].lines.push(ln('tr', 'epa', 0, { accountId: 'A', linkedAccountId: 'B' }));
    const main = d.accounts.find(a => a.isDefault)!.id;
    d.accountMovements = [transfer('in', main, 'A', 500, 'lt'), transfer('out', 'A', 'B', 200, 'tr')];
    const v = run(d, 'real');
    expect(block(v, 'epa').values[0]).toBe(500);
    expect(line(v, 'epa', 'Épargne LT').values[0]).toBe(500);
  });

  /** Two lines of 300 and 200 on account A, and a third line on account B. */
  const shared = (reversed: number) => {
    const d = started();
    d.accounts.push(account('A'), account('B'));
    for (const m of Object.values(d.months)) m.lines.push(ln('lt2', 'epa', 0), ln('other', 'epa', 0));
    linkedTo(d, 'lt', 'A');
    linkedTo(d, 'lt2', 'A');
    linkedTo(d, 'other', 'B');
    const main = d.accounts.find(a => a.isDefault)!.id;
    d.accountMovements = [transfer('a', main, 'A', 300, 'lt'), transfer('b', main, 'A', 200, 'lt2'), transfer('out', 'A', 'B', reversed, 'other')];
    return run(d, 'real');
  };
  const amounts = (v: ReturnType<typeof run>) => ['Épargne LT', 'lt2', 'other'].map(n => line(v, 'epa', n).values[0]);

  it('un compte partagé par deux lignes : le reversement est déduit une seule fois', () => {
    const v = shared(100);
    expect(amounts(v)).toEqual([200, 200, 100]);
    expect(block(v, 'epa').values[0]).toBe(500);
  });

  it('un reversement plus grand que la première ligne continue sur la suivante', () => {
    expect(amounts(shared(400))).toEqual([0, 100, 400]);
    // More than what was received this month: the total still only moves by the reversal.
    expect(amounts(shared(600))).toEqual([-100, 0, 600]);
    expect(block(shared(600), 'epa').values[0]).toBe(500);
  });
});

describe('enveloppes supprimées', () => {
  it('leurs allocations passées ont une ligne et comptent dans les totaux, Restant et soldes', () => {
    const d = started();
    d.months['2027-01'].alloc.gone = 30;
    d.months['2027-02'].alloc.gone = 10;
    d.months['2027-02'].alloc.gone2 = 5;
    const v = run(d, 'real');
    const l = line(v, 'env', 'Enveloppes supprimées');
    expect(l.values.slice(0, 4)).toEqual([30, 15, 0, null]);
    expect(l.deleted).toBe(true);
    expect(l.balance).toBeNull();
    expect(block(v, 'env').values[0]).toBe(144);
    expect(v.savings[0]).toBe(144);
    expect(v.remaining.savings[0]).toBe(2570 - 673 - 100 - 202 - 144);
    expect(v.closing[0]).toBe(180 + v.remaining.savings[0]!);
  });

  it('pas de ligne sans allocation orpheline', () => {
    expect(line(run(started(), 'budget'), 'env', 'Enveloppes supprimées')).toBeUndefined();
  });
});

describe('dépenses des enveloppes (RG66 à RG68)', () => {
  const spend = (d: BudgetData, id: string, target: string, amount: number) => d.transactions.push({ id, month: '2027-01', day: 3, label: id, amount, type: 'env', target });

  it('CA34 : les dépenses sont à côté des allocations, sans rien changer aux calculs', () => {
    const d = started();
    for (const m of Object.values(d.months)) m.alloc.vac = 50;
    const before = run(d, 'real');
    spend(d, 'e', 'vac', 20);
    d.transactions.push({ id: 'back', month: '2027-01', day: 4, label: 'Remboursement', amount: 5, type: 'envin', target: 'vac' });
    const v = run(d, 'real');
    expect(line(v, 'env', 'Vacances').spent!.slice(0, 4)).toEqual([20, 0, 0, null]);
    expect(block(v, 'env').spent![0]).toBe(20);
    // Same amount as the recap of the cell.
    expect(line(v, 'env', 'Vacances').spent![0]).toBe(yearCellEntries(d, '2027-01', 'env', '', 'Vacances')!.total);
    expect([v.savings, v.remaining, v.opening, v.closing, block(v, 'env').values]).toEqual([before.savings, before.remaining, before.opening, before.closing, block(before, 'env').values]);
  });

  it('CA36 : les enveloppes supprimées, même sans allocation', () => {
    const d = started();
    spend(d, 'x', 'gone', 12);
    const v = run(d, 'real');
    expect(line(v, 'env', 'Enveloppes supprimées').spent![0]).toBe(12);
    expect(line(v, 'env', 'Enveloppes supprimées').values[0]).toBe(0);
    expect(block(v, 'env').spent![0]).toBe(12);
  });
});

describe('une ligne renommée n’a qu’une rangée (RG70)', () => {
  /** « LDDS » in January, « LDDS Travaux » in February and March, « LDDS » again in April: the same key and account all along. */
  const renamed = () => {
    const d = started();
    d.accounts.push({ ...account('ldds'), openingBalance: 1000 });
    for (const [m, name] of [['2027-01', 'LDDS'], ['2027-02', 'LDDS Travaux'], ['2027-03', 'LDDS Travaux'], ['2027-04', 'LDDS']] as const)
      Object.assign(d.months[m].lines.find(l => l.key === 'lt')!, { name, linkedAccountId: 'ldds' });
    return d;
  };
  const names = (v: ReturnType<typeof run>, id: YearBlockId) => block(v, id).sections.flatMap(s => s.lines.map(l => l.name));

  it.each(['budget', 'real'] as const)('une seule rangée sous le nom le plus récent de l’année, avec tous ses mois (%s)', mode => {
    const d = renamed();
    const v = run(d, mode);
    // The latest name of the year, even read in real mode where April is in the future.
    expect(names(v, 'epa')).toEqual(['LDDS']);
    if (mode === 'budget') expect(line(v, 'epa', 'LDDS').values.slice(0, 5)).toEqual([320, 320, 320, 320, null]);
    const last = mode === 'budget' ? '2027-04' : TODAY;
    expect(line(v, 'epa', 'LDDS').balance).toBe(estimatedBalance(d, new Ledger(d, TODAY), last, d.months[last].lines.find(l => l.key === 'lt')!)!.value);
  });

  it('la section la plus récente aussi', () => {
    const d = started();
    Object.assign(d.months['2027-04'].lines.find(l => l.key === 'cou')!, { section: 'Maison', name: 'Alimentation' });
    const v = run(d, 'budget');
    expect(block(v, 'var').sections.map(s => [s.title, s.lines.map(l => l.name)])).toEqual([['Maison', ['Alimentation']]]);
    expect(line(v, 'var', 'Alimentation').values.slice(0, 4)).toEqual([290, 290, 290, 290]);
  });

  it('survol, clic et « Détails » retrouvent les opérations d’un mois sous l’ancien nom', () => {
    const d = started();
    d.months['2027-02'].lines.find(l => l.key === 'cou')!.name = 'Courses et maison';
    d.transactions.push({ id: 't', month: '2027-02', day: 3, label: 'Marché', amount: 25, type: 'var', target: 'cou' });
    expect(names(run(d, 'real'), 'var')).toEqual(['Courses']);
    expect(yearCellEntries(d, '2027-02', 'var', 'Quotidien', 'Courses')).toMatchObject({ target: 'cou', total: 25 });
    expect(yearLineDetails(d, 2027, 'var', 'Quotidien', 'Courses')).toContain('Marché');
  });

  it('même nom et clés différentes : toujours regroupées', () => {
    const d = started();
    d.months['2027-02'].lines = d.months['2027-02'].lines.map(l => (l.key === 'cou' ? { ...l, key: 'cou2' } : l));
    d.transactions.push({ id: 't', month: '2027-02', day: 3, label: 'Marché', amount: 25, type: 'var', target: 'cou2' });
    const v = run(d, 'budget');
    expect(names(v, 'var')).toEqual(['Courses']);
    expect(line(v, 'var', 'Courses').values.slice(0, 3)).toEqual([290, 290, 290]);
    expect(yearCellEntries(d, '2027-02', 'var', 'Quotidien', 'Courses')!.target).toBe('cou2');
  });

  it('une nouvelle ligne qui reprend l’ancien nom d’une ligne renommée reste distincte', () => {
    const d = started();
    for (const m of ['2027-03', '2027-04']) {
      d.months[m].lines.find(l => l.key === 'cou')!.name = 'Alimentation';
      d.months[m].lines.push(ln('new', 'var', 40, { name: 'Courses', section: 'Quotidien' }));
    }
    const v = run(d, 'budget');
    expect(names(v, 'var')).toEqual(['Alimentation', 'Courses']);
    expect(line(v, 'var', 'Alimentation').values.slice(0, 4)).toEqual([290, 290, 290, 290]);
    expect(line(v, 'var', 'Courses').values.slice(0, 4)).toEqual([null, null, 40, 40]);
  });
});

describe('titre du mois en cours', () => {
  it('non initialisé : « non init. » plutôt que « en cours »', () => {
    const d = started();
    expect(run(d, 'real').months[2].caption).toBe('en cours');
    delete d.months[TODAY];
    expect(run(d, 'real').months[2].caption).toBe('non init.');
  });
});

describe('solde compte (RG25, CA12)', () => {
  const linked = () => {
    const d = started();
    d.accounts.push({ ...account('liv'), openingBalance: 1000 }, account('pea', 'invest'));
    for (const m of Object.values(d.months)) {
      m.lines.find(l => l.key === 'lt')!.linkedAccountId = 'liv';
      m.lines.find(l => l.key === 'etf')!.linkedAccountId = 'pea';
    }
    return d;
  };

  it.each(['budget', 'real'] as const)('mêmes valeurs qu’avant la refonte (%s) : lignes, blocs, enveloppes et total', mode => {
    const d = linked();
    const ledger = new Ledger(d, TODAY);
    // Last month read before this spec: the last initialized one (budgeted), the current one (real).
    const last = mode === 'budget' ? '2027-04' : TODAY;
    const lt = d.months[last].lines.find(l => l.key === 'lt')!;
    const v = run(d, mode);
    expect(line(v, 'epa', 'Épargne LT').balance).toBe(estimatedBalance(d, ledger, last, lt)!.value);
    expect(block(v, 'epa').balance).toBe(estimatedBalanceTotal(d, ledger, last, 'epa'));
    expect(block(v, 'inv').balance).toBe(estimatedBalanceTotal(d, ledger, last, 'inv'));
    const env = envelopeAccountTotal(d, ledger, 'vac', last)!.total;
    expect(line(v, 'env', 'Vacances').balance).toBe(env);
    expect(block(v, 'env').balance).toBe(env);
    expect(v.balanceTotal).toBe(Math.round((block(v, 'epa').balance! + block(v, 'inv').balance! + env) * 100) / 100);
    expect(block(v, 'rev').balance).toBeNull();
  });

  it('réel : le mois en cours non initialisé n’a pas de solde de compte, comme avant', () => {
    const d = linked();
    delete d.months[TODAY];
    expect(block(run(d, 'real'), 'epa').balance).toBeNull();
  });
});

describe('opérations d’une cellule (RG26, RG28)', () => {
  it('une enveloppe renvoie ses dépenses, l’épargne rien', () => {
    const d = started();
    d.transactions.push({ id: 'e', month: '2027-01', day: 3, label: 'Hôtel', amount: 20, type: 'env', target: 'vac' });
    expect(yearCellEntries(d, '2027-01', 'env', '', 'Vacances')).toMatchObject({ type: 'env', target: 'vac', count: 1, total: 20 });
    expect(yearCellEntries(d, '2027-01', 'epa', 'Général', 'Épargne LT')).toBeNull();
  });
});

describe('vue annuelle : Détails d’une ligne (clic droit)', () => {
  const tx = (id: string, month: string, day: number, target: string, annotation?: string) =>
    ({ id, month, day, label: `Op ${id}`, amount: 45, type: 'fix', target, annotation }) as BudgetData['transactions'][number];

  it('CA10b : liste date, libellé et montant des écritures de la ligne sur l’année, par date, sans aucun texte libre', () => {
    const d = started();
    d.transactions = [tx('b', '2027-02', 10, 'loyer', 'Régul. charges'), tx('a', '2027-01', 5, 'loyer', 'Janvier'), tx('c', '2027-01', 6, 'loyer'), tx('x', '2027-01', 7, 'cre', 'Autre ligne')];
    const text = yearLineDetails(d, 2027, 'fix', 'Général', 'loyer');
    expect(text.indexOf('Op a')).toBeLessThan(text.indexOf('Op b'));
    expect(text).toContain('05/01 · Op a · 45,00 €');
    expect(text).toContain('Op c');
    expect(text).not.toContain('Autre ligne');
    expect(text).not.toContain('Janvier');
    expect(text).not.toContain('Régul. charges');
  });

  it('texte vide quand la ligne n’a aucune écriture', () => {
    expect(yearLineDetails(started(), 2027, 'fix', 'Général', 'loyer')).toBe('');
  });
});

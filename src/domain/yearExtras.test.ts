import { describe, expect, it } from 'vitest';
import { closingView } from './closing';
import { dashboardView } from './dashboard';
import { Ledger } from './ledger';
import { seedData } from './seed';
import type { BudgetData, YearExtra } from './types';
import { parseExtraAmount, yearExtrasView } from './yearExtras';

const extra = (id: string, year: number, amount: number, payMode: YearExtra['payMode'] = 'especes'): YearExtra => ({ id, year, label: id, amount, payMode });

const withExtras = (...extras: YearExtra[]): BudgetData => ({ ...seedData(), yearExtras: extras });

describe('yearExtrasView (spec 0065)', () => {
  it('CA3 : totaux Virtuel, Espèces et total de l’année, dans l’ordre de saisie', () => {
    const view = yearExtrasView(withExtras(extra('a', 2026, 200, 'virtuel'), extra('b', 2026, 1378)), 2026, 0);
    expect([view.virtual, view.cash, view.total]).toEqual([200, 1378, 1578]);
    expect(view.rows.map(r => r.id)).toEqual(['a', 'b']);
  });

  it('les totaux sont exacts au centime', () => {
    expect(yearExtrasView(withExtras(extra('a', 2026, 0.1), extra('b', 2026, 0.2)), 2026, 0).total).toBe(0.3);
  });

  it('CA5 : « Reporté » est la somme des années antérieures, sans ligne recopiée', () => {
    const d = withExtras(extra('a', 2026, 100), extra('b', 2027, 50, 'virtuel'));
    expect(yearExtrasView(d, 2028, 0)).toMatchObject({ rows: [], total: 0, carried: 150, visible: true });
    expect(yearExtrasView(d, 2027, 0).carried).toBe(100);
    expect(yearExtrasView(d, 2026, 0).carried).toBe(0);
  });

  it('CA9 : « Total avec les ajouts » = base + ajouts de l’année + reporté', () => {
    const d = withExtras(extra('a', 2026, 1578), extra('b', 2027, 800));
    expect(yearExtrasView(d, 2027, 12000).grandTotal).toBe(14378);
  });

  it('CA9 : sans ajout ni reporté, les lignes du panneau sont masquées', () => {
    expect(yearExtrasView(seedData(), 2026, 12000).visible).toBe(false);
    // Un ajout d'une année suivante ne compte pas.
    expect(yearExtrasView(withExtras(extra('a', 2027, 10)), 2026, 0).visible).toBe(false);
  });

  it('CA4 : soldes, clôture, bases de janvier et patrimoine sont identiques avec ou sans ajout', () => {
    const without = seedData();
    without.closes[2026] = { closed: true, overrides: {} };
    const data: BudgetData = { ...structuredClone(without), yearExtras: [extra('a', 2026, 100), extra('b', 2025, 999, 'virtuel')] };
    const before = new Ledger(without);
    const after = new Ledger(data);
    expect(closingView(data, after, 2026)).toEqual(closingView(without, before, 2026));
    for (const a of data.accounts) {
      for (const month of after.months) expect(after.bankMonth(a.id, month)).toEqual(before.bankMonth(a.id, month));
    }
    expect(dashboardView(data, after, '2026-12', '2026-12-15')).toEqual(dashboardView(without, before, '2026-12', '2026-12-15'));
  });
});

describe('parseExtraAmount (spec 0065, RG4)', () => {
  it('lit un montant français strictement positif', () => {
    expect(parseExtraAmount('1 378 €')).toBe(1378);
    expect(parseExtraAmount('12,5')).toBe(12.5);
  });

  it('refuse plus de deux décimales au lieu d’arrondir (point ou virgule des milliers)', () => {
    for (const text of ['1.378', '1,378', '1.378 €', '12,500']) expect(parseExtraAmount(text)).toBeNull();
    expect(parseExtraAmount('1378')).toBe(1378);
    expect(parseExtraAmount('1.37')).toBe(1.37);
  });

  it('CA2 : refuse vide, nul, négatif ou illisible', () => {
    for (const text of ['', '  ', '0', '0,001', '-5', '−5', 'abc', '12abc']) expect(parseExtraAmount(text)).toBeNull();
  });
});

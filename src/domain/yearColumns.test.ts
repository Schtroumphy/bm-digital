import { describe, expect, it } from 'vitest';
import { ALL_MONTHS, BLOCK_GOOD, comparedMonths, compareMonthsOfRow, evolution, isEmptyLine, periodShortcuts, sameMonths, toggleMonth, totalAndMean } from './yearColumns';
import type { YearMonthHead, YearValues } from './yearView';

/** 12 month heads of which the months `filled` have data. */
const heads = (...filled: number[]): YearMonthHead[] => ALL_MONTHS.map(i => ({ month: `2027-${String(i + 1).padStart(2, '0')}`, filled: filled.includes(i), caption: '' }));
const values = (...v: (number | null)[]): YearValues => ALL_MONTHS.map(i => v[i] ?? null);
const last3 = (h: YearMonthHead[]) => periodShortcuts(h).find(s => s.label === '3 derniers mois')!.months;

describe('Total et Moyenne (RG20, RG21)', () => {
  it('CA9 : les zéros comptent dans la moyenne', () => {
    expect(totalAndMean(values(400, 0, 600, 0), ALL_MONTHS)).toEqual({ total: 1000, mean: 250 });
  });

  it('CA18 : seuls les mois affichés comptent', () => {
    expect(totalAndMean(values(1, 2, 3, 100, 5, 300), [3, 5])).toEqual({ total: 400, mean: 200 });
  });

  it('aucun mois renseigné affiché : nuls (RG43)', () => {
    expect(totalAndMean(values(10), [1, 2])).toEqual({ total: null, mean: null });
  });
});

describe('sélection de mois (RG43 à RG45)', () => {
  it('coche et décoche dans l’ordre du calendrier, sans jamais tout décocher', () => {
    expect(toggleMonth([5], 1)).toEqual([1, 5]);
    expect(toggleMonth([1, 5], 1)).toEqual([5]);
    expect(toggleMonth([5], 5)).toEqual([5]);
  });

  it('raccourcis de période', () => {
    const s = periodShortcuts(heads());
    expect(s.map(x => x.label)).toEqual(['Année', 'T1', 'T2', 'T3', 'T4', 'S1', 'S2', '3 derniers mois']);
    expect(s[2].months).toEqual([3, 4, 5]);
    expect(s[6].months).toEqual([6, 7, 8, 9, 10, 11]);
    expect(sameMonths(s[0].months, [...ALL_MONTHS])).toBe(true);
  });

  it('CA20 : les 3 derniers mois renseignés, pas forcément consécutifs', () => {
    expect(last3(heads(0, 1, 3, 4))).toEqual([1, 3, 4]);
    expect(last3(heads(2, 7))).toEqual([2, 7]);
    expect(last3(heads())).toEqual([]);
  });

  it('lignes vides : zéro ou absente sur tous les mois affichés (RG47)', () => {
    const v = values(0, null, 5);
    expect(isEmptyLine(v, [0, 1])).toBe(true);
    expect(isEmptyLine(v, [0, 2])).toBe(false);
  });
});

describe('évolution en % (RG24)', () => {
  it('par rapport au mois précédent du calendrier', () => {
    expect(evolution(values(100, 120), 1)).toBe(20);
    expect(evolution(values(100, 90), 1)).toBe(-10);
    expect(evolution(values(300, 301), 1)).toBe(0.3);
  });

  it('janvier n’a pas de précédent', () => {
    expect(evolution(values(100, 120), 0)).toBeNull();
  });

  it('précédent nul ou absent, mois absent, aucun changement : rien', () => {
    expect(evolution(values(0, 50), 1)).toBeNull();
    expect(evolution(values(null, 50), 1)).toBeNull();
    expect(evolution(values(50, null), 1)).toBeNull();
    expect(evolution(values(50, 50), 1)).toBeNull();
  });

  it('précédent négatif : le signe dit le sens de la variation', () => {
    expect(evolution(values(-100, -50), 1)).toBe(50);
    expect(evolution(values(-100, -150), 1)).toBe(-50);
  });
});

describe('comparaison de deux mois (RG52 à RG56)', () => {
  const pair = { a: 0, b: 1 };

  it('CA23 : écart, pourcentage et couleur selon le sens favorable', () => {
    const h = heads(0, 1);
    expect(compareMonthsOfRow(values(100, 120), pair, h, BLOCK_GOOD.rev)).toEqual({ diff: 20, pct: 20, favourable: true });
    expect(compareMonthsOfRow(values(50, 60), pair, h, BLOCK_GOOD.var)).toEqual({ diff: 10, pct: 20, favourable: false });
    expect(compareMonthsOfRow(values(60, 50), pair, h, BLOCK_GOOD.var).favourable).toBe(true);
    expect(compareMonthsOfRow(values(0, 60), pair, h, 'up')).toEqual({ diff: 60, pct: null, favourable: true });
    expect(compareMonthsOfRow(values(-100, -50), pair, h, 'up').pct).toBe(50);
    expect(compareMonthsOfRow(values(5, 5), pair, h, 'up')).toEqual({ diff: 0, pct: 0, favourable: null });
  });

  it('B moins A, même si A suit B dans le calendrier', () => {
    expect(compareMonthsOfRow(values(100, 120), { a: 1, b: 0 }, heads(0, 1), 'up').diff).toBe(-20);
  });

  it('CA24 : un mois sans données n’est jamais lu comme zéro', () => {
    expect(compareMonthsOfRow(values(100), pair, heads(0), 'up')).toEqual({ diff: null, pct: null, favourable: null });
  });

  it('ligne absente d’un mois renseigné : zéro (RG56)', () => {
    expect(compareMonthsOfRow(values(100, null), pair, heads(0, 1), 'up').diff).toBe(-100);
  });

  it('par défaut les deux derniers mois renseignés, A toujours différent de B', () => {
    expect(comparedMonths(heads(0, 3, 6), null)).toEqual({ a: 3, b: 6 });
    expect(comparedMonths(heads(4), null)).toEqual({ a: 3, b: 4 });
    expect(comparedMonths(heads(0), null)).toEqual({ a: 1, b: 0 });
    expect(comparedMonths(heads(), null)).toEqual({ a: 10, b: 11 });
    expect(comparedMonths(heads(0, 1), { a: 5, b: 2 })).toEqual({ a: 5, b: 2 });
  });
});

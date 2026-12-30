import { describe, expect, it } from 'vitest';
import { seedData } from '../domain/seed';
import { addYearExtra, deleteYearExtra, updateYearExtra, type YearExtraDraft } from './yearExtras';

const draft: YearExtraDraft = { label: 'Défi', amount: 100, payMode: 'especes' };

/** A budget with one addition on 2026. */
function withOne() {
  const d = seedData();
  addYearExtra(d, 2026, draft, 'x1');
  return d;
}

describe('ajouts hors budget (spec 0065)', () => {
  it('CA1 : ajoute sur l’année, libellé sans espaces autour, montant au centime', () => {
    const d = seedData();
    expect(addYearExtra(d, 2026, { label: '  Défi  ', amount: 100.004, payMode: 'especes' }, 'x1')).toBe('ok');
    expect(d.yearExtras).toEqual([{ id: 'x1', year: 2026, label: 'Défi', amount: 100, payMode: 'especes' }]);
  });

  it.each<[string, Partial<YearExtraDraft>]>([
    ['libellé vide', { label: '   ' }],
    ['montant vide', { amount: null }],
    ['montant nul', { amount: 0 }],
    ['montant négatif', { amount: -5 }],
    ['montant arrondi à 0', { amount: 0.001 }],
    ['montant illisible', { amount: Number.NaN }],
    ['aucun type', { payMode: null }],
  ])('CA2 : rien n’est enregistré (%s)', (_, change) => {
    const d = seedData();
    expect(addYearExtra(d, 2026, { ...draft, ...change }, 'x1')).toBe('invalid');
    expect(d).toEqual(seedData());
  });

  it('modifie le libellé, le montant et le type', () => {
    const d = withOne();
    expect(updateYearExtra(d, 'x1', { label: 'Cagnotte', amount: 300, payMode: 'virtuel' })).toBe('ok');
    expect(d.yearExtras).toEqual([{ id: 'x1', year: 2026, label: 'Cagnotte', amount: 300, payMode: 'virtuel' }]);
  });

  it('refuse une modification invalide et garde l’ancienne valeur', () => {
    const d = withOne();
    for (const patch of [{ label: ' ' }, { amount: 0 }, { amount: -1 }, { amount: null }]) expect(updateYearExtra(d, 'x1', patch)).toBe('invalid');
    expect(d).toEqual(withOne());
  });

  it('supprime, et la liste vide disparaît', () => {
    const d = withOne();
    expect(deleteYearExtra(d, 'x1')).toBe('ok');
    expect(d).not.toHaveProperty('yearExtras');
    expect(deleteYearExtra(d, 'x1')).toBe('unknown');
    expect(updateYearExtra(d, 'x1', { amount: 1 })).toBe('unknown');
  });

  it('CA6 : une année clôturée refuse l’ajout, la modification et la suppression', () => {
    const d = withOne();
    d.closes[2026] = { closed: true, overrides: {} };
    const before = structuredClone(d);
    expect(addYearExtra(d, 2026, draft, 'x2')).toBe('locked');
    expect(updateYearExtra(d, 'x1', { amount: 1 })).toBe('locked');
    expect(deleteYearExtra(d, 'x1')).toBe('locked');
    expect(d).toEqual(before);
  });

  it('CA7 : clôturer puis rouvrir laisse les ajouts inchangés et de nouveau modifiables', () => {
    const d = withOne();
    d.closes[2026] = { closed: true, overrides: {} };
    d.closes[2026].closed = false;
    expect(d.yearExtras).toEqual(withOne().yearExtras);
    expect(updateYearExtra(d, 'x1', { amount: 150 })).toBe('ok');
  });
});

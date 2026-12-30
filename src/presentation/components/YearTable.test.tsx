import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { defaultBankAccounts } from '../../domain/bank';
import { emptyData } from '../../domain/empty';
import { Ledger } from '../../domain/ledger';
import type { BlockKey, Line } from '../../domain/types';
import { YEAR_BLOCKS, yearView, type YearBlockId } from '../../domain/yearView';
import { YearFilters } from './YearFilters';
import { initialFilters, type YearFilterState } from './yearFilterState';
import { YearTable } from './YearTable';

const ln = (key: string, block: BlockKey, budget: number): Line => ({ key, block, section: 'Général', name: `ligne ${key}`, budget, actual: null });

const data = emptyData();
data.firstMonth = '2027-01';
data.accounts = defaultBankAccounts('2027-01');
for (const [m, fix] of [['2027-01', 100], ['2027-02', 150]] as const)
  data.months[m] = { initialized: true, lines: [ln('rev', 'rev', 1000), ln('fix', 'fix', fix), ln('var', 'var', 50)], alloc: { gone: 7 }, transfersDone: {} };

// The table only reads the data and the context menu: no provider is needed for a static render.
vi.mock('../state/store', () => ({ useStore: () => ({ data }) }));
vi.mock('../state/ui', () => ({ useUi: () => ({ openMenu: () => undefined }) }));

const view = yearView(data, new Ledger(data, '2027-02'), 2027, 'budget', '2027-02');
const html = (filters: Partial<YearFilterState> = {}, showEvolution = false) =>
  renderToStaticMarkup(
    <YearTable
      view={view}
      filters={{ ...initialFilters(), ...filters }}
      showEvolution={showEvolution}
      openBlocks={new Set(YEAR_BLOCKS.map(b => b.id))}
      onToggleBlock={() => undefined}
      today="2027-02"
      onOpenOperations={() => undefined}
    />,
  ).replace(/\u00a0/g, ' ');
/** The row whose header is `label`, one string per row. */
const rows = (markup: string, label: string) => markup.split('<tr').filter(r => r.includes(`<th scope="row">${label}</th>`));
const count = (markup: string, text: string) => markup.split(text).length - 1;

describe('masquer un bloc (RG46, CA21)', () => {
  const all = html();
  const hidden = html({ hiddenBlocks: new Set<YearBlockId>(['fix']) });

  it('ses lignes, son Total et son Restant disparaissent', () => {
    expect(all).toContain('ligne fix');
    expect(hidden).not.toContain('ligne fix');
    expect(hidden).not.toContain('Dépenses fixes');
    expect(count(hidden, '>Total</th>')).toBe(count(all, '>Total</th>') - 1);
    expect(count(hidden, '>Restant</th>')).toBe(count(all, '>Restant</th>') - 1);
  });

  it('les grands totaux, leurs Restant et les soldes ne changent pas', () => {
    for (const label of ['Total des dépenses', 'Total épargne et placements', 'Solde de début de période', 'Solde de fin de période']) {
      expect(rows(hidden, label)).toHaveLength(1);
      expect(rows(hidden, label)).toEqual(rows(all, label));
    }
    // The last two « Restant » are the ones of the grand totals.
    expect(rows(hidden, 'Restant').slice(-1)).toEqual(rows(all, 'Restant').slice(-1));
  });
});

describe('évolution en % dans le tableau (RG24)', () => {
  it('sur les lignes et les totaux, avec la couleur du sens favorable', () => {
    const fix = rows(html({}, true), 'ligne fix')[0];
    expect(fix).toContain('yv-delta is-bad');
    expect(fix).toContain('+50,0 %');
    expect(rows(html({}, true), 'Restant').join('')).not.toContain('yv-delta');
    expect(html()).not.toContain('yv-delta');
  });

  it('absente pendant une comparaison', () => {
    expect(html({ compare: true }, true)).not.toContain('yv-delta');
  });
});

describe('ligne « Enveloppes supprimées »', () => {
  it('affichée, sans lien vers des opérations', () => {
    const row = rows(html(), 'Enveloppes supprimées')[0];
    expect(row).toContain('>7</td>');
    expect(row).not.toContain('role="link"');
  });
});

describe('enveloppes : allocations ou dépenses (RG65 à RG69)', () => {
  data.envelopes = [{ id: 'vac', name: 'Vacances', hue: 40, openingCash: 0, accountId: 'acc-vac' }];
  for (const m of Object.values(data.months)) m.alloc = { vac: 50 };
  data.transactions = [{ id: 'e', month: '2027-01', day: 3, label: 'Hôtel', amount: 20, type: 'env', target: 'vac' }];
  const table = (mode: 'real' | 'budget', envelopes: 'alloc' | 'spent') =>
    renderToStaticMarkup(
      <YearTable view={yearView(data, new Ledger(data, '2027-02'), 2027, mode, '2027-02')} filters={{ ...initialFilters(), envelopes }} showEvolution={false} openBlocks={new Set<YearBlockId>(['env'])} onToggleBlock={() => undefined} today="2027-02" onOpenOperations={() => undefined} />,
    ).replace(/\u00a0/g, ' ');

  it('CA34 : en « Dépenses », la ligne et le total du bloc changent, pas le reste', () => {
    const alloc = table('real', 'alloc');
    const spent = table('real', 'spent');
    expect(rows(alloc, 'Vacances')[0]).toContain('>50</td>');
    expect(rows(alloc, 'Vacances')[0]).toContain('Dépensé ce mois');
    expect(rows(spent, 'Vacances')[0]).toContain('>20</td>');
    expect(rows(spent, 'Vacances')[0]).not.toContain('>50</td>');
    expect(rows(spent, 'Vacances')[0]).toContain('Alloué ce mois · 50 €');
    // The « Total » of the envelopes is the last one of the table.
    expect(rows(spent, 'Total').at(-1)).toContain('>20</td>');
    expect(rows(spent, 'Total').slice(0, -1)).toEqual(rows(alloc, 'Total').slice(0, -1));
    expect(spent).toContain('Enveloppes · dépenses');
    for (const label of ['Total épargne et placements', 'Restant', 'Solde de fin de période']) expect(rows(spent, label)).toEqual(rows(alloc, label));
  });

  it('CA35 : en Budgété, les allocations, sans sélecteur', () => {
    expect(table('budget', 'spent')).toBe(table('budget', 'alloc'));
    const filters = (mode: 'real' | 'budget', envelopes: 'alloc' | 'spent' = 'alloc') =>
      renderToStaticMarkup(<YearFilters heads={view.months} mode={mode} filters={{ ...initialFilters(), envelopes }} onChange={() => undefined} />);
    expect(filters('budget', 'spent')).not.toContain('Montants des enveloppes');
    expect(filters('budget', 'spent')).not.toContain('calculés sur les allocations');
    expect(filters('real')).toContain('Montants des enveloppes');
    expect(filters('real')).not.toContain('calculés sur les allocations');
    expect(filters('real', 'spent')).toContain('calculés sur les allocations');
  });
});

describe('« Centimes » (RG23, CA40)', () => {
  data.months['2027-01'].lines.find(l => l.key === 'fix')!.budget = 100.4;
  const cents = (filters: Partial<YearFilterState>) =>
    renderToStaticMarkup(
      <YearTable view={yearView(data, new Ledger(data, '2027-02'), 2027, 'budget', '2027-02')} filters={{ ...initialFilters(), ...filters }} showEvolution={false} openBlocks={new Set(YEAR_BLOCKS.map(b => b.id))} onToggleBlock={() => undefined} today="2027-02" onOpenOperations={() => undefined} />,
    ).replace(/[\u00a0\u202f]/g, ' ');

  it('désactivé : à l’euro ; activé : deux décimales sans « € », pourcentages inchangés', () => {
    expect(initialFilters().cents).toBe(false);
    expect(rows(cents({}), 'ligne fix')[0]).toContain('>100</td>');
    const on = cents({ cents: true });
    expect(rows(on, 'ligne fix')[0]).toContain('>100,40</td>');
    expect(rows(on, 'ligne fix')[0]).toContain('>250,40</td>');
    expect(rows(on, 'ligne fix')[0]).toContain('>125,20</td>');
    expect(rows(on, 'Restant')[0]).toContain('>899,60</td>');
    expect(rows(on, 'Solde de début de période')[0]).toContain('>0,00</td>');
    expect(on).not.toContain('€</td>');
    expect(on).toContain('min-width');
    const compared = cents({ cents: true, compare: true });
    expect(rows(compared, 'ligne fix')[0]).toContain('>+49,60</td>');
    expect(rows(compared, 'ligne fix')[0]).toContain('>+49 %</td>');
  });
});

describe('lignes de revenu vides (RG71)', () => {
  /** « prime »: 500 budgeted in January only, nothing received. « zero »: nothing anywhere. « vide »: an empty variable line. */
  const d = emptyData();
  d.firstMonth = '2027-01';
  d.accounts = defaultBankAccounts('2027-01');
  const line = (key: string, block: BlockKey, budget: number, actual: number | null): Line => ({ ...ln(key, block, budget), actual });
  for (const m of ['2027-01', '2027-02'])
    d.months[m] = { initialized: true, alloc: {}, transfersDone: {}, lines: [line('sal', 'rev', 1000, 1000), line('prime', 'rev', m === '2027-01' ? 500 : 0, null), line('zero', 'rev', 0, null), line('vide', 'var', 0, null)] };
  const table = (mode: 'real' | 'budget', filters: Partial<YearFilterState> = {}) =>
    renderToStaticMarkup(
      <YearTable view={yearView(d, new Ledger(d, '2027-02'), 2027, mode, '2027-02')} filters={{ ...initialFilters(), ...filters }} showEvolution={false} openBlocks={new Set(YEAR_BLOCKS.map(b => b.id))} onToggleBlock={() => undefined} today="2027-02" onOpenOperations={() => undefined} />,
    ).replace(/\u00a0/g, ' ');

  it('CA41 : sans montant sur l’année dans le mode courant, pas de rangée ; les autres blocs gardent leurs lignes vides', () => {
    const real = table('real');
    expect(real).toContain('ligne sal');
    expect(real).not.toContain('ligne prime');
    expect(real).not.toContain('ligne zero');
    expect(real).toContain('ligne vide');
    const budget = table('budget');
    expect(budget).toContain('ligne prime');
    expect(budget).not.toContain('ligne zero');
    // Totals are not touched.
    expect(rows(budget, 'Total revenus')[0]).toContain('>1 500</td>');
  });

  it('CA42 : la règle porte sur l’année entière, pas sur les mois choisis ou comparés', () => {
    // February alone: « prime » is empty there, but not over the year.
    expect(table('budget', { months: [1] })).toContain('ligne prime');
    expect(table('budget', { compare: true, choice: { a: 1, b: 2 } })).toContain('ligne prime');
    expect(table('budget', { months: [1], hideEmpty: true })).not.toContain('ligne prime');
  });
});

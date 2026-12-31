import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { emptyData } from '../../domain/empty';
import { Ledger } from '../../domain/ledger';
import { withDefaultCategories } from '../../domain/categories';
import type { BudgetData } from '../../domain/types';
import { ExpensesScreen } from './Expenses';

/* Spec 0066, CA8 et CA9 : ce que l'écran Opérations laisse actif sur un mois clôturé. */

const M = '2026-10';
const store = vi.hoisted(() => ({ data: undefined as unknown as BudgetData }));

// A static render cannot tick a box: the only `Set` held in state is the selection, so it starts filled.
vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>();
  return { ...react, useState: (initial: unknown) => react.useState(initial instanceof Set ? new Set(['t']) : initial) };
});
vi.mock('../state/store', () => ({ useStore: () => ({ data: store.data, ledger: new Ledger(store.data, '2026-12'), update: () => undefined }), newId: () => 'id' }));
vi.mock('../state/ui', () => ({ useUi: () => ({ editing: null, setEditing: () => undefined, openMenu: () => undefined }) }));

function render(yearClosed: boolean): string {
  const d = withDefaultCategories(emptyData());
  d.firstMonth = M;
  d.months[M] = { initialized: true, closed: true, lines: [{ key: 'courses', block: 'var', section: '', name: 'Courses', budget: 100, actual: 10 }], alloc: {}, transfersDone: {} };
  d.transactions = [{ id: 't', month: M, day: 5, label: 'Marché', amount: 10, type: 'var', target: 'courses' }];
  if (yearClosed) d.closes[2026] = { closed: true, overrides: {} };
  store.data = d;
  return renderToStaticMarkup(<ExpensesScreen month={M} statementSource={{} as never} focus={null} />);
}
/** The opening tag of the first element matching the pattern. */
const tag = (markup: string, pattern: RegExp) => markup.match(pattern)?.[0] ?? '';
const rowSelect = (markup: string) => tag(markup, /<select[^>]*aria-label="Catégorie de Marché"[^>]*>/);
const bulkSelect = (markup: string) => tag(markup, /<select[^>]*aria-label="Catégorie à appliquer à la sélection"[^>]*>/);
const applyButton = (markup: string) => tag(markup, /<button[^>]*>Classer /);

describe('catégorie sur un mois clôturé (spec 0066)', () => {
  it('CA8 : année ouverte, catégorie active, le reste verrouillé', () => {
    const html = render(false);
    for (const element of [rowSelect(html), bulkSelect(html), applyButton(html)]) {
      expect(element).not.toBe('');
      expect(element).not.toContain('disabled');
    }
    expect(html).toContain('btn-outline is-danger is-disabled');
    expect(html).toContain('Mois clôturé : seule la catégorie reste modifiable');
    expect(html).not.toContain('title="Modifier"');
    expect(html).not.toContain('title="Supprimer"');
  });

  it('CA9 : année clôturée, catégorie désactivée et texte actuel', () => {
    const html = render(true);
    for (const element of [rowSelect(html), bulkSelect(html), applyButton(html)]) expect(element).toContain('disabled=""');
    expect(html).toContain('Mois clôturé : rouvrir le mois pour modifier');
    expect(html).not.toContain('seule la catégorie');
  });
});

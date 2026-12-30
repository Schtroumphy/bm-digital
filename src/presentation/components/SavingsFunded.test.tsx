import type { ReactElement, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultBankAccounts } from '../../domain/bank';
import { emptyData } from '../../domain/empty';
import { Ledger } from '../../domain/ledger';
import { savingsFundedDetail } from '../../domain/savingsFunded';
import type { BudgetData } from '../../domain/types';
import { ExpensesScreen, type OperationsFocus } from '../screens/Expenses';
import { SavingsFundedCell } from './SavingsFundedCell';
import { SavingsFundedList } from './SavingsFundedList';

const M = '2027-09';
const store = vi.hoisted(() => ({ data: undefined as unknown as BudgetData }));
/** The `rect` state of the cell: a static render cannot click, so the test holds it (`null` = bubble closed). */
const cell = vi.hoisted(() => ({ rect: null as unknown }));

// Only the state of `SavingsFundedCell` is replaced; every other `useState` is React's own.
vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>();
  return {
    ...react,
    useState: (initial: unknown) => (new Error().stack?.includes('SavingsFundedCell') ? [cell.rect, (next: unknown) => (cell.rect = next)] : react.useState(initial)),
  };
});
// The real bubble is a portal, which a static render cannot draw: keep its title and its content.
vi.mock('./DetailsBubble', () => ({ DetailsBubble: ({ title, children }: { title: string; children: ReactNode }) => <div data-bubble={title}>{children}</div> }));

// A static render reads the data only: no provider is needed.
vi.mock('../state/store', () => ({ useStore: () => ({ data: store.data, ledger: new Ledger(store.data, '2027-09'), update: () => undefined }), newId: () => 'id' }));
vi.mock('../state/ui', () => ({ useUi: () => ({ editing: null, setEditing: () => undefined, openMenu: () => undefined }) }));

function sample(amount: number | null, extra: { validated?: boolean } = {}): BudgetData {
  const d = emptyData();
  d.firstMonth = M;
  d.accounts = [...defaultBankAccounts(M), { id: 'lydia', name: 'Lydia', hue: 0, isDefault: false, archived: false, inBudget: true, openingBalance: 0, openingMonth: M, kind: 'epargne' }];
  d.months[M] = { initialized: true, lines: [{ key: 'h', block: 'epa', section: 'Long terme', name: 'Holidays', budget: 100, actual: null, linkedAccountId: 'lydia' }], alloc: {}, transfersDone: {}, ...extra };
  if (amount !== null) d.transactions = [{ id: 't', month: M, day: 12, label: 'Billets avion', amount, type: 'epd', target: 'h', accountId: 'lydia' }];
  return d;
}
const text = (markup: string) => markup.replace(/[\u00a0\u202f]/g, ' ');
const screen = (d: BudgetData, month = M, focus: OperationsFocus | null = null) => {
  store.data = d;
  return text(renderToStaticMarkup(<ExpensesScreen month={month} statementSource={{} as never} focus={focus} />));
};
/** The content of the bubble, `null` when it is closed. It is drawn inside the header band, between the cell and « Épargne réelle ». */
const bubble = (markup: string) => (markup.includes('data-bubble=') ? band(markup).slice(band(markup).indexOf('data-bubble=')) : null);
/** The header band of the screen, without what follows it. */
const band = (markup: string) => markup.slice(markup.indexOf('panel-lg flow'), markup.indexOf('Épargne réelle'));

describe('case « Dépenses payées par l’épargne » (spec 0064)', () => {
  it('montant non nul : un bouton avec son repère, et lui seul dans le bandeau (RG1, CA9)', () => {
    const b = band(screen(sample(80)));
    expect(b.split('<button')).toHaveLength(2);
    expect(b).toMatch(/<button type="button" class="flow-cell"[^>]*>.*Dépenses payées par l’épargne.*ⓘ.*80 €.*<\/button>/);
  });

  it('montant à 0 : ni bouton ni repère (RG2, CA5)', () => {
    const b = band(screen(sample(null)));
    expect(b).not.toContain('<button');
    expect(b).not.toContain('ⓘ');
  });

  it('mois clôturé : toujours cliquable (RG8, CA8)', () => {
    expect(band(screen(sample(80, { validated: true })))).toContain('<button type="button" class="flow-cell"');
  });
});

describe('ouverture de la bulle (spec 0064)', () => {
  const rect = { x: 0 };
  /** Two months, each with its own expense. */
  const twoMonths = () => {
    const d = sample(80);
    d.months['2027-10'] = d.months[M];
    d.transactions.push({ id: 'o', month: '2027-10', day: 2, label: 'Visa', amount: 15, type: 'epd', target: 'h', accountId: 'lydia' });
    return d;
  };
  /** Calls the cell as the function it is, to reach the `onClick` of its button. */
  const click = (month: string) => {
    const element = SavingsFundedCell({ label: 'x', value: 80, month }) as ReactElement<{ children: ReactElement<{ onClick: (e: unknown) => void }>[] }>;
    element.props.children[0].props.onClick({ currentTarget: { getBoundingClientRect: () => rect } });
  };
  beforeEach(() => {
    cell.rect = null;
  });

  it('fermée tant qu’on n’a pas cliqué, le clic l’ouvre (RG1, CA1)', () => {
    store.data = twoMonths();
    expect(bubble(screen(store.data))).toBeNull();
    click(M);
    expect(cell.rect).toBe(rect);
    expect(bubble(screen(store.data))).toContain('data-bubble="Dépenses payées par l’épargne"');
  });

  it('montre les dépenses du mois affiché (RG1, CA1)', () => {
    cell.rect = rect;
    const d = twoMonths();
    expect(bubble(screen(d, M))).toContain('12/09 Billets avion');
    expect(bubble(screen(d, M))).not.toContain('Visa');
    expect(bubble(screen(d, '2027-10'))).toContain('02/10 Visa');
    expect(bubble(screen(d, '2027-10'))).not.toContain('Billets avion');
  });

  it('un filtre actif sur la liste ne change pas le détail (RG7, CA6)', () => {
    cell.rect = rect;
    const d = sample(80);
    const all = screen(d);
    // This filter keeps the variable expenses only: the expense paid by savings leaves the list.
    const filtered = screen(d, M, { type: 'var', label: '' });
    expect(all.split('Billets avion').length).toBeGreaterThan(2);
    expect(filtered.split('Billets avion')).toHaveLength(2);
    expect(bubble(filtered)).toBe(bubble(all));
    expect(bubble(filtered)).toContain('12/09 Billets avion');
  });
});

describe('contenu de la bulle (spec 0064)', () => {
  const markup = text(renderToStaticMarkup(<SavingsFundedList detail={savingsFundedDetail(sample(80), M)} />));

  it('ligne, compte payeur, date, libellé, montants et total (CA1, CA2, CA3)', () => {
    expect(markup).toContain('<span>Holidays · Lydia</span>');
    expect(markup).toContain('<span>12/09 Billets avion</span>');
    expect(markup).toContain('<span>Total</span>');
    // Sub-total, expense and total.
    expect(markup.split('−80 €')).toHaveLength(4);
  });

  it('lecture seule : aucune action proposée (RG8, CA7)', () => {
    expect(markup).not.toMatch(/<button|<input|<a |role="button"/);
  });
});

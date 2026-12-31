import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyData } from '../../domain/empty';
import { Ledger } from '../../domain/ledger';
import type { BudgetData, Transaction } from '../../domain/types';
import { App } from '../App';
import { Menu } from '../components/Menu';
import { CategoriesScreen } from './Categories';
import { ExpensesScreen, type OperationsFocus } from './Expenses';

/*
 * Spec 0069, without a browser (same technique as YearExtrasSection.interactions.test.tsx): a component is a function, so we call it, look for an
 * element in what it returns and call its handler. `useState` keeps its values in a list between two calls, as React does.
 */

const M = '2026-10';
const hooks = vi.hoisted(() => ({ states: [] as unknown[], next: 0, data: null as unknown }));
vi.mock('react', async original => ({
  ...(await original<typeof import('react')>()),
  useState: (initial: unknown) => {
    const i = hooks.next++;
    if (i === hooks.states.length) hooks.states.push(typeof initial === 'function' ? (initial as () => unknown)() : initial);
    return [hooks.states[i], (v: unknown) => (hooks.states[i] = typeof v === 'function' ? (v as (old: unknown) => unknown)(hooks.states[i]) : v)];
  },
}));
vi.mock('../state/store', () => ({ useStore: () => ({ data: hooks.data, ledger: new Ledger(hooks.data as BudgetData, '2026-12'), update: () => undefined, saveStatus: 'saved', clearedActuals: 0, unconvertedStatements: 0 }), newId: () => 'id' }));
vi.mock('../state/ui', () => ({ useUi: () => ({ editing: null, setEditing: () => undefined, menu: null, openMenu: () => undefined, closeMenu: () => undefined }) }));
vi.mock('../state/auth', () => ({ useAuth: () => ({ user: { email: 'test@example.com' }, signOut: () => undefined }) }));
vi.mock('../state/setupDraft', () => ({ useSetupDraft: () => [{ month: '2026-10' }, () => undefined] }));

type Element = ReactElement<any>;
const elements = (node: ReactNode): Element[] => Children.toArray(node).flatMap(n => (isValidElement<{ children?: ReactNode }>(n) ? [n, ...elements(n.props.children)] : []));
const call = (e: Element) => (e.type as (props: unknown) => ReactNode)(e.props);
const text = (node: ReactNode): string => Children.toArray(node).map(n => (isValidElement<{ children?: ReactNode }>(n) ? text(n.props.children) : String(n))).join('');

beforeEach(() => {
  const data = emptyData();
  data.firstMonth = M;
  data.months[M] = { initialized: true, closed: false, lines: [{ key: 'courses', block: 'var', section: '', name: 'Courses', budget: 500, actual: 0 }], alloc: {}, transfersDone: {} };
  data.categories = [
    { id: 'snacks', name: 'Snacks', hue: 10 },
    { id: 'boulangerie', name: 'Boulangerie', hue: 20, parentId: 'snacks' },
    { id: 'resto', name: 'Restau', hue: 30 },
  ];
  const tx = (id: string, amount: number, categoryId?: string, extra: Partial<Transaction> = {}): Transaction => ({ id, month: M, day: 5, label: id, amount, type: 'var', target: 'courses', ...(categoryId ? { categoryId } : {}), ...extra });
  data.transactions = [tx('direct', 30, 'snacks'), tx('pain', 110, 'boulangerie'), tx('diner', 90, 'resto'), tx('cadeau', 7, 'resto', { offBudget: true }), tx('divers', 3)];
  Object.assign(hooks, { states: [], next: 0, data });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
});

/** The analysis screen on one of its tabs; `open` = a group of « Indicateurs » already unfolded. */
function analysis(tab: 'indicateurs' | 'gerer' = 'indicateurs', open: string | null = null) {
  const asked: OperationsFocus[] = [];
  // In order: the tab and the switch of the screen, then the unfolded row of « Indicateurs ».
  Object.assign(hooks, { states: [tab, false, ...(tab === 'indicateurs' ? [open] : [])], next: 0 });
  const screen = elements(CategoriesScreen({ month: M, onOpenOperations: f => asked.push(f) }));
  const section = screen.find(e => typeof e.type === 'function' && 'month' in e.props)!;
  let all = elements(call(section));
  if (tab === 'gerer') all = all.flatMap(e => (typeof e.type === 'function' && 'category' in e.props && 'categories' in e.props ? elements(call(e)) : [e]));
  return { all, asked };
}
const rows = (all: Element[]) => all.filter(e => e.props.role === 'row' && !String(e.props.className).includes('is-head'));
const nameCell = (row: Element) => elements(row.props.children).find(e => e.props.className === 'cat-name')!;
const rowNamed = (all: Element[], name: string) => rows(all).find(r => text(nameCell(r).props.children).endsWith(name))!;
/** Right click on the row of that name; returns the filter asked for. */
function rightClick(name: string, open: string | null = null) {
  const { all, asked } = analysis('indicateurs', open);
  const preventDefault = vi.fn();
  rowNamed(all, name).props.onContextMenu({ preventDefault });
  expect(preventDefault).toHaveBeenCalled();
  return asked[0];
}

/** The Opérations screen opened with that filter. */
function operations(focus: OperationsFocus) {
  Object.assign(hooks, { states: [], next: 0 });
  const tabElement = { ...(ExpensesScreen({ month: M, statementSource: {} as never, focus }) as Element) };
  // The tab has its own states: those of the screen around it are forgotten.
  hooks.states = [];
  const render = () => {
    hooks.next = 0;
    return elements(call(tabElement));
  };
  const menu = () => render().find(e => e.type === Menu && e.props.options[0][1] === 'Toutes les catégories')!;
  return {
    /** Labels of the listed operations, sorted. */
    listed: () => render().filter(e => e.type === 'input' && String(e.props['aria-label']).startsWith('Sélectionner ')).map(e => String(e.props['aria-label']).slice('Sélectionner '.length)).sort(),
    total: () => text(render().find(e => e.props.className === 'tx-bulk')?.props.children),
    selected: () => menu().props.options.find((o: [string, string]) => o[0] === menu().props.value)[1] as string,
    pick: (id: string) => menu().props.onPick(id),
    /** Shows another month, the screen staying open: the states are kept. */
    showMonth: (month: string) => {
      tabElement.props = { ...(tabElement.props as object), month };
    },
    empty: () => render().filter(e => e.props.className === 'empty').map(e => text(e.props.children)),
    render,
  };
}

describe('clic droit dans « Indicateurs » (spec 0069)', () => {
  it('CA1 : une catégorie sans sous-catégorie montre ses seules opérations', () => {
    const screen = operations(rightClick('Restau'));
    expect(screen.listed()).toEqual(['cadeau', 'diner']);
    expect(screen.selected()).toBe('Restau');
  });

  it('CA2 : une parente montre aussi ses sous-catégories', () => {
    const screen = operations(rightClick('Snacks'));
    expect(screen.listed()).toEqual(['direct', 'pain']);
    expect(screen.total()).toContain('140');
  });

  it('CA4 : une sous-catégorie est seule', () => {
    expect(operations(rightClick('Boulangerie', 'snacks')).listed()).toEqual(['pain']);
  });

  it('CA5 : « Non détaillé » garde les dépenses directes, et la liste le dit', () => {
    const screen = operations(rightClick('Non détaillé', 'snacks'));
    expect(screen.listed()).toEqual(['direct']);
    expect(screen.selected()).toBe('🍿 Snacks · Non détaillé');
  });

  it('CA6 : « Sans catégorie » active le filtre du même nom', () => {
    const screen = operations(rightClick('Sans catégorie'));
    expect(screen.listed()).toEqual(['divers']);
    const chip = screen.render().find(e => e.props.children === 'Sans catégorie' && 'on' in e.props)!;
    expect(chip.props.on).toBe(true);
  });

  it('CA7 : une dépense hors budget est listée avec sa mention', () => {
    const screen = operations(rightClick('Restau'));
    expect(screen.listed()).toContain('cadeau');
    expect(screen.render().some(e => e.props.className === 'tx-assigned' && e.props.children === 'Hors budget')).toBe(true);
  });

  it('CA8 : le chevron déplie comme avant, sans ouvrir les opérations', () => {
    const { all, asked } = analysis();
    elements(rowNamed(all, 'Restau').props.children).find(e => e.type === 'button')!.props.onClick();
    expect(hooks.states[2]).toBe('resto');
    expect(asked).toEqual([]);
  });

  it('l’infobulle du nom annonce le clic droit', () => {
    expect(nameCell(rowNamed(analysis().all, 'Restau')).props.title).toBe('Restau\nClic droit : voir les opérations');
  });
});

describe('cas limites du clic droit (spec 0069)', () => {
  it('RG11 : sur un mois clôturé, le clic droit ouvre la liste filtrée', () => {
    (hooks.data as BudgetData).months[M].closed = true;
    expect(operations(rightClick('Snacks')).listed()).toEqual(['direct', 'pain']);
  });

  it('une ligne à 0 € ouvre une liste vide avec son message', () => {
    const data = hooks.data as BudgetData;
    data.transactions = data.transactions.filter(t => t.id !== 'pain');
    const screen = operations(rightClick('Boulangerie', 'snacks'));
    expect(screen.listed()).toEqual([]);
    expect(screen.empty()).toEqual(['Aucune opération ne correspond aux filtres.']);
  });

  it('le filtre reste quand on change de mois sur Opérations', () => {
    const data = hooks.data as BudgetData;
    data.months['2026-11'] = { initialized: true, closed: false, lines: [], alloc: {}, transfersDone: {} };
    data.transactions.push(
      { id: 'brioche', month: '2026-11', day: 3, label: 'brioche', amount: 4, type: 'var', target: 'courses', categoryId: 'boulangerie' },
      { id: 'pizza', month: '2026-11', day: 3, label: 'pizza', amount: 12, type: 'var', target: 'courses', categoryId: 'resto' },
    );
    const screen = operations(rightClick('Snacks'));
    expect(screen.listed()).toEqual(['direct', 'pain']);
    screen.showMonth('2026-11');
    expect(screen.listed()).toEqual(['brioche']);
    expect(screen.selected()).toBe('🍿 Snacks');
  });
});

describe('liste des catégories d’Opérations (spec 0069)', () => {
  it('CA3 : choisir une parente montre aussi ses sous-catégories', () => {
    const screen = operations({ label: '' });
    screen.pick('snacks');
    expect(screen.listed()).toEqual(['direct', 'pain']);
    expect(screen.total()).toContain('140');
  });

  it('CA10 : « Toutes les catégories » fait réapparaître toutes les opérations', () => {
    const screen = operations(rightClick('Non détaillé', 'snacks'));
    screen.pick('all');
    expect(screen.listed()).toEqual(['cadeau', 'diner', 'direct', 'divers', 'pain']);
  });
});

describe('icône « Voir les dépenses » de « Gérer » (spec 0069)', () => {
  it('CA11 : sur une parente, les sous-catégories sont incluses', () => {
    const { all, asked } = analysis('gerer');
    all.find(e => e.props['aria-label'] === 'Voir les dépenses : Snacks')!.props.onClick();
    expect(operations(asked[0]).listed()).toEqual(['direct', 'pain']);
  });
});

describe('retour à l’analyse (spec 0069)', () => {
  it('CA9 : « Retour · Catégories » revient au mois d’origine, même après un changement de mois', () => {
    const data = hooks.data as BudgetData;
    data.months['2026-11'] = { initialized: true, closed: false, lines: [], alloc: {}, transfersDone: {} };
    const render = () => {
      hooks.next = 0;
      return elements(App({ statementSource: {} as never }));
    };
    const find = (type: unknown) => render().find(e => e.type === type);
    const labelled = (label: string) => render().find(e => e.props['aria-label'] === label)!;
    render().find(e => e.props.title === 'Analyse')!.props.onClick();
    labelled('Mois précédent').props.onClick();
    expect(find(CategoriesScreen)!.props.month).toBe(M);

    find(CategoriesScreen)!.props.onOpenOperations({ categoryId: 'resto', label: 'Restau' });
    expect(find(ExpensesScreen)!.props).toMatchObject({ month: M, focus: { categoryId: 'resto' } });
    labelled('Mois suivant').props.onClick();
    const back = render().find(e => e.props.className === 'fab-back')!;
    expect(text(back.props.children)).toBe('Retour · Catégories');
    back.props.onClick();
    expect(find(CategoriesScreen)!.props.month).toBe(M);
  });
});

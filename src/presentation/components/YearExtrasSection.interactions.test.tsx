import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { seedData } from '../../domain/seed';
import type { BudgetData } from '../../domain/types';
import { yearExtrasView } from '../../domain/yearExtras';
import { ConfirmModal } from './ConfirmModal';
import { EditableAmount } from './Editable';
import { YearExtrasSection } from './YearExtrasSection';

/*
 * Clicks and typing without a browser (the project has no DOM test library). A component is a function: we call it, look for an element in
 * what it returns and call its handler. `useState` is replaced by a list of values kept between two calls, as React does.
 */

const hooks = vi.hoisted(() => ({ states: [] as unknown[], next: 0, data: null as unknown }));
vi.mock('react', async original => ({
  ...(await original<typeof import('react')>()),
  useState: (initial: unknown) => {
    const i = hooks.next++;
    if (i === hooks.states.length) hooks.states.push(initial);
    return [hooks.states[i], (v: unknown) => (hooks.states[i] = v)];
  },
  useRef: (initial: unknown) => ({ current: initial }),
  useEffect: () => undefined,
}));
vi.mock('../state/store', () => ({ useStore: () => ({ update: (fn: (d: BudgetData) => void) => fn(hooks.data as BudgetData) }), newId: () => 'new' }));
// Every cell is « being edited », so its input is always there.
vi.mock('../state/ui', () => ({ useUi: () => ({ editing: 'xa:x1', setEditing: () => undefined }) }));

type Element = ReactElement<any>;

/** Every element of a tree, itself included. */
function elements(node: ReactNode): Element[] {
  return Children.toArray(node).flatMap(n => (isValidElement<{ children?: ReactNode }>(n) ? [n, ...elements(n.props.children)] : []));
}

let data: BudgetData;
beforeEach(() => {
  data = { ...seedData(), yearExtras: [{ id: 'x1', year: 2026, label: 'Défi', amount: 500, payMode: 'especes' }] };
  Object.assign(hooks, { states: [], next: 0, data });
});

/** « Renders » the section with the current data and state. */
function render() {
  hooks.next = 0;
  return elements(YearExtrasSection({ year: 2026, view: yearExtrasView(data, 2026, 0), locked: false }));
}
const trash = () => render().find(e => e.props['aria-label'] === 'Supprimer « Défi »')!;
const modal = () => render().find(e => e.type === ConfirmModal);

describe('suppression d’un ajout (spec 0065, CA10)', () => {
  it('demande une confirmation ; annulée, l’ajout reste', () => {
    expect(modal()).toBeUndefined();
    trash().props.onClick();
    expect(data.yearExtras).toHaveLength(1);
    modal()!.props.onClose(); // « Annuler » and Escape
    expect(modal()).toBeUndefined();
    expect(data.yearExtras).toHaveLength(1);
  });

  it('confirmée, l’ajout est supprimé', () => {
    trash().props.onClick();
    const open = modal()!;
    open.props.onConfirm();
    open.props.onClose();
    expect(data).not.toHaveProperty('yearExtras');
    expect(modal()).toBeUndefined();
  });
});

describe('modification du montant (spec 0065, RG4)', () => {
  /** Types `text` in the amount field of the addition, then presses Entrée. */
  function typeAmount(text: string) {
    const cell = render().find(e => e.type === EditableAmount)!;
    const shell = EditableAmount(cell.props as Parameters<typeof EditableAmount>[0]) as Element;
    const input = shell.props.input as Element;
    input.props.ref.current = { value: text };
    input.props.onKeyDown({ key: 'Enter' });
  }

  it.each(['12abc', '1.378,50', '1.378', '1,378', 'abc', '', '0', '-5'])('« %s » laisse l’ancienne valeur', text => {
    typeAmount(text);
    expect(data.yearExtras![0].amount).toBe(500);
  });

  it('un montant lisible est enregistré', () => {
    typeAmount('1 378,50 €');
    expect(data.yearExtras![0].amount).toBe(1378.5);
  });
});

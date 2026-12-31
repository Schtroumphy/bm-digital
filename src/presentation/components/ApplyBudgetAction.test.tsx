import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NOTHING_TO_APPLY, setCategoryBudget } from '../../application/categories';
import { withDefaultCategories } from '../../domain/categories';
import { emptyData } from '../../domain/empty';
import { money } from '../../domain/format';
import type { BudgetData } from '../../domain/types';
import { ApplyBudgetAction, type SavedDraft } from './ApplyBudgetAction';
import { ConfirmModal } from './ConfirmModal';

/* Spec 0067: the link and its confirmation, without a browser (same technique as YearExtrasSection.interactions.test.tsx). */

const hooks = vi.hoisted(() => ({ states: [] as unknown[], next: 0, data: null as unknown }));
vi.mock('react', async original => ({
  ...(await original<typeof import('react')>()),
  // The values of `useState` are kept between two calls, in order: first the pending confirmation, then the message.
  useState: (initial: unknown) => {
    const i = hooks.next++;
    if (i === hooks.states.length) hooks.states.push(initial);
    return [hooks.states[i], (v: unknown) => (hooks.states[i] = v)];
  },
}));
vi.mock('../state/store', () => ({ useStore: () => ({ data: hooks.data, update: (fn: (d: BudgetData) => void) => fn(hooks.data as BudgetData) }) }));

type Element = ReactElement<any>;
const elements = (node: ReactNode): Element[] => Children.toArray(node).flatMap(n => (isValidElement<{ children?: ReactNode }>(n) ? [n, ...elements(n.props.children)] : []));

const category = { id: 'cat-alimentation', name: 'Courses', hue: 10 };
let data: BudgetData;
const asking = () => hooks.states[0];
beforeEach(() => {
  data = withDefaultCategories(emptyData());
  Object.assign(hooks, { states: [], next: 0, data });
});

/** Renders the component and returns what the tests look at. */
function render(month = '2027-01', editing = false, saveDraft = (): SavedDraft => 'budget') {
  hooks.next = 0;
  const all = elements(ApplyBudgetAction({ category, month, editing, saveDraft }));
  return {
    title: all.find(e => e.type === 'span')!.props.title as string | undefined,
    button: all.find(e => e.type === 'button')!.props,
    modal: all.find(e => e.type === ConfirmModal)?.props,
    message: all.find(e => e.props.role === 'status')?.props.children as string | undefined,
  };
}

describe('lien « Appliquer aux mois suivants » (spec 0067)', () => {
  it('CA10 : désactivé avec une infobulle sans budget, ou en décembre', () => {
    expect(render()).toMatchObject({ title: 'Saisissez d’abord un budget', button: { disabled: true } });
    setCategoryBudget(data, category.id, '2027-12', '400');
    expect(render('2027-12')).toMatchObject({ title: 'Aucun mois suivant en 2027', button: { disabled: true } });
  });
  it('CA11 et CA12 : le clic ouvre la confirmation sans rien écrire, annuler ne change rien', () => {
    setCategoryBudget(data, category.id, '2027-01', '400');
    render().button.onClick();
    const { modal } = render();
    expect(modal).toMatchObject({ title: 'Appliquer le budget de « Courses »', confirmLabel: 'Appliquer' });
    modal!.onClose();
    expect(render().modal).toBeUndefined();
    expect(data.categoryBudgets).toHaveLength(1);
  });
  it('CA13 : confirmer écrit les budgets et affiche le résultat sur la carte', () => {
    setCategoryBudget(data, category.id, '2027-01', '400');
    render().button.onClick();
    render().modal!.onConfirm();
    expect(data.categoryBudgets).toHaveLength(12);
    expect(render().message).toBe(`✓ Courses : ${money(400)} appliqué à 11 mois (février à décembre 2027)`);
  });
  it('RG9 : « Rien à appliquer » sans confirmation', () => {
    setCategoryBudget(data, category.id, '2027-11', '400');
    setCategoryBudget(data, category.id, '2027-12', '1');
    render('2027-11').button.onClick();
    expect(render('2027-11').message).toBe(NOTHING_TO_APPLY);
    expect(asking()).toBe(false);
  });
  it('saisie en cours invalide : rien n’est appliqué', () => {
    setCategoryBudget(data, category.id, '2027-01', '400');
    const saveDraft = vi.fn((): SavedDraft => 'invalid');
    render('2027-01', true, saveDraft).button.onClick();
    expect(saveDraft).toHaveBeenCalled();
    expect(asking()).toBe(false);
  });
  it('champ ouvert, aucun budget encore enregistré : le lien reste actif, enregistre puis ouvre la confirmation', () => {
    const saveDraft = vi.fn((): SavedDraft => {
      setCategoryBudget(data, category.id, '2027-01', '400');
      return 'budget';
    });
    const { title, button } = render('2027-01', true, saveDraft);
    expect(title).toBeUndefined();
    expect(button.disabled).toBe(false);
    button.onClick();
    expect(saveDraft).toHaveBeenCalled();
    expect(render().modal).toBeDefined();
  });
  it('champ vidé : aucune confirmation, ni maintenant ni à la saisie suivante', () => {
    setCategoryBudget(data, category.id, '2027-01', '400');
    render('2027-01', true, () => {
      setCategoryBudget(data, category.id, '2027-01', '');
      return 'none';
    }).button.onClick();
    expect(asking()).toBe(false);
    setCategoryBudget(data, category.id, '2027-01', '500');
    expect(render().modal).toBeUndefined();
  });
});

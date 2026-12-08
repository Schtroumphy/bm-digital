import { describe, expect, it } from 'vitest';
import { copyBudgetsMessage, copyPreviousMonthBudgets, deleteCategory, renameCategory, setCategoryBudget } from './categories';
import { budgetOf, ofMonthName, planBudgetCopy } from '../domain/categoryBudgets';
import { withDefaultCategories } from '../domain/categories';
import { emptyData } from '../domain/empty';
import type { BudgetData } from '../domain/types';

/* Spec 0054 : saisie des budgets par catégorie. */

const ALI = 'cat-alimentation';
const LOG = 'cat-logement';
const M = '2026-11';
const fresh = (): BudgetData => withDefaultCategories(emptyData());

describe('définir un budget (RG4 à RG6)', () => {
  it('enregistre pour le mois seulement, sans toucher aux autres mois (RG4, CA4)', () => {
    const d = fresh();
    expect(setCategoryBudget(d, ALI, M, '400')).toBeNull();
    setCategoryBudget(d, ALI, '2026-12', '350');
    expect(budgetOf(d, ALI, M)).toBe(400);
    expect(budgetOf(d, ALI, '2026-12')).toBe(350);
    expect(budgetOf(d, ALI, '2027-01')).toBeNull();
  });
  it('remplace le budget existant au lieu d’en ajouter un second (RG1)', () => {
    const d = fresh();
    setCategoryBudget(d, ALI, M, '400');
    setCategoryBudget(d, ALI, M, '450');
    expect(d.categoryBudgets).toEqual([{ categoryId: ALI, month: M, amount: 450 }]);
  });
  it('CA5 : vider le champ supprime le budget', () => {
    const d = fresh();
    setCategoryBudget(d, ALI, M, '400');
    expect(setCategoryBudget(d, ALI, M, '')).toBeNull();
    expect(budgetOf(d, ALI, M)).toBeNull();
    expect(d.categoryBudgets).toBeUndefined();
  });
  it('CA6 : « abc » et « -5 » refusés, valeur précédente conservée', () => {
    const d = fresh();
    setCategoryBudget(d, ALI, M, '400');
    expect(setCategoryBudget(d, ALI, M, 'abc')).toBeTruthy();
    expect(setCategoryBudget(d, ALI, M, '-5')).toBeTruthy();
    expect(budgetOf(d, ALI, M)).toBe(400);
  });
  it('CA6 : « 12,5 » et « 12.5 » donnent 12,50 ; « 0 » est un budget de 0', () => {
    const d = fresh();
    setCategoryBudget(d, ALI, M, '12,5');
    setCategoryBudget(d, LOG, M, '12.5');
    expect(budgetOf(d, ALI, M)).toBe(12.5);
    expect(budgetOf(d, LOG, M)).toBe(12.5);
    setCategoryBudget(d, LOG, M, '0');
    expect(budgetOf(d, LOG, M)).toBe(0);
  });
  it('catégorie inconnue refusée (RG2 : « Sans catégorie » n’a pas d’id)', () => {
    const d = fresh();
    expect(setCategoryBudget(d, 'none', M, '10')).toBe('Catégorie introuvable');
    expect(d.categoryBudgets).toBeUndefined();
  });
});

describe('liens avec le reste', () => {
  it('CA7 : supprimer une catégorie supprime ses budgets, pas ceux des autres (RG10)', () => {
    const d = fresh();
    setCategoryBudget(d, LOG, M, '800');
    setCategoryBudget(d, LOG, '2026-12', '800');
    setCategoryBudget(d, ALI, M, '400');
    expect(deleteCategory(d, LOG)).toBeNull();
    expect(d.categoryBudgets).toEqual([{ categoryId: ALI, month: M, amount: 400 }]);
  });
  it('CA13 : renommer garde les budgets', () => {
    const d = fresh();
    setCategoryBudget(d, ALI, M, '400');
    renameCategory(d, ALI, 'Courses');
    expect(budgetOf(d, ALI, M)).toBe(400);
  });
  it('CA14 : un budget ne touche ni les écritures ni les mois', () => {
    const d = fresh();
    d.transactions.push({ id: 't1', month: M, day: 3, label: 'x', amount: 20, type: 'var', target: 'courses', categoryId: ALI });
    const before = JSON.stringify({ t: d.transactions, m: d.months, a: d.accounts });
    setCategoryBudget(d, ALI, M, '400');
    expect(JSON.stringify({ t: d.transactions, m: d.months, a: d.accounts })).toBe(before);
  });
});

/* Spec 0057 : copie des budgets du mois précédent. */

describe('copier les budgets du mois précédent (spec 0057)', () => {
  const PREV = '2026-10';
  const seeded = () => {
    const d = fresh();
    setCategoryBudget(d, ALI, PREV, '400');
    setCategoryBudget(d, LOG, PREV, '800');
    return d;
  };

  it('CA1 : M reçoit les montants de M−1', () => {
    const d = seeded();
    const r = copyPreviousMonthBudgets(d, M);
    expect(r).toMatchObject({ copied: 2, ignored: 0 });
    expect(budgetOf(d, ALI, M)).toBe(400);
    expect(budgetOf(d, LOG, M)).toBe(800);
    expect(copyBudgetsMessage(r)).toBe('2 budgets copiés depuis octobre 2026');
  });
  it('CA2 : M−1 et les autres mois ne changent pas', () => {
    const d = seeded();
    setCategoryBudget(d, ALI, '2026-12', '1');
    copyPreviousMonthBudgets(d, M);
    expect(budgetOf(d, ALI, PREV)).toBe(400);
    expect(budgetOf(d, LOG, PREV)).toBe(800);
    expect(budgetOf(d, ALI, '2026-12')).toBe(1);
    expect(d.categoryBudgets).toHaveLength(5);
  });
  it('CA3 : un budget de 0 est copié comme 0', () => {
    const d = fresh();
    setCategoryBudget(d, ALI, PREV, '0');
    copyPreviousMonthBudgets(d, M);
    expect(budgetOf(d, ALI, M)).toBe(0);
  });
  it('CA4 : une catégorie sans budget en M−1 reste sans budget', () => {
    const d = seeded();
    copyPreviousMonthBudgets(d, M);
    expect(budgetOf(d, 'cat-sante', M)).toBeNull();
    expect(d.categoryBudgets?.filter(b => b.month === M)).toHaveLength(2);
  });
  it('CA5 : un budget existant en M (même 0) est conservé, les autres sont remplis', () => {
    const d = seeded();
    setCategoryBudget(d, ALI, M, '0');
    const r = copyPreviousMonthBudgets(d, M);
    expect(budgetOf(d, ALI, M)).toBe(0);
    expect(budgetOf(d, LOG, M)).toBe(800);
    expect(r).toMatchObject({ copied: 1, ignored: 1 });
    expect(copyBudgetsMessage(r)).toBe('1 budget copié depuis octobre 2026, 1 ignoré (déjà un budget ce mois-ci)');
  });
  it('CA6 : M−1 sans budget, rien n’est créé', () => {
    const d = fresh();
    const r = copyPreviousMonthBudgets(d, M);
    expect(r).toMatchObject({ copied: 0, sourceCount: 0 });
    expect(d.categoryBudgets).toBeUndefined();
    expect(copyBudgetsMessage(r)).toBe('Aucun budget en octobre 2026');
  });
  it('CA7 : tout est déjà présent en M, rien ne change et « Rien à copier »', () => {
    const d = seeded();
    copyPreviousMonthBudgets(d, M);
    const before = JSON.stringify(d.categoryBudgets);
    const r = copyPreviousMonthBudgets(d, M); // second click
    expect(JSON.stringify(d.categoryBudgets)).toBe(before);
    expect(copyBudgetsMessage(r)).toBe('Rien à copier');
  });
  it('CA8 : en janvier, la source est décembre de l’année précédente', () => {
    const d = fresh();
    setCategoryBudget(d, ALI, '2025-12', '300');
    expect(planBudgetCopy(d, '2026-01').source).toBe('2025-12');
    copyPreviousMonthBudgets(d, '2026-01');
    expect(budgetOf(d, ALI, '2026-01')).toBe(300);
  });
  it('CA9 : écritures, mois et comptes inchangés', () => {
    const d = seeded();
    d.transactions.push({ id: 't1', month: M, day: 3, label: 'x', amount: 20, type: 'var', target: 'courses', categoryId: ALI });
    const before = JSON.stringify({ t: d.transactions, m: d.months, a: d.accounts });
    copyPreviousMonthBudgets(d, M);
    expect(JSON.stringify({ t: d.transactions, m: d.months, a: d.accounts })).toBe(before);
  });
  it('RG8 : un budget orphelin (catégorie supprimée) n’est pas copié', () => {
    const d = seeded();
    d.categoryBudgets!.push({ categoryId: 'cat-disparue', month: PREV, amount: 5 });
    copyPreviousMonthBudgets(d, M);
    expect(budgetOf(d, 'cat-disparue', M)).toBeNull();
  });
  it('libellé du bouton : élision devant une voyelle', () => {
    expect(ofMonthName('2026-10')).toBe('d’octobre');
    expect(ofMonthName('2026-03')).toBe('de mars');
  });
});

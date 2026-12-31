import { describe, expect, it } from 'vitest';
import { applyBudgetToFollowingMonths, copyBudgetsMessage, copyPreviousMonthBudgets, deleteCategory, NOTHING_TO_APPLY, renameCategory, setCategoryBudget, spreadConfirmLines, spreadDoneMessage } from './categories';
import { budgetOf, ofMonthName, planBudgetCopy, planBudgetSpread } from '../domain/categoryBudgets';
import { withDefaultCategories } from '../domain/categories';
import { emptyData } from '../domain/empty';
import { money } from '../domain/format';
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

/* Spec 0067 : appliquer le budget d'une catégorie aux mois suivants. */

describe('appliquer aux mois suivants (spec 0067)', () => {
  const JAN = '2027-01';
  const FEB_TO_DEC = ['02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].map(m => `2027-${m}`);
  const seeded = (amount = '400') => {
    const d = fresh();
    setCategoryBudget(d, ALI, JAN, amount);
    return d;
  };
  const closeMonthOf = (d: BudgetData, m: string) => {
    d.months[m] = { closed: true } as BudgetData['months'][string];
  };
  /** Everything but the budgets of the categories. */
  const rest = (d: BudgetData) => JSON.stringify({ ...d, categoryBudgets: undefined });

  it('CA1 : février à décembre reçoivent 400, pas janvier 2028', () => {
    const d = seeded();
    applyBudgetToFollowingMonths(d, ALI, JAN);
    for (const m of FEB_TO_DEC) expect(budgetOf(d, ALI, m)).toBe(400);
    expect(budgetOf(d, ALI, '2028-01')).toBeNull();
    expect(d.categoryBudgets).toHaveLength(12);
  });
  it('CA2 : les autres catégories, les mois avant M et les autres années sont inchangés', () => {
    const d = fresh();
    setCategoryBudget(d, ALI, '2027-03', '400');
    setCategoryBudget(d, ALI, '2027-01', '100');
    setCategoryBudget(d, ALI, '2028-04', '7');
    setCategoryBudget(d, LOG, '2027-03', '800');
    setCategoryBudget(d, LOG, '2027-05', '900');
    applyBudgetToFollowingMonths(d, ALI, '2027-03');
    expect(budgetOf(d, ALI, '2027-01')).toBe(100);
    expect(budgetOf(d, ALI, '2027-02')).toBeNull();
    expect(budgetOf(d, ALI, '2027-03')).toBe(400);
    expect(budgetOf(d, ALI, '2028-04')).toBe(7);
    expect(d.categoryBudgets?.filter(b => b.categoryId === LOG)).toEqual([
      { categoryId: LOG, month: '2027-03', amount: 800 },
      { categoryId: LOG, month: '2027-05', amount: 900 },
    ]);
  });
  it('CA3 : 450 et 0 déjà saisis sont conservés et comptés', () => {
    const d = seeded();
    setCategoryBudget(d, ALI, '2027-04', '450');
    setCategoryBudget(d, ALI, '2027-06', '0');
    const r = applyBudgetToFollowingMonths(d, ALI, JAN);
    expect(budgetOf(d, ALI, '2027-04')).toBe(450);
    expect(budgetOf(d, ALI, '2027-06')).toBe(0);
    expect(budgetOf(d, ALI, '2027-05')).toBe(400);
    expect(r).toMatchObject({ kept: 2, closed: 0 });
    expect(r.toFill).toHaveLength(9);
  });
  it('CA4 : un mois clôturé sans budget reste sans budget et est compté', () => {
    const d = seeded();
    closeMonthOf(d, '2027-02');
    const r = applyBudgetToFollowingMonths(d, ALI, JAN);
    expect(budgetOf(d, ALI, '2027-02')).toBeNull();
    expect(budgetOf(d, ALI, '2027-03')).toBe(400);
    expect(r).toMatchObject({ kept: 0, closed: 1 });
  });
  it('un mois clôturé qui a déjà un budget est compté une seule fois, comme conservé', () => {
    const d = seeded();
    setCategoryBudget(d, ALI, '2027-02', '50');
    closeMonthOf(d, '2027-02');
    expect(planBudgetSpread(d, ALI, JAN)).toMatchObject({ kept: 1, closed: 0 });
  });
  it('CA5 : un budget de 0 s’applique', () => {
    const d = seeded('0');
    applyBudgetToFollowingMonths(d, ALI, JAN);
    for (const m of FEB_TO_DEC) expect(budgetOf(d, ALI, m)).toBe(0);
  });
  it('CA6 : sans budget sur M, rien n’est écrit', () => {
    const d = fresh();
    const r = applyBudgetToFollowingMonths(d, ALI, JAN);
    expect(r.toFill).toEqual([]);
    expect(d.categoryBudgets).toBeUndefined();
  });
  it('CA7 : en décembre, rien n’est écrit, ni sur l’année suivante', () => {
    const d = fresh();
    setCategoryBudget(d, ALI, '2027-12', '400');
    const r = applyBudgetToFollowingMonths(d, ALI, '2027-12');
    expect(r).toMatchObject({ following: [], toFill: [] });
    expect(d.categoryBudgets).toHaveLength(1);
  });
  it('CA8 : tout est déjà saisi ou clôturé, rien ne change', () => {
    const d = seeded();
    for (const m of FEB_TO_DEC.slice(1)) setCategoryBudget(d, ALI, m, '1');
    closeMonthOf(d, '2027-02');
    const before = JSON.stringify(d);
    const r = applyBudgetToFollowingMonths(d, ALI, JAN);
    expect(r.toFill).toEqual([]);
    expect(JSON.stringify(d)).toBe(before);
    expect(NOTHING_TO_APPLY).toBe('Rien à appliquer : aucun mois suivant à remplir');
  });
  it('CA8 : année clôturée, aucun mois à remplir', () => {
    const d = seeded();
    d.closes[2027] = { closed: true } as BudgetData['closes'][number];
    expect(applyBudgetToFollowingMonths(d, ALI, JAN)).toMatchObject({ toFill: [], closed: 11 });
  });
  it('CA9 : rien d’autre que les budgets de catégorie ne change (réel, soldes, lignes du Budget)', () => {
    const d = seeded();
    d.transactions.push({ id: 't1', month: JAN, day: 3, label: 'x', amount: 20, type: 'var', target: 'courses', categoryId: ALI });
    const before = rest(d);
    applyBudgetToFollowingMonths(d, ALI, JAN);
    expect(rest(d)).toBe(before);
  });
  it('confirmation : montant, nombre de mois, période, mois conservés et clôturés (RG8)', () => {
    const d = seeded();
    expect(spreadConfirmLines(planBudgetSpread(d, ALI, JAN))).toEqual([`${money(400)} sur 11 mois sans budget, de février à décembre 2027.`]);
    setCategoryBudget(d, ALI, '2027-04', '450');
    setCategoryBudget(d, ALI, '2027-05', '450');
    closeMonthOf(d, '2027-02');
    closeMonthOf(d, '2027-03');
    expect(spreadConfirmLines(planBudgetSpread(d, ALI, JAN)).slice(1)).toEqual(['2 mois ont déjà un budget et le conservent.', '2 mois clôturés ne sont pas modifiés.']);
  });
  it('accords au singulier, période d’un seul mois et élision', () => {
    const d = fresh();
    setCategoryBudget(d, ALI, '2027-11', '400');
    const november = planBudgetSpread(d, ALI, '2027-11');
    expect(spreadConfirmLines(november)).toEqual([`${money(400)} sur 1 mois sans budget, en décembre 2027.`]);
    expect(spreadDoneMessage('Courses', november)).toBe(`✓ Courses : ${money(400)} appliqué à 1 mois (en décembre 2027)`);
    setCategoryBudget(d, ALI, '2027-03', '400');
    setCategoryBudget(d, ALI, '2027-05', '1');
    closeMonthOf(d, '2027-04');
    const march = planBudgetSpread(d, ALI, '2027-03');
    expect(spreadConfirmLines(march)[0]).toContain('d’avril à décembre 2027');
    expect(spreadConfirmLines(march)).toContain('1 mois clôturé n’est pas modifié.');
    // November already has its budget from above: from June, it is the only month kept.
    setCategoryBudget(d, ALI, '2027-06', '400');
    expect(spreadConfirmLines(planBudgetSpread(d, ALI, '2027-06'))).toContain('1 mois a déjà un budget et le conserve.');
  });
  it('message de résultat (RG10)', () => {
    expect(spreadDoneMessage('Courses', planBudgetSpread(seeded(), ALI, JAN))).toBe(`✓ Courses : ${money(400)} appliqué à 11 mois (février à décembre 2027)`);
  });
});

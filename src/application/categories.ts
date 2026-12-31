import { categoryUsage, childrenOf, isCategorizableType, nextCategoryHue, parentIdOf, parseCategoryName } from '../domain/categories';
import { money, MONTH_NAMES, parseMonth } from '../domain/format';
import { isYearClosed } from '../domain/ledger';
import { monthInSentence, ofMonthName, parseBudgetInput, planBudgetCopy, planBudgetSpread, type BudgetSpreadPlan } from '../domain/categoryBudgets';
import type { BudgetData, MonthKey } from '../domain/types';

/*
 * Categories of expenses (spec 0046): manage the list and give a category to entries. Every function works on a copy of the data (the store
 * clones it), checks first and changes nothing when it refuses.
 */

/** Adds a category at the end of the list, with the next hue (RG1, RG3). Returns an error message in French, or null when added. */
export function addCategory(d: BudgetData, name: string, id: string): string | null {
  const list = d.categories ?? [];
  const parsed = parseCategoryName(name, list);
  if ('error' in parsed) return parsed.error;
  d.categories = [...list, { id, name: parsed.value, hue: nextCategoryHue(list) }];
  return null;
}

/** Renames a category: id, hue and associations are kept (RG4). Returns an error message, or null when renamed. */
export function renameCategory(d: BudgetData, id: string, name: string): string | null {
  const list = d.categories ?? [];
  if (!list.some(c => c.id === id)) return 'Catégorie introuvable';
  const parsed = parseCategoryName(name, list, id);
  if ('error' in parsed) return parsed.error;
  d.categories = list.map(c => (c.id === id ? { ...c, name: parsed.value } : c));
  return null;
}

/** Sets the emoji of a category ('' = back to the one suggested by its name). Returns an error message, or null when applied. */
export function setCategoryEmoji(d: BudgetData, id: string, emoji: string): string | null {
  const list = d.categories ?? [];
  if (!list.some(c => c.id === id)) return 'Catégorie introuvable';
  d.categories = list.map(c => {
    if (c.id !== id) return c;
    const { emoji: _old, ...rest } = c;
    return emoji ? { ...rest, emoji } : rest;
  });
  return null;
}

/** Why a category that has subcategories can neither be attached (spec 0068, RG2) nor deleted (RG5). */
export const HAS_CHILDREN_MESSAGE = 'A déjà des sous-catégories';

/**
 * Attaches a category to a parent, or detaches it (`parentId` undefined). Only the link changes: ids, entries, import rules and budgets
 * are untouched (spec 0068, RG3), so it is reversible and allowed with closed months. One level only (RG1, RG2).
 * Returns an error message in French, or null when applied.
 */
export function setCategoryParent(d: BudgetData, id: string, parentId: string | undefined): string | null {
  const list = d.categories ?? [];
  if (!list.some(c => c.id === id)) return 'Catégorie introuvable';
  if (parentId !== undefined) {
    const parent = list.find(c => c.id === parentId);
    if (!parent) return 'Catégorie parente introuvable';
    if (parentId === id) return 'Une catégorie ne peut pas être sa propre parente';
    if (childrenOf(list, id).length > 0) return HAS_CHILDREN_MESSAGE;
    if (parentIdOf(parent, list) !== undefined) return 'Une sous-catégorie ne peut pas être parente';
  }
  d.categories = list.map(c => {
    if (c.id !== id) return c;
    const { parentId: _old, ...rest } = c;
    return parentId === undefined ? rest : { ...rest, parentId };
  });
  return null;
}

/** Message shown on the disabled « Supprimer » button of a used category (RG5). */
export const usedMessage = (count: number): string => `Utilisée par ${count} dépense${count > 1 ? 's' : ''}`;

/**
 * Deletes a category that no entry carries, all months together (RG5), and that has no subcategory (spec 0068, RG5). Remembered import
 * rules lose their category (RG14).
 * Returns an error message, or null when deleted.
 */
export function deleteCategory(d: BudgetData, id: string): string | null {
  const list = d.categories ?? [];
  if (!list.some(c => c.id === id)) return 'Catégorie introuvable';
  if (childrenOf(list, id).length > 0) return HAS_CHILDREN_MESSAGE;
  const used = categoryUsage(d, id);
  if (used > 0) return usedMessage(used);
  d.categories = list.filter(c => c.id !== id);
  // Its budgets go with it (spec 0054, RG10).
  if (d.categoryBudgets) {
    d.categoryBudgets = d.categoryBudgets.filter(b => b.categoryId !== id);
    if (d.categoryBudgets.length === 0) delete d.categoryBudgets;
  }
  if (d.importRules) d.importRules = d.importRules.map(r => {
    if (r.categoryId !== id) return r;
    const { categoryId: _removed, ...rest } = r;
    return rest;
  });
  return null;
}

/** Why a category change was refused: unknown entry or category, type that cannot carry one (RG7), closed year (spec 0066, RG2). */
export type CategoryRefusal = 'unknown' | 'type' | 'locked';

/**
 * Gives an entry a category, or removes it (`categoryId` undefined = « Sans catégorie »). Only `var`, `env`, `fix` and `epd` entries can carry
 * one (RG7). A closed month accepts it (spec 0066, RG1): a category changes no figure. A closed year refuses it (RG2). Returns null when
 * applied, the reason otherwise.
 */
export function setTransactionCategory(d: BudgetData, transactionId: string, categoryId: string | undefined): CategoryRefusal | null {
  const t = d.transactions.find(x => x.id === transactionId);
  if (!t) return 'unknown';
  if (categoryId !== undefined && !(d.categories ?? []).some(c => c.id === categoryId)) return 'unknown';
  if (!isCategorizableType(t.type)) return 'type';
  if (isYearClosed(d, parseMonth(t.month).year)) return 'locked';
  if (categoryId === undefined) delete t.categoryId;
  else t.categoryId = categoryId;
  return null;
}

/** Result of a grouped classification: how many entries changed, how many were left aside (RG12). */
export interface GroupedCategoryResult {
  changed: number;
  ignored: number;
}

/** Applies a category to a selection of entries in one go; entries that cannot take it (type, closed year) are counted as ignored (RG12). */
export function setCategoryOnSelection(d: BudgetData, ids: string[], categoryId: string | undefined): GroupedCategoryResult {
  let changed = 0;
  for (const id of ids) if (setTransactionCategory(d, id, categoryId) === null) changed += 1;
  return { changed, ignored: ids.length - changed };
}

/** Message of a grouped classification (RG12). */
export function groupedMessage(r: GroupedCategoryResult): string {
  const done = `${r.changed} écriture${r.changed > 1 ? 's' : ''} classée${r.changed > 1 ? 's' : ''}`;
  return r.ignored > 0 ? `${done}, ${r.ignored} ignorée${r.ignored > 1 ? 's' : ''} (type non catégorisable)` : done;
}

/**
 * Sets the budget of a category for a month from what the user typed (spec 0054, RG4 to RG6): empty removes it, a number >= 0 (comma or point)
 * is rounded to the cent, anything else is refused and nothing changes. Only that (category, month) is touched. The budget is indicative, so a
 * closed month does not refuse it. Returns an error message in French, or null when applied.
 */
export function setCategoryBudget(d: BudgetData, categoryId: string, month: MonthKey, text: string): string | null {
  if (!(d.categories ?? []).some(c => c.id === categoryId)) return 'Catégorie introuvable';
  const parsed = parseBudgetInput(text);
  if ('error' in parsed) return parsed.error;
  const others = (d.categoryBudgets ?? []).filter(b => !(b.categoryId === categoryId && b.month === month));
  const next = parsed.value === null ? others : [...others, { categoryId, month, amount: parsed.value }];
  if (next.length > 0) d.categoryBudgets = next;
  else delete d.categoryBudgets;
  return null;
}

/** What the copy of the budgets did (spec 0057). */
export interface BudgetCopyResult {
  source: MonthKey;
  copied: number;
  ignored: number;
  /** Budgets of the source month (0 = nothing to copy from, RG5). */
  sourceCount: number;
}

/**
 * Copies into `month` the budgets of the previous month (spec 0057, RG1 to RG4): only categories with a budget there (0 included) and none in
 * `month`, amounts as they are. Existing budgets and every other month stay untouched.
 */
export function copyPreviousMonthBudgets(d: BudgetData, month: MonthKey): BudgetCopyResult {
  const plan = planBudgetCopy(d, month);
  if (plan.toCopy.length > 0) d.categoryBudgets = [...(d.categoryBudgets ?? []), ...plan.toCopy];
  return { source: plan.source, copied: plan.toCopy.length, ignored: plan.ignored, sourceCount: plan.sourceCount };
}

/** Message shown after the copy (RG6, RG7). */
export function copyBudgetsMessage(r: BudgetCopyResult): string {
  if (r.copied === 0) return r.sourceCount === 0 ? `Aucun budget en ${monthInSentence(r.source)}` : 'Rien à copier';
  const done = `${r.copied} budget${r.copied > 1 ? 's' : ''} copié${r.copied > 1 ? 's' : ''} depuis ${monthInSentence(r.source)}`;
  return r.ignored > 0 ? `${done}, ${r.ignored} ignoré${r.ignored > 1 ? 's' : ''} (déjà un budget ce mois-ci)` : done;
}

/**
 * Writes the budget of `month` into the following months of its year (spec 0067, RG1 to RG5): only those without a budget for the category and
 * not closed. Nothing is written when `month` has no budget or is December. Returns what was done.
 */
export function applyBudgetToFollowingMonths(d: BudgetData, categoryId: string, month: MonthKey): BudgetSpreadPlan {
  const plan = planBudgetSpread(d, categoryId, month);
  const { amount, toFill } = plan;
  if (amount !== null && toFill.length > 0) d.categoryBudgets = [...(d.categoryBudgets ?? []), ...toFill.map(m => ({ categoryId, month: m, amount }))];
  return plan;
}

/** Message shown instead of the confirmation when there is no month to fill (spec 0067, RG9). */
export const NOTHING_TO_APPLY = 'Rien à appliquer : aucun mois suivant à remplir';

/** « de février à décembre 2027 », or « en décembre 2027 » when a single month follows. */
function spreadPeriod({ following }: BudgetSpreadPlan): string {
  const first = following[0];
  const last = following[following.length - 1];
  return first === last ? `en ${monthInSentence(last)}` : `${ofMonthName(first)} à ${monthInSentence(last)}`;
}

/** Lines of the confirmation (RG8): amount, months to fill and period, then the months kept and closed if any. */
export function spreadConfirmLines(plan: BudgetSpreadPlan): string[] {
  const { toFill, kept, closed } = plan;
  const lines = [`${money(plan.amount ?? 0)} sur ${toFill.length} mois sans budget, ${spreadPeriod(plan)}.`];
  if (kept > 0) lines.push(kept > 1 ? `${kept} mois ont déjà un budget et le conservent.` : '1 mois a déjà un budget et le conserve.');
  if (closed > 0) lines.push(closed > 1 ? `${closed} mois clôturés ne sont pas modifiés.` : '1 mois clôturé n’est pas modifié.');
  return lines;
}

/** Message shown once applied (RG10): « Courses : 400,00 € appliqué à 9 mois (février à décembre 2027) ». */
export function spreadDoneMessage(categoryName: string, plan: BudgetSpreadPlan): string {
  const { following } = plan;
  const period = following.length > 1 ? `${MONTH_NAMES[parseMonth(following[0]).month]} à ${monthInSentence(following[following.length - 1])}` : spreadPeriod(plan);
  return `✓ ${categoryName} : ${money(plan.amount ?? 0)} appliqué à ${plan.toFill.length} mois (${period})`;
}

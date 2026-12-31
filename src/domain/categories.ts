import { round2 } from './format';
import { isTransactionInBudget } from './bank';
import type { BudgetData, Category, MonthKey, Transaction, TxType } from './types';

/*
 * Categories of expenses (spec 0046). Pure functions: the rules of the names, the default list, the usage count and the breakdown of a month.
 * Not to be mixed up with `Transaction.category`, the free text of the bank file (spec 0013, RG37), which these functions never read.
 */

export const CATEGORY_NAME_MAX = 40;

/** The expense types that can carry a category (RG7). `epa`, `rev`, `envin`, `accin` cannot. */
export const CATEGORIZABLE_TYPES: readonly TxType[] = ['var', 'env', 'fix', 'epd'];
export const isCategorizableType = (type: TxType): boolean => CATEGORIZABLE_TYPES.includes(type);

/** Default list, created once when the data have no list yet (RG2). */
export const DEFAULT_CATEGORY_NAMES = ['Alimentation', 'Logement', 'Transport', 'Loisirs', 'Santé', 'Abonnements', 'Autres'] as const;

/** Emoji of each default category (and of a few usual names); used when a category has none of its own. */
const SUGGESTED_EMOJI: [string, string][] = [
  ['alimentation', '🛒'], ['courses', '🛒'], ['restaurant', '🍽️'], ['logement', '🏠'], ['loyer', '🏠'], ['transport', '🚗'], ['loisirs', '🎮'], ['sorties', '🎉'],
  ['sante', '🩺'], ['abonnements', '🔁'], ['vetements', '👕'], ['cadeaux', '🎁'], ['voyages', '✈️'], ['vacances', '🏖️'], ['education', '🎓'], ['animaux', '🐾'],
  ['impots', '🧾'], ['assurances', '🛡️'], ['energie', '💡'], ['enfants', '🧸'], ['sport', '🏃'], ['snack', '🍿'], ['repas', '🍽️'], ['shopping', '🛍️'], ['mode', '👕'], ['pret', '🏦'], ['credit', '🏦'], ['autres', '📦'],
];

/** Emoji of a category: its own, else the one suggested by its name (accents and case ignored), else none (''). */
export function categoryEmoji(c: Pick<Category, 'name' | 'emoji'>): string {
  if (c.emoji) return c.emoji;
  const key = normalizeCategoryName(c.name);
  const words = key.split(/\s+/);
  return SUGGESTED_EMOJI.find(([name]) => words.some(w => w === name || w === `${name}s`))?.[1] ?? '';
}

/** Name preceded by its emoji, for a list of options or a legend. */
export const categoryLabel = (c: Pick<Category, 'name' | 'emoji'>): string => [categoryEmoji(c), c.name].filter(Boolean).join(' ');

/** Emojis offered when choosing one for a category. */
export const EMOJI_CHOICES: readonly string[] = [
  '🛒', '🍽️', '☕', '🏠', '💡', '🚗', '🚌', '⛽', '🎮', '🎉', '🎬', '📚', '🩺', '💊', '🔁', '📱', '👕', '🎁', '✈️', '🏖️', '🎓', '🐾', '🧾', '🛡️',
  '🧸', '🏃', '💇', '🔧', '🛋️', '💰', '🏦', '📦', '🧡', '💙', '💛', '👩🏿',
];

/*
 * Subcategories (spec 0068): one level only. The link is `Category.parentId`; entries, rules and budgets keep their own category id.
 */

/**
 * The parent that really applies to a category, or undefined (first level). A parent that is unknown, the category itself, or itself
 * attached to another one is ignored (spec 0068, RG2, RG6): data that break the rules can never hide a category.
 */
export function parentIdOf(c: Category, categories: Category[]): string | undefined {
  const parent = categories.find(p => p.id === c.parentId);
  if (!parent || parent.id === c.id) return undefined;
  const grandParent = categories.find(p => p.id === parent.parentId);
  return grandParent && grandParent.id !== parent.id ? undefined : parent.id;
}

/** Subcategories of a category, in the order of the list. */
export const childrenOf = (categories: Category[], id: string): Category[] => categories.filter(c => parentIdOf(c, categories) === id);

/** Label of the expenses classed on a parent itself, inside its group (spec 0068). */
export const DIRECT_LABEL = 'Non détaillé';

/** Ids a filter on a category covers (spec 0069, RG4 to RG6): the category and its subcategories, or itself alone with `directOnly` (« Non détaillé »). */
export const categoryFilterIds = (categories: Category[], id: string, directOnly = false): Set<string> =>
  new Set([id, ...(directOnly ? [] : childrenOf(categories, id).map(c => c.id))]);

/** The list for the drop-downs and « Gérer » (spec 0068, RG12): each first-level category followed by its subcategories. */
export function orderedCategories(categories: Category[]): { category: Category; isChild: boolean }[] {
  return categories
    .filter(c => parentIdOf(c, categories) === undefined)
    .flatMap(c => [{ category: c, isChild: false }, ...childrenOf(categories, c.id).map(child => ({ category: child, isChild: true }))]);
}

/** Name compared without case, accents and outer spaces (RG1). */
export const normalizeCategoryName = (name: string): string =>
  name.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/** Golden angle: two categories created one after the other are far apart on the colour wheel (RG3). */
const HUE_STEP = 137;
const HUE_START = 28;

/** Hue given to the category that follows the last one of the list; never edited afterwards (RG3). */
export const nextCategoryHue = (categories: Category[]): number =>
  categories.length === 0 ? HUE_START : (categories[categories.length - 1].hue + HUE_STEP) % 360;

/** Trimmed name, or a message in French when it is empty, too long or already used by another category (RG1). `exceptId` = the category being renamed. */
export function parseCategoryName(text: string, categories: Category[], exceptId?: string): { value: string } | { error: string } {
  const name = text.trim();
  if (!name) return { error: 'Saisissez un nom' };
  if (name.length > CATEGORY_NAME_MAX) return { error: `${CATEGORY_NAME_MAX} caractères maximum` };
  const key = normalizeCategoryName(name);
  if (categories.some(c => c.id !== exceptId && normalizeCategoryName(c.name) === key)) return { error: 'Cette catégorie existe déjà' };
  return { value: name };
}

/** The default list, with fixed ids (so a second run produces the same categories) and spread hues. */
export function defaultCategories(): Category[] {
  const list: Category[] = [];
  DEFAULT_CATEGORY_NAMES.forEach(name => {
    list.push({ id: `cat-${normalizeCategoryName(name)}`, name, hue: nextCategoryHue(list), emoji: categoryEmoji({ name }) });
  });
  return list;
}

/**
 * Gives the data their default list when they have none yet (RG2). A list the user emptied is `[]`, not absent: it is left alone.
 * Pure: the data given are returned untouched when there is nothing to do.
 */
export function withDefaultCategories(d: BudgetData): BudgetData {
  return d.categories === undefined ? { ...d, categories: defaultCategories() } : d;
}

/**
 * Filter « Sans catégorie » (RG26): an entry that COULD carry a category (RG7) and has none, or whose category no longer exists.
 * Entries that cannot carry one (revenues, `envin`, `accin`, `epa`) are never « sans catégorie ».
 */
export const isUncategorized = (d: BudgetData, t: Pick<Transaction, 'type' | 'categoryId'>): boolean =>
  isCategorizableType(t.type) && (t.categoryId === undefined || !(d.categories ?? []).some(c => c.id === t.categoryId));

/** Number of entries carrying the category, all months together, closed ones included (RG5, RG21). */
export const categoryUsage = (d: BudgetData, id: string): number => d.transactions.filter(t => t.categoryId === id).length;

export interface CategoryShare {
  /** Null = the « Sans catégorie » row. */
  category: Category | null;
  amount: number;
  /** Percent of the month's total, unrounded. */
  share: number;
  count: number;
  /** « Non détaillé » (spec 0068): the entries classed on the parent itself, listed inside its group. `category` is then the parent. */
  direct?: boolean;
  /** Detail of a group (spec 0068): all its subcategories, even at 0, then « Non détaillé ». Absent = no subcategory. */
  children?: CategoryShare[];
}

export interface CategoryBreakdown {
  /** Total of the month's counted expenses, categorised or not. */
  total: number;
  /** Counted expenses with no category (RG19). */
  uncategorizedCount: number;
  /** First-level categories with at least one expense (their subcategories included), by decreasing amount then alphabetical order (RG18). */
  rows: CategoryShare[];
  /** « Sans catégorie », shown last; null when it holds nothing. */
  none: CategoryShare | null;
}

/** Whether an entry enters the breakdown: a categorisable type, attached to the month, inside the budget (RG16, RG17). */
const counted = (d: BudgetData, t: Transaction, month: MonthKey): boolean => t.month === month && isCategorizableType(t.type) && isTransactionInBudget(d, t);

/**
 * Breakdown of a month by category (RG16 to RG19). The month is the budget month of the entry (`month`, not the bank date). An entry of a
 * month with no expenses (future, not initialised) gives an empty breakdown. An `envin` entry is never counted and carries no category.
 * An entry whose category no longer exists counts as « Sans catégorie ». A parent adds up its own entries and those of its
 * subcategories (spec 0068, RG7); each entry is counted once in the total (RG8).
 */
export function categoryBreakdown(d: BudgetData, month: MonthKey): CategoryBreakdown {
  const categories = d.categories ?? [];
  const known = new Set(categories.map(c => c.id));
  const sums = new Map<string, { amount: number; count: number }>();
  let noneAmount = 0;
  let noneCount = 0;
  let total = 0;
  for (const t of d.transactions) {
    if (!counted(d, t, month)) continue;
    total += t.amount;
    if (t.categoryId !== undefined && known.has(t.categoryId)) {
      const s = sums.get(t.categoryId) ?? { amount: 0, count: 0 };
      sums.set(t.categoryId, { amount: s.amount + t.amount, count: s.count + 1 });
    } else {
      noneAmount += t.amount;
      noneCount += 1;
    }
  }
  total = round2(total);
  const share = (amount: number) => (total > 0 ? (amount / total) * 100 : 0);
  const line = (category: Category, amount: number, count: number): CategoryShare => ({ category, amount: round2(amount), share: share(round2(amount)), count });
  const byAmount = (a: CategoryShare, b: CategoryShare) => b.amount - a.amount || a.category!.name.localeCompare(b.category!.name, 'fr');
  const rows: CategoryShare[] = categories
    .filter(c => parentIdOf(c, categories) === undefined)
    .flatMap(c => {
      const own = sums.get(c.id);
      // Every subcategory is listed, at 0 too; the group itself appears only when something was spent in it.
      const subs = childrenOf(categories, c.id);
      if (!own && !subs.some(child => sums.has(child.id))) return [];
      const children = subs.map(child => line(child, sums.get(child.id)?.amount ?? 0, sums.get(child.id)?.count ?? 0)).sort(byAmount);
      const row = line(c, children.reduce((sum, x) => sum + x.amount, own?.amount ?? 0), children.reduce((sum, x) => sum + x.count, own?.count ?? 0));
      if (children.length === 0) return [row];
      return [{ ...row, children: own ? [...children, { ...line(c, own.amount, own.count), direct: true }] : children }];
    })
    .sort(byAmount);
  const amount = round2(noneAmount);
  return { total, uncategorizedCount: noneCount, rows, none: noneCount > 0 ? { category: null, amount, share: share(amount), count: noneCount } : null };
}

/**
 * Amount of a category in a breakdown: a first-level category with its whole group, a subcategory alone; `direct` = only the entries
 * classed on the category itself. 0 when it has nothing that month. `id` null = « Sans catégorie ».
 */
export function amountOf(b: CategoryBreakdown, id: string | null, direct = false): number {
  if (id === null) return b.none?.amount ?? 0;
  for (const row of b.rows) {
    if (row.category!.id === id) {
      if (!direct) return row.amount;
      // No subcategory: the whole row is direct. A group without « Non détaillé » has nothing direct.
      return row.children ? (row.children.find(x => x.direct)?.amount ?? 0) : row.amount;
    }
    const child = row.children?.find(x => !x.direct && x.category!.id === id);
    if (child) return child.amount;
  }
  return 0;
}

export interface PieSlice {
  /** Category id, or `none` for « Sans catégorie ». */
  id: string;
  name: string;
  amount: number;
  /** Percent of the month's total. */
  share: number;
  /** Hue of the category; null = the grey « Sans catégorie » slice. */
  hue: number | null;
  /** Start and end of the slice as a fraction of the circle, from 0 (top) to 1, clockwise. */
  from: number;
  to: number;
}

/**
 * Slices of the pie of a month's breakdown (spec 0046, RG25): the same rows as the list (categories by decreasing amount, « Sans catégorie » last,
 * categories at 0 left out). Empty when the month has no expenses.
 */
export function pieSlices(b: CategoryBreakdown): PieSlice[] {
  if (b.total <= 0) return [];
  let cursor = 0;
  return [...b.rows, ...(b.none ? [b.none] : [])]
    .filter(r => r.amount > 0)
    .map(r => {
      const from = cursor;
      cursor += r.amount / b.total;
      return { id: r.category?.id ?? 'none', name: r.category?.name ?? 'Sans catégorie', amount: r.amount, share: r.share, hue: r.category?.hue ?? null, from, to: Math.min(cursor, 1) };
    });
}

/** An entry of the detail of a category (RG28): what the unfolded row lists. */
export interface CategoryEntry {
  id: string;
  /** Real date `YYYY-MM-DD`: the bank date when there is one, else the day in the budget month. */
  date: string;
  label: string;
  amount: number;
}

/**
 * Entries behind one row of the breakdown (RG28): those `categoryBreakdown` counted for that category in that month, newest first.
 * `categoryId` null = the « Sans catégorie » row (no category, or one that no longer exists). Same selection as the breakdown, so the
 * amounts always add up to the row: `envin` never, nothing out of the budget or assigned, budget month. For a parent (spec 0068), these
 * are its direct entries only (« Non détaillé »); those of its subcategories are listed under each of them.
 */
export function categoryEntries(d: BudgetData, month: MonthKey, categoryId: string | null): CategoryEntry[] {
  const known = new Set((d.categories ?? []).map(c => c.id));
  return d.transactions
    .filter(t => counted(d, t, month))
    .filter(t => (categoryId === null ? t.categoryId === undefined || !known.has(t.categoryId) : t.categoryId === categoryId))
    .map(t => ({ id: t.id, date: t.bankDate ?? `${t.month}-${String(t.day).padStart(2, '0')}`, label: t.label, amount: t.amount }))
    .sort((a, b) => b.date.localeCompare(a.date) || a.label.localeCompare(b.label, 'fr'));
}

export interface CategoryYearRow {
  /** Null = the « Sans catégorie » row. */
  category: Category | null;
  /** Amount of each of the 12 months; null when the month is not initialised (no figure to show). */
  values: (number | null)[];
  total: number;
  /** Mean over the months that have a figure; null when none. */
  average: number | null;
  /** « Non détaillé » (spec 0068): direct expenses of a parent, inside its group. */
  direct?: boolean;
  /** Detail of a group (spec 0068): all its subcategories, even at 0, then « Non détaillé ». Absent = no subcategory. */
  children?: CategoryYearRow[];
}

/**
 * Expenses of a year by category: one row per first-level category in the order of the categories list (with the detail of its
 * subcategories, spec 0068), « Sans catégorie » last, the rows with nothing all year left out. Each month is the `categoryBreakdown`
 * of that month, so the figures match the monthly screen.
 */
export function categoryYear(d: BudgetData, year: number): { rows: CategoryYearRow[]; totals: (number | null)[]; total: number; average: number | null } {
  const categories = d.categories ?? [];
  const keys = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}` as MonthKey);
  const live = keys.map(k => !!d.months[k]?.initialized);
  const breakdowns = keys.map((k, i) => (live[i] ? categoryBreakdown(d, k) : null));
  const summarise = (category: Category | null, values: (number | null)[]): CategoryYearRow => {
    const vs = values.filter((v): v is number => v !== null);
    const total = round2(vs.reduce((a, b) => a + b, 0));
    return { category, values, total, average: vs.length ? round2(total / vs.length) : null };
  };
  const build = (category: Category | null, direct = false): CategoryYearRow =>
    summarise(category, breakdowns.map(b => (b === null ? null : amountOf(b, category?.id ?? null, direct))));
  const group = (category: Category): CategoryYearRow => {
    const row = build(category);
    const children = childrenOf(categories, category.id).map(c => build(c));
    if (children.length === 0) return row;
    const direct = { ...build(category, true), direct: true };
    return { ...row, children: direct.total !== 0 ? [...children, direct] : children };
  };
  const rows = [...categories.filter(c => parentIdOf(c, categories) === undefined).map(group), build(null)].filter(r => r.total !== 0);
  const totals = breakdowns.map(b => (b === null ? null : b.total));
  const all = summarise(null, totals);
  return { rows, totals, total: all.total, average: all.average };
}

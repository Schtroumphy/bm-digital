import { accountIdOf, canLinkAccount, CASH_ACCOUNT_ID, fixedTransactionAccountId, isEnvelopeAccount, isKindFixed, isSavingsWithdrawalAllowed, kindOf, mainAccount, nextBankHue } from '../domain/bank';
import { currentMonthKey } from '../domain/format';
import { isMonthLocked } from '../domain/ledger';
import { isCarryingBlock, isLineCarried } from '../domain/lineExpenses';
import type { AccountKind, BudgetData, MonthKey } from '../domain/types';

/*
 * Use cases on bank accounts. Each one changes the data it is given and
 * returns false (changing nothing) when a rule forbids it.
 */

const find = (d: BudgetData, id: string) => d.accounts.find(a => a.id === id);

/** Adds an account: next palette colour, opening month = first month of the budget (RG6, RG7, RG16bis). */
export function addBankAccount(d: BudgetData, id: string, name = 'Nouveau compte', kind: AccountKind = 'courant') {
  d.accounts.push({
    id,
    name,
    hue: nextBankHue(d.accounts),
    isDefault: false,
    openingBalance: 0,
    openingMonth: d.firstMonth ?? currentMonthKey(),
    inBudget: true,
    archived: false,
    kind,
  });
}

/**
 * The kind is chosen at the creation (default `courant`, RG23) and can be changed. Refused for the main account and « Espèces »
 * (spec 0010, RG2) and for the account of an envelope; `enveloppe` itself is never chosen by hand (spec 0011, RG3). Changes no balance (RG4).
 */
export function setBankAccountKind(d: BudgetData, id: string, kind: AccountKind): boolean {
  const a = find(d, id);
  if (!a || isKindFixed(a) || kind === 'enveloppe') return false;
  a.kind = kind;
  return true;
}

/** An empty name is refused, and so is the account of an envelope: its name follows the envelope (spec 0011, RG3). */
export function renameBankAccount(d: BudgetData, id: string, name: string): boolean {
  const a = find(d, id);
  if (!a || isEnvelopeAccount(a) || !name.trim()) return false;
  a.name = name.trim();
  return true;
}

export function setBankAccountHue(d: BudgetData, id: string, hue: number) {
  const a = find(d, id);
  if (a) a.hue = hue;
}

/**
 * Sets the emoji of a savings account; an empty value removes it (spec 0062, RG13, RG14). Refused for any other kind of account: an emoji chosen
 * before the kind changed stays as it is (RG20).
 */
export function setBankAccountEmoji(d: BudgetData, id: string, emoji: string): boolean {
  const a = find(d, id);
  if (!a || kindOf(a) !== 'epargne') return false;
  if (emoji) a.emoji = emoji;
  else delete a.emoji;
  return true;
}

/**
 * Makes an account the main one (RG2). Operations that had no account were
 * on the old main account: they are pinned to it first, so they stay there.
 */
export function setMainBankAccount(d: BudgetData, id: string): boolean {
  const next = find(d, id);
  if (!next || next.archived || isEnvelopeAccount(next)) return false;
  const old = mainAccount(d);
  if (old.id === id) return true;
  for (const l of d.template.lines) l.accountId ??= old.id;
  for (const md of Object.values(d.months)) for (const l of md.lines) l.accountId ??= old.id;
  for (const t of d.transactions) t.accountId ??= old.id;
  for (const a of d.accounts) a.isDefault = a.id === id;
  return true;
}

/**
 * Changes « Compte dans le budget du mois ». The budget figures follow it on the fly; the actual of the
 * variable lines does not depend on it (spec 0008, RG3).
 */
export function setBankAccountInBudget(d: BudgetData, id: string, inBudget: boolean) {
  const a = find(d, id);
  // The account of an envelope is always in the budget (spec 0011, RG4).
  if (!a || isEnvelopeAccount(a)) return;
  a.inBudget = inBudget;
}

/** Marks or unmarks an account as joint: it is then left out of the « Disponible sur les comptes courants » total. */
export function setBankAccountJoint(d: BudgetData, id: string, joint: boolean) {
  const a = find(d, id);
  if (!a || isEnvelopeAccount(a)) return;
  if (joint) a.joint = true;
  else delete a.joint;
}

/** Marks or unmarks an account as favourite: it is then listed in the « Favoris » tab of the accounts screen. */
export function setBankAccountFavorite(d: BudgetData, id: string, favorite: boolean) {
  const a = find(d, id);
  if (!a) return;
  if (favorite) a.favorite = true;
  else delete a.favorite;
}

/** Sets the opening balance and/or month. Entering a balance, even 0, confirms it (RG29). */
export function setBankAccountOpening(d: BudgetData, id: string, patch: { balance?: number; month?: MonthKey }) {
  const a = find(d, id);
  if (!a) return;
  if (patch.balance !== undefined) a.openingBalance = patch.balance;
  if (patch.month !== undefined) a.openingMonth = patch.month;
  a.openingConfirmed = true;
}

/**
 * Why an account cannot be archived, or null when it can (RG3, RG4). The account of an envelope is archived with its
 * envelope, not on its own (spec 0011, RG22).
 */
export function archiveBlocker(d: BudgetData, id: string): 'main' | 'cash' | 'envelope' | null {
  if (id === CASH_ACCOUNT_ID) return 'cash';
  if (d.envelopes.some(e => e.accountId === id)) return 'envelope';
  return find(d, id)?.isDefault ? 'main' : null;
}

/** Archives an account: hidden from the input lists, history kept (RG5). The UI warns first when its balance is not 0. */
export function archiveBankAccount(d: BudgetData, id: string): boolean {
  const a = find(d, id);
  if (!a || archiveBlocker(d, id)) return false;
  a.archived = true;
  return true;
}

/** An envelope's account that was archived with its envelope stays archived (spec 0011, RG23). */
export function unarchiveBankAccount(d: BudgetData, id: string) {
  const a = find(d, id);
  if (a && !isEnvelopeAccount(a)) a.archived = false;
}

/** Marks the opening balance of the main account as seen, which hides the reminder banner. The reserved, hidden « Espèces » account has none (spec 0037, RG21). */
export function confirmOpeningBalances(d: BudgetData) {
  for (const a of d.accounts) if (a.isDefault) a.openingConfirmed = true;
}

/** True while the reminder banner is due: main account at 0 and never confirmed (RG29). */
export const needsOpeningBalances = (d: BudgetData): boolean =>
  d.accounts.some(a => a.isDefault && a.openingBalance === 0 && !a.openingConfirmed);

/**
 * Moves a budget line to another account. The line keeps it in the months created from it later.
 * A savings/investment line cannot be paid from its own dedicated account (spec 0007, RG2).
 */
export function setLineAccount(d: BudgetData, m: MonthKey, key: string, accountId: string): boolean {
  if (isMonthLocked(d, m)) return false;
  const l = d.months[m]?.lines.find(x => x.key === key);
  if (!l || (l.linkedAccountId && l.linkedAccountId === accountId)) return false;
  // The expenses of a fixed/credit line stay on its account (spec 0014, RG2): see `CARRIED_ACCOUNT_REFUSAL`.
  if (isCarryingBlock(l.block) && isLineCarried(d, m, key) && accountIdOf(d, l.accountId) !== accountId) return false;
  // The account of an envelope is never the account of a line (spec 0011, RG2).
  const target = find(d, accountId);
  if (target && isEnvelopeAccount(target)) return false;
  l.accountId = accountId;
  return true;
}

/**
 * Ties a savings/investment line to the bank account that receives its payments, or removes the tie with
 * `undefined` (spec 0007, RG1 to RG5). Applies to the month and to the budget model. Refused (false) on a
 * locked month, an unknown line, a line that is not epa/inv, or an account that is unknown, archived or the line's source.
 */
export function setLineLinkedAccount(d: BudgetData, m: MonthKey, key: string, accountId: string | undefined): boolean {
  if (isMonthLocked(d, m)) return false;
  const l = d.months[m]?.lines.find(x => x.key === key);
  if (!l || (l.block !== 'epa' && l.block !== 'inv')) return false;
  if (accountId !== undefined && !canLinkAccount(d, l, accountId)) return false;
  const apply = (line: { linkedAccountId?: string }) => {
    if (accountId === undefined) delete line.linkedAccountId;
    else line.linkedAccountId = accountId;
  };
  apply(l);
  const model = d.template.lines.find(x => x.key === key);
  if (model) apply(model);
  return true;
}

/**
 * Changes the account of a transaction; the actual of a variable line does not change (spec 0008, RG2). Refused for the
 * account of an envelope, and for an expense whose account is frozen: an envelope expense once the envelope has its account, a variable
 * expense on a line with an assigned account (spec 0011, RG2, RG10; spec 0006 amended).
 */
export function setTransactionAccount(d: BudgetData, id: string, accountId: string): boolean {
  const t = d.transactions.find(x => x.id === id);
  if (!t || isMonthLocked(d, t.month) || !isSavingsWithdrawalAllowed(d, { ...t, accountId })) return false;
  const target = find(d, accountId);
  if (target && isEnvelopeAccount(target)) return false;
  const fixed = fixedTransactionAccountId(d, t);
  if (fixed && fixed !== accountId) return false;
  t.accountId = accountId;
  return true;
}

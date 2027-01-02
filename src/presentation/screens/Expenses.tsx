import { activeEnvelopes, archivedEnvelopeOfAccount } from '../../domain/envelopeArchive';
import { Fragment, useEffect, useState } from 'react';
import { AccountDot, AccountPicker } from '../components/AccountPicker';
import { AssignPicker, OFF_BUDGET_CHOICE } from '../components/AssignPicker';
import { CategorySelect, LOCKED_HINT } from '../components/CategorySelect';
import { AnnotationInput } from '../components/AnnotationInput';
import { EntryDate } from '../components/EntryDate';
import { ConfirmModal } from '../components/ConfirmModal';
import { Icon } from '../components/Icon';
import { Menu } from '../components/Menu';
import { SavingsFundedCell } from '../components/SavingsFundedCell';
import { MovementGap, MovementLines } from '../components/MovementLines';
import { GOOD, HUE, tone } from '../components/tone';
import { deleteTransaction, deleteTransactions, transactionsCsv, updateTransaction, setTransactionFlag } from '../../application/actions';
import { setCategoryOnSelection, setTransactionCategory, groupedMessage } from '../../application/categories';
import { categoryFilterIds, categoryLabel, DIRECT_LABEL, isCategorizableType, orderedCategories, parentIdOf, isUncategorized } from '../../domain/categories';
import { addManualTransaction, addManualTransfer } from '../../application/manualEntry';
import type { StatementSource } from '../../application/ports';
import { ImportWizard } from './ImportWizard';
import { bankDateOf, expenseLineBlocker, isExpenseLineBlock } from '../../domain/lineExpenses';
import { attachableItems, creationDefaultItem, editedTargets, targetValue, transferItems } from '../../domain/transfers';
import { amountForLines, budgetGap, budgetOf, isManualMovement, linkedLines, proposableLines } from '../../domain/movementLines';
import { savingsLineEntries } from '../../domain/lineActuals';
import { lineKeysOf, targetsOf } from '../../domain/movementTargets';
import { deleteAccountMovement, unlinkMovementFace, updateAccountMovement } from '../../application/accountMovements';
import { CASH_ID, CASH_LABEL, creditDateOf, debitDateOf, envelopeSplit, isEnvelopesPool, linkStateOf, movementAccountName } from '../../domain/internalTransfers';
import { setTransactionAccount } from '../../application/bankAccounts';
import { activeBankAccounts, assignableAccounts, bankAccount, envelopeEntryAccount, offBudgetEntryAccounts, isAssignableType, isTransactionOffBudget, CASH_ACCOUNT_ID, defaultTransactionAccountId, fixedTransactionAccountId, isAccountInBudget, isEnvelopeAccount, isLineInBudget, transactionBox, savingsExpenseLines, lineDisplayName } from '../../domain/bank';
import { transferLinesTo } from '../../domain/accountTransfers';
import { isoDate } from '../../domain/checkoff';
import { defaultEntryDate, isRealDate } from '../../domain/periods';
import { isAnnotationTooLong, matchesEntrySearch } from '../../domain/annotation';
import { useOperationAnnotation } from '../components/useOperationAnnotation';
import { monthSummary, variableRemaining } from '../../domain/budget';
import { exceedsEnvelopeCash } from '../../domain/envelopeCash';
import { money, monthLabel, parseAmount, parseMonth, round2, sanitizeAmountInput } from '../../domain/format';
import { isMonthLocked, isYearClosed, monthLines } from '../../domain/ledger';
import type { AccountKind, AccountMovement, MonthKey, MovementTarget, PayMode, TxType } from '../../domain/types';
import { newId, useStore } from '../state/store';
import { useUi } from '../state/ui';
import { envelopeLabel } from '../../domain/envelopeLabel';

/** Prefix of the choice of an envelope among the targets of an entry of money (spec 0036): a line key never contains a colon. */
const ENVELOPE_PREFIX = 'env:';
/** Same for an account out of the budget (spec 0042): its choice is written `acc:<id>` and makes the entry an `accin`. */
const ACCOUNT_PREFIX = 'acc:';
/** In the category filter, `direct:<id>` keeps only the expenses classed on the parent itself (« Non détaillé », spec 0069, RG6). */
const DIRECT_PREFIX = 'direct:';

/** Sum of the expenses of a list: an entry of money (`rev`) is never an expense (spec 0015). */
const spentOf = (xs: { type: TxType; amount: number }[]) => round2(xs.filter(t => t.type !== 'rev' && t.type !== 'envin' && t.type !== 'accin').reduce((a, t) => a + t.amount, 0));

/** Signed amount seen from the account: an entry of money and a withdrawal from savings are credits (+), the others debits (−). */
const signedAmount = (t: { type: TxType; amount: number }) => (t.type === 'rev' || t.type === 'epa' || t.type === 'envin' || t.type === 'accin' ? t.amount : -t.amount);

const TYPE_LABEL: Record<TxType, string> = { var: 'Variable', env: 'Enveloppe', epa: 'Sortie épargne', fix: 'Ligne fixe / crédit', rev: 'Entrée d’argent', envin: 'Entrée sur enveloppe', accin: 'Entrée sur compte hors budget', epd: 'Dépense d’épargne' };

/** Filter an other tab asks the Opérations tab to open with: the entries of one budget line or envelope. */
export interface OperationsFocus {
  type?: TxType;
  target?: string;
  /** Opens the tab on the entries of one category (id), or of none (`uncategorized`). */
  categoryId?: string;
  /** With `categoryId`: leaves its subcategories out (spec 0069, RG6). */
  directOnly?: boolean;
  uncategorized?: boolean;
  /** Opens the tab on the operations and transfers of one account. */
  accountId?: string;
  /** Opens the « Transferts » tab on the transfers aimed at one savings or investment line (key). */
  movementLine?: string;
  /** With `movementLine`: the tab to open. Default « Transferts »; « ops » shows the expenses assigned to the line's account (the « Dépensé » of a savings line). */
  tab?: 'ops' | 'transferts';
  /** Scrolls to and highlights one operation (id), e.g. when it is clicked in an account's movements. */
  transactionId?: string;
  label: string;
}

export function ExpensesScreen({ month, statementSource, focus }: { month: MonthKey; statementSource: StatementSource; focus: OperationsFocus | null }) {
  const [importing, setImporting] = useState(false);
  if (importing) return <ImportWizard source={statementSource} onClose={() => setImporting(false)} />;
  return (
    <EntryTab month={month} focus={focus} onImport={() => setImporting(true)} />
  );
}

/** Label of an entry. Its free text is its annotation, shown as a grey line under the row (`AnnotationLine`, spec 0051, RG8). */
function EntryLabel({ entry }: { entry: { label: string } }) {
  return (
    <div className="entry-cell">
      <div className="entry-label" title={entry.label}>
        <div className="ellipsis" style={{ fontWeight: 500 }}>
          {entry.label}
        </div>
      </div>
    </div>
  );
}

/** Grey reminder under an annotated operation, 2 lines at most, full text in the tooltip; a click opens its edit (spec 0047, RG12). */
function AnnotationLine({ text, kind, onEdit }: { text: string; kind: 'tx' | 'mv'; onEdit: () => void }) {
  return (
    <button type="button" className={`annot-reminder is-${kind}`} title={text} aria-label={`Annotation : ${text}. Modifier`} onClick={onEdit}>
      <span className="entry-detail is-annotation">{text}</span>
    </button>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <div className={`chip${on ? ' is-on' : ''}`} onClick={onClick}>
      {children}
    </div>
  );
}

/** Above this many choices, chips take too much room: a drop-down list is used instead. */
const MAX_CHIPS = 10;

/** Single choice among `options` (id, name): chips, or a drop-down list when there are more than `MAX_CHIPS`. `render` customises the chip content only. */
function Choice({ options, value, onPick, render }: { options: [string, string][]; value: string; onPick: (id: string) => void; render?: (id: string, name: string) => React.ReactNode }) {
  if (options.length > MAX_CHIPS && render) return <Menu options={options} value={value} onPick={onPick} render={render} />;
  if (options.length > MAX_CHIPS) {
    return (
      <select className="text-input" value={value} onChange={e => onPick(e.target.value)}>
        {!options.some(o => o[0] === value) && <option value="">Choisir…</option>}
        {options.map(([id, name]) => (
          <option key={id} value={id}>{name}</option>
        ))}
      </select>
    );
  }
  return (
    <div className="chips is-wrap">
      {options.map(([id, name]) => (
        <Chip key={id} on={value === id} onClick={() => onPick(id)}>
          {render ? render(id, name) : name}
        </Chip>
      ))}
    </div>
  );
}

const ACCOUNT_GROUPS = ['Courant', 'Épargne', 'Enveloppes'] as const;
/** Theme of an account in the filter list: current accounts, savings (and investments), envelopes. */
const accountGroupOf = (a?: { kind?: AccountKind }): (typeof ACCOUNT_GROUPS)[number] => (a?.kind === 'enveloppe' ? 'Enveloppes' : a?.kind === 'epargne' || a?.kind === 'invest' ? 'Épargne' : 'Courant');

function EntryTab({ month, focus, onImport }: { month: MonthKey; focus: OperationsFocus | null; onImport: () => void }) {
  const { data, ledger, update } = useStore();
  const lines = monthLines(data, month);
  const locked = isMonthLocked(data, month);
  // The categories of the list stay editable on a closed month; only a closed year freezes them (spec 0066, RG1, RG2).
  const categoryLocked = isYearClosed(data, parseMonth(month).year);
  const [form, setForm] = useState<{ label: string; annotation: string; amount: string; type: TxType; target: string; accountId: string; payMode: PayMode; assignedAccountId: string; transferLineKey: string; date: string; source: string; categoryId: string }>({ label: '', annotation: '', amount: '', type: 'var', target: '', accountId: '', payMode: 'virtuel', assignedAccountId: '', transferLineKey: '', date: '', source: '', categoryId: '' });
  const [filter, setFilter] = useState<{ q: string; type: TxType | 'all'; accountId: string; categoryId: string; flaggedOnly: boolean; uncategorizedOnly: boolean; from: string; to: string; min: string; max: string; target: string; line: string; movementLine: string }>({ q: '', type: focus?.type ?? 'all', accountId: focus?.accountId ?? 'all', categoryId: focus?.categoryId ? `${focus.directOnly ? DIRECT_PREFIX : ''}${focus.categoryId}` : 'all', flaggedOnly: false, uncategorizedOnly: focus?.uncategorized ?? false, from: '', to: '', min: '', max: '', target: focus?.target ?? '', line: '', movementLine: focus?.movementLine ?? '' });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const scrollTo = (el: HTMLDivElement | null) => el?.scrollIntoView({ block: 'center' });
  // Accounts of the filter list, sorted by theme (the sort is stable: the order inside a theme is unchanged).
  const accountFilterOptions = data.accounts.filter(a => a.id !== CASH_ACCOUNT_ID && (!a.archived || a.id === filter.accountId)).sort((a, b) => ACCOUNT_GROUPS.indexOf(accountGroupOf(a)) - ACCOUNT_GROUPS.indexOf(accountGroupOf(b)));
  // The list below the form is split in two tabs: the transactions and the transfers (account movements); the filters apply to both.
  const [view, setView] = useState<'ops' | 'transferts'>(focus?.tab ?? (focus?.movementLine ? 'transferts' : 'ops'));
  // « Transfert » (spec 0019, RG14) is a type of entry of this form, written as an `AccountMovement`; the other types are transactions.
  const [transfer, setTransfer] = useState(false);
  // Annotation of a transaction (spec 0047, RG12): its edit modal; the transfers have their own, in `MovementsBlock`.
  const annotation = useOperationAnnotation();
  const [editingTx, setEditingTx] = useState<{ id: string; label: string; amount: string; date: string; annotation: string; type: TxType; target: string; assignedAccountId: string; transferLineKey: string; categoryId: string } | null>(null);
  // Grouped classification (spec 0046, RG12): category chosen in the selection bar ('' = Sans catégorie) and the message of the last application.
  const [bulkCategory, setBulkCategory] = useState('');
  const [bulkMessage, setBulkMessage] = useState('');
  // Layout: the creation form lives in a right-hand panel opened by « Nouvelle opération »; the less used filters fold behind « Plus de filtres ».
  const [formOpen, setFormOpen] = useState(false);
  // Operation waiting for the confirmation of its deletion.
  const [deleting, setDeleting] = useState<{ id: string; label: string } | null>(null);

  const revenueTargets: [string, string][] = lines.filter(l => l.block === 'rev').map(l => [l.key, `${l.name} (${bankAccount(data, l.accountId)?.name ?? ''})`]);
  // Envelopes without an active account cannot take an entry (spec 0036, RG3).
  const envelopeTargets: [string, string][] = activeEnvelopes(data, month).filter(e => envelopeEntryAccount(data, e.id)).map(e => [`${ENVELOPE_PREFIX}${e.id}`, envelopeLabel(e)]);
  // Current accounts out of the budget (e.g. Swile) take an entry too, with no revenue line at all (spec 0042, RG1).
  const accountTargets: [string, string][] = offBudgetEntryAccounts(data).map(a => [`${ACCOUNT_PREFIX}${a.id}`, a.name]);
  const targets: [string, string][] =
    form.type === 'var' ? lines.filter(l => l.block === 'var').map(l => [l.key, l.name]) : form.type === 'env' ? activeEnvelopes(data, month).map(e => [e.id, envelopeLabel(e)]) : form.type === 'fix' ? lines.filter(l => isExpenseLineBlock(l.block)).map(l => [l.key, `${l.name} (${l.block === 'cre' ? 'Crédit' : 'Fixe'}, ${bankAccount(data, l.accountId)?.name ?? ''})`]) : form.type === 'rev' ? [...revenueTargets, ...envelopeTargets, ...accountTargets] : lines.filter(l => l.block === 'epa').map(l => [l.key, lineDisplayName(data, l)]);
  const target = targets.some(t => t[0] === form.target) ? form.target : targets[0]?.[0] ?? '';
  // An entry of money can target an envelope (spec 0036, RG1): its choice is written `env:<id>` and makes the entry a `envin`. Same form, same type chip.
  const entryEnvelopeId = form.type === 'rev' && target.startsWith(ENVELOPE_PREFIX) ? target.slice(ENVELOPE_PREFIX.length) : undefined;
  const entryAccountId = form.type === 'rev' && target.startsWith(ACCOUNT_PREFIX) ? target.slice(ACCOUNT_PREFIX.length) : undefined;
  const txType: TxType = entryEnvelopeId ? 'envin' : entryAccountId ? 'accin' : form.type;
  const txTarget = entryEnvelopeId ?? entryAccountId ?? target;
  // « Payé avec » is frozen on the account of the envelope (spec 0011, RG10) or on the account assigned to the variable line (spec 0006 amended).
  // Otherwise, until the user picks an account (form.accountId empty), it follows the payment mode of the chosen box (spec 0006, RG5).
  const fixedId = form.type === 'epa' ? undefined : fixedTransactionAccountId(data, { type: txType, month, target: txTarget });
  const envelopeAccount = form.type === 'env' ? data.accounts.find(a => a.id === data.envelopes.find(e => e.id === target)?.accountId) : data.accounts.find(a => a.id === fixedId);
  const accountId = envelopeAccount ? envelopeAccount.id : data.accounts.some(a => a.id === form.accountId && !a.archived) ? form.accountId : defaultTransactionAccountId(data, { type: txType, month, target: txTarget });
  // A withdrawal cannot be credited to the dedicated account of its savings line (spec 0007, RG7).
  const refusedAccountId = form.type === 'epa' ? lines.find(l => l.key === target)?.linkedAccountId : undefined;
  const accountRefused = accountId === refusedAccountId;
  // A variable line managed in cash takes no « Payé avec »: the expense debits no account (spec 0037, RG7, RG8).
  const cashLine = form.type === 'var' ? transactionBox(data, { type: 'var', month, target })?.payMode === 'especes' : false;
  // A fixed/credit line whose account is archived takes no expense (spec 0014).
  const lineBlocker = form.type === 'fix' && target ? expenseLineBlocker(data, month, target) : null;
  // Savings accounts the operation can be assigned to (spec 0028, RG2, RG16): none for an envelope expense or a savings withdrawal.
  const assignOptions = isAssignableType(txType) ? assignableAccounts(data, accountId) : [];
  const assignedId = form.assignedAccountId === OFF_BUDGET_CHOICE && isAssignableType(txType) ? OFF_BUDGET_CHOICE : assignOptions.some(a => a.id === form.assignedAccountId) ? form.assignedAccountId : '';
  // Transfer lines of the month aimed at the chosen account, to associate the operation with one of them (spec 0050, RG38).
  const formTransferLines = assignedId && assignedId !== OFF_BUDGET_CHOICE ? transferLinesTo(data, month, assignedId) : [];
  const formTransferKey = formTransferLines.some(l => l.key === form.transferLineKey) ? form.transferLineKey : '';
  // A transfer typed by hand with variable lines takes the sum of their budgets as its amount, read only (spec 0045, RG4).
  const [linkedSum, setLinkedSum] = useState<number | null>(null);
  const fixedAmount = transfer ? linkedSum : null;
  const amount = fixedAmount ?? parseAmount(form.amount) ?? 0;
  // The real date of the new entry is always explicit (spec 0039, RG11): today when it is in the period of the month, else the nearest end of the period.
  const entryDate = form.date || defaultEntryDate(data, month, isoDate());
  // Envelope and savings expenses paid from an account out of the budget leave the budget figures alone; a variable expense always counts in its line (spec 0008, RG15, RG16).
  const budgetAmount = isAccountInBudget(data, accountId) ? amount : 0;

  // An envelope expense paid in cash cannot exceed the cash left on the envelope (spec 0026, RG7).
  const cashRefused = form.type === 'env' && form.payMode === 'especes' && !!target && amount > 0 && exceedsEnvelopeCash(data, target, month, amount);

  const s = monthSummary(data, ledger, month);
  const minAmount = parseAmount(filter.min) ?? null;
  const maxAmount = parseAmount(filter.max) ?? null;
  // Entries behind the actual of a savings line (focus from the Budget tab): its transfers, the ones its account passes on, the operations assigned to its account.
  const focusedLine = filter.movementLine ? data.months[month]?.lines.find(l => l.key === filter.movementLine) : undefined;
  const lineEntries = focusedLine ? savingsLineEntries(data, month, focusedLine) : null;
  const lineMovementIds = new Set(lineEntries ? [...lineEntries.toLine, ...lineEntries.passedOn].map(mv => mv.id) : []);
  const lineTxIds = new Set(lineEntries?.assigned.map(t => t.id) ?? []);
  const txs = data.transactions.filter(t => t.month === month);
  // Category filter (spec 0069): a parent keeps its subcategories too, unless « Non détaillé » was asked for.
  const categories = data.categories ?? [];
  const directOnly = filter.categoryId.startsWith(DIRECT_PREFIX);
  const filterCategoryId = directOnly ? filter.categoryId.slice(DIRECT_PREFIX.length) : filter.categoryId;
  const filterCategoryIds = filterCategoryId === 'all' ? null : categoryFilterIds(categories, filterCategoryId, directOnly);
  const assignedSpent = spentOf(txs.filter(isTransactionOffBudget));
  const shown = txs
    .filter(t => filter.type === 'all' || t.type === filter.type)
    .filter(t => filter.accountId === 'all' || bankAccount(data, t.accountId)?.id === filter.accountId || t.assignedAccountId === filter.accountId)
    .filter(t => !filter.movementLine || lineTxIds.has(t.id))
    .filter(t => !filter.target || (t.target === filter.target && !isTransactionOffBudget(t)))
    .filter(t => !filter.line || `${t.type}|${t.target}` === filter.line)
    .filter(t => matchesEntrySearch(t, filter.q))
    .filter(t => !filter.flaggedOnly || t.flagged === true)
    .filter(t => !filterCategoryIds || (t.categoryId !== undefined && filterCategoryIds.has(t.categoryId)))
    .filter(t => !filter.uncategorizedOnly || isUncategorized(data, t))
    .filter(t => (!filter.from || bankDateOf(t, data) >= filter.from) && (!filter.to || bankDateOf(t, data) <= filter.to))
    .filter(t => (minAmount === null || t.amount >= minAmount) && (maxAmount === null || t.amount <= maxAmount))
    .sort((a, b) => bankDateOf(b, data).localeCompare(bankDateOf(a, data)));
  const isFiltered = !!(filter.q || !!filter.movementLine || filter.type !== 'all' || !!filter.target || !!filter.line || filter.accountId !== 'all' || filter.categoryId !== 'all' || filter.flaggedOnly || filter.uncategorizedOnly || filter.from || filter.to || filter.min || filter.max);
  const envelopeEntriesTotal = round2(txs.filter(t => t.type === 'envin').reduce((a, t) => a + t.amount, 0));
  const accountEntriesTotal = round2(txs.filter(t => t.type === 'accin').reduce((a, t) => a + t.amount, 0));
  const shownRevenue = round2(shown.filter(t => t.type === 'rev').reduce((a, t) => a + t.amount, 0));
  const inRange = (date: string, amount: number) => (!filter.from || date >= filter.from) && (!filter.to || date <= filter.to) && (minAmount === null || amount >= minAmount) && (maxAmount === null || amount <= maxAmount);
  const allMovements = (data.accountMovements ?? []).filter(m => m.month === month);
  const shownMovements = allMovements
    .filter(m => filter.accountId === 'all' || m.fromAccountId === filter.accountId || m.toAccountId === filter.accountId)
    .filter(m => !filter.movementLine || lineMovementIds.has(m.id))
    // Focus on a budget line or an envelope: its transfers appear next to its operations.
    .filter(m => !filter.target || (m.targets ?? []).some(t => (t.kind === 'line' ? t.key : t.id) === filter.target))
    .filter(m => matchesEntrySearch(m, filter.q))
    .filter(m => inRange(bankDateOf(m, data), m.amount));
  // Only the shown rows can be selected, so a bulk delete never removes an expense the user cannot see.
  const picked = shown.filter(t => selected.has(t.id));
  const allPicked = shown.length > 0 && picked.length === shown.length;
  const toggle = (id: string) =>
    setSelected(prev => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const applyCategory = () => {
    if (picked.length === 0) return;
    const ids = picked.map(t => t.id);
    const category = bulkCategory || undefined;
    // Tried on a copy first to tell the user how many were changed or ignored; `update` then does the same on the real data.
    setBulkMessage(groupedMessage(setCategoryOnSelection(structuredClone(data), ids, category)));
    update(d => void setCategoryOnSelection(d, ids, category));
  };
  const removePicked = () => {
    if (locked || picked.length === 0) return;
    if (!window.confirm(`Supprimer ${picked.length} opération${picked.length > 1 ? 's' : ''} (dépenses : ${money(spentOf(picked))}) ?`)) return;
    const ids = picked.map(t => t.id);
    update(d => void deleteTransactions(d, ids));
    setSelected(new Set());
  };
  const targetsOf = (type: TxType, payerId?: string): [string, string][] =>
    type === 'epd' ? savingsExpenseLines(data, month, bankAccount(data, payerId)?.id ?? '').map(l => [l.key, lineDisplayName(data, l)]) : type === 'var' ? lines.filter(l => l.block === 'var').map(l => [l.key, l.name]) : type === 'env' ? activeEnvelopes(data, month).map(e => [e.id, envelopeLabel(e)]) : type === 'fix' ? lines.filter(l => isExpenseLineBlock(l.block)).map(l => [l.key, l.name]) : type === 'rev' ? lines.filter(l => l.block === 'rev').map(l => [l.key, l.name]) : lines.filter(l => l.block === 'epa').map(l => [l.key, lineDisplayName(data, l)]);
  const startEdit = (t: (typeof txs)[number]) => setEditingTx({ id: t.id, label: t.label, amount: String(t.amount).replace('.', ','), date: bankDateOf(t, data), annotation: t.annotation ?? '', type: t.type, target: t.target, assignedAccountId: t.assignedAccountId ?? (t.offBudget ? OFF_BUDGET_CHOICE : ''), transferLineKey: t.transferLineKey ?? '', categoryId: t.categoryId ?? '' });
  const editPatch = editingTx && { label: editingTx.label, amount: parseAmount(editingTx.amount) ?? 0, date: editingTx.date, annotation: editingTx.annotation, type: editingTx.type, target: editingTx.target, assignedAccountId: editingTx.assignedAccountId === OFF_BUDGET_CHOICE ? null : editingTx.assignedAccountId || null, offBudget: editingTx.assignedAccountId === OFF_BUDGET_CHOICE, transferLineKey: editingTx.transferLineKey || null, categoryId: editingTx.categoryId || null };
  // The edit is tried on a copy first: a refused version (locked month, imputation or account not allowed) leaves the entry untouched and keeps the form open.
  const editAllowed = !!editingTx && !!editPatch && updateTransaction(structuredClone(data), editingTx.id, editPatch);
  const saveEdit = () => {
    if (!editingTx || !editPatch || !editAllowed) return;
    const id = editingTx.id;
    update(d => void updateTransaction(d, id, editPatch));
    setEditingTx(null);
  };
  const exportPicked = () => {
    if (picked.length === 0) return;
    const rows = [...picked].sort((a, b) => bankDateOf(a, data).localeCompare(bankDateOf(b, data))).map(t => ({
      date: bankDateOf(t, data),
      label: t.label,
      annotation: t.annotation ?? '',
      type: TYPE_LABEL[t.type],
      imputation: targetName(t.type, t.target),
      account: bankAccount(data, t.accountId)?.name ?? '',
      offBudget: isTransactionOffBudget(t),
      assignedTo: t.assignedAccountId ? data.accounts.find(a => a.id === t.assignedAccountId)?.name ?? '' : '',
      amount: signedAmount(t),
    }));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([transactionsCsv(rows)], { type: 'text/csv;charset=utf-8' }));
    a.download = `operations-${month}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const targetName = (type: TxType, id: string) => (type === 'accin' ? data.accounts.find(a => a.id === id)?.name : type === 'env' || type === 'envin' ? data.envelopes.find(e => e.id === id)?.name : (() => { const l = lines.find(x => x.key === id); return l && lineDisplayName(data, l); })()) ?? 'Supprimé';
  // Lines (imputations) that carry at least one entry this month, for the « Ligne » filter.
  /** Same as `targetName`, with the emoji of an envelope in front: for display only (spec 0056), never written into an entry. */
  const targetLabel = (type: TxType, id: string) => {
    const envelope = type === 'env' || type === 'envin' ? data.envelopes.find(x => x.id === id) : undefined;
    return envelope ? envelopeLabel(envelope) : targetName(type, id);
  };
  const lineOptions = [...new Map(txs.map(t => [`${t.type}|${t.target}`, [`${targetName(t.type, t.target)} · ${TYPE_LABEL[t.type]}`, `${targetLabel(t.type, t.target)} · ${TYPE_LABEL[t.type]}`]] as const)).entries()]
    .sort((a, b) => a[1][0].localeCompare(b[1][0], 'fr')) // sorted by name: the emoji does not change the order (spec 0056, RG6)
    .map(([key, [, label]]) => [key, label] as const);
  const targetHue = (type: TxType, id: string) => (type === 'var' || type === 'fix' ? HUE.dep : type === 'env' || type === 'envin' ? data.envelopes.find(e => e.id === id)?.hue ?? HUE.epa : HUE.epa);

  let impact: [string, string][] = [];
  if (target && form.type === 'var') {
    const l = lines.find(x => x.key === target)!;
    const cur = l.actual ?? 0;
    // Only the variable lines in the budget count in « Restant des variables »; a line out of the budget leaves it unchanged (spec 0009, RG112).
    const rest = variableRemaining(data, month);
    const lineAmount = isLineInBudget(data, l) && !assignedId ? amount : 0;
    impact = [
      [`${l.name} · réel`, `${money(cur)} → ${money(cur + (assignedId ? 0 : amount))}`],
      ['Restant des variables', `${money(rest)} → ${money(rest - lineAmount)}`],
    ];
  } else if (target && form.type === 'env') {
    const e = data.envelopes.find(x => x.id === target)!;
    const spent = ledger.envMonth(e.id, month)?.spent ?? 0;
    impact = [
      [`${envelopeLabel(e)} · dépensé`, `${money(spent)} → ${money(spent + budgetAmount)}`],
      ['Épargne réelle', `${money(s.realSavings)} → ${money(s.realSavings - budgetAmount)}`],
    ];
  } else if (entryAccountId) {
    // Money on an account out of the budget: only its balance moves, no revenue, no envelope, no budget figure (spec 0042, RG5, RG6).
    const acc = data.accounts.find(x => x.id === entryAccountId)!;
    const balance = ledger.bankMonth(acc.id, month)?.balance ?? 0;
    impact = [
      [`${acc.name} · solde réel`, `${money(balance)} → ${money(balance + amount)}`],
      ['Revenus', 'inchangés'],
      ['Épargne réelle', 'inchangée'],
    ];
  } else if (entryEnvelopeId) {
    // Money back on an envelope: its spending goes down, its balance up, and no revenue moves (spec 0036, RG6, RG7).
    const e = data.envelopes.find(x => x.id === entryEnvelopeId)!;
    const spent = ledger.envMonth(e.id, month)?.spent ?? 0;
    impact = [
      [`${envelopeLabel(e)} · dépensé`, `${money(spent)} → ${money(spent - budgetAmount)}`],
      ['Épargne réelle', `${money(s.realSavings)} → ${money(s.realSavings + budgetAmount)}`],
      ['Revenus', 'inchangés'],
    ];
  } else if (target && form.type === 'rev') {
    const l = lines.find(x => x.key === target)!;
    const cur = l.actual ?? 0;
    impact = [[`${l.name} · réel`, `${money(cur)} → ${money(cur + (assignedId ? 0 : amount))}`]];
  } else if (target && form.type === 'fix') {
    const l = lines.find(x => x.key === target)!;
    const cur = l.actual ?? 0;
    impact = [
      [`${l.name} · réel`, `${money(cur)} → ${money(cur + (assignedId ? 0 : amount))}`],
      ['Reste à sortir', 'inchangé (budgétaire)'],
    ];
  } else if (target) {
    const out = round2(txs.filter(t => t.type === 'epa' && t.target === target).reduce((a, t) => a + t.amount, 0));
    impact = [
      [`${targetName('epa', target)} · sorties`, `${money(out)} → ${money(out + amount)}`],
      ['Épargne réelle', `${money(s.realSavings)} → ${money(s.realSavings - budgetAmount)}`],
    ];
  }

  // Choices of the category filter. « Non détaillé » has no choice of its own: it is listed, after its parent, only while it is active.
  const categoryFilterOptions: [string, string][] = [['all', 'Toutes les catégories'], ...orderedCategories(categories).flatMap(({ category }): [string, string][] => {
    const option: [string, string] = [category.id, categoryLabel(category)];
    return directOnly && category.id === filterCategoryId ? [option, [filter.categoryId, `${categoryLabel(category)} · ${DIRECT_LABEL}`]] : [option];
  })];
  const parentIdOfFilter = (id: string) => {
    const category = categories.find(c => c.id === id);
    return category && parentIdOf(category, categories);
  };
  const formCategory = categories.some(c => c.id === form.categoryId) ? form.categoryId : '';
  const add = () => {
    if (transfer || isAnnotationTooLong(form.annotation) || !amount || amount < 0 || !target || locked || accountRefused || lineBlocker || cashRefused || !isRealDate(entryDate)) return;
    update(d =>
      addManualTransaction(d, { id: newId('t'), month, label: form.label.trim() || targetName(txType, txTarget), amount, type: txType, target: txTarget, ...(cashLine ? {} : { accountId }), annotation: form.annotation, ...(formCategory && isCategorizableType(txType) ? { categoryId: formCategory } : {}), ...((entryEnvelopeId || entryAccountId) && form.source.trim() ? { source: form.source.trim() } : {}), ...(assignedId === OFF_BUDGET_CHOICE ? { offBudget: true as const } : assignedId ? { assignedAccountId: assignedId, ...(formTransferKey ? { transferLineKey: formTransferKey } : {}) } : {}), ...((form.type === 'env' && form.payMode === 'especes') || cashLine ? { payMode: 'especes' as const } : {}) }, entryDate),
    );
    // Picking another account is a one-off: the next expense follows its box again.
    setForm(f => ({ ...f, label: '', annotation: '', amount: '', accountId: '', payMode: 'virtuel', assignedAccountId: '', transferLineKey: '', date: '', source: '', categoryId: '' }));
  };

  const flow: { label: string; value: number; hero?: boolean; detail?: 'savingsFunded' }[] = [
    { label: 'Épargne budgétisée', value: s.savings },
    { label: '+ Allocations des enveloppes', value: round2(s.grossSavings - s.savings) },
    { label: '− Dépenses des enveloppes', value: s.envelopeSpent },
    { label: '− Sorties des comptes d’épargne', value: s.savingsOut },
    { label: '− Dépenses payées par l’épargne', value: s.fundedBySavings, detail: 'savingsFunded' },
    { label: 'Épargne réelle', value: s.realSavings, hero: true },
  ];

  return (
    <div className="dep-layout">
      <div className="panel-lg flow">
        {flow.map((c, i) => c.detail ? (
          // The key holds the month: changing month rebuilds the cell, so its bubble closes.
          <SavingsFundedCell key={`${c.label} ${month}`} label={c.label} value={c.value} month={month} />
        ) : (
          <div key={c.label} className={`flow-cell${c.hero ? ' is-hero' : ''}${i === flow.length - 1 ? ' is-last' : ''}`}>
            <div className="flow-label">{c.label}</div>
            <div className="flow-value">{money(c.value)}</div>
          </div>
        ))}
      </div>
      {formOpen && <div className="op-drawer-backdrop" onClick={() => setFormOpen(false)} />}
      {formOpen && (
      <aside className="panel-lg form-card op-drawer" aria-label="Nouvelle opération">
        <div className="op-drawer-head">
          <div className="form-title">Nouvelle opération</div>
          <span className="icon-btn" role="button" title="Fermer" onClick={() => setFormOpen(false)}>
            <Icon name="close" size={14} />
          </span>
        </div>
        <div className="form-row">
          <label className="field-w">
            <span className="field-label">Libellé</span>
            <input className="text-input" value={form.label} placeholder="Ex. Pharmacie" onChange={e => setForm(f => ({ ...f, label: e.target.value }))} onKeyDown={e => e.key === 'Enter' && add()} />
          </label>
          <label className="field-w">
            <span className="field-label">Montant</span>
            <input className="text-input is-amount" value={fixedAmount !== null ? String(fixedAmount).replace('.', ',') : form.amount} readOnly={fixedAmount !== null} title={fixedAmount !== null ? 'Somme des budgets des lignes associées. Décoche toutes les lignes pour saisir un montant.' : undefined} placeholder="0,00 €" inputMode="decimal" onChange={e => setForm(f => ({ ...f, amount: sanitizeAmountInput(e.target.value) }))} onKeyDown={e => e.key === 'Enter' && add()} />
          </label>
        </div>
        <label className="field-w">
          <span className="field-label">Date <span className="field-optional">de l’opération</span></span>
          <input className="text-input" type="date" value={entryDate} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} />
        </label>
        <label className="field-w">
          <span className="field-label">Annotation <span className="field-optional">facultatif</span></span>
          <AnnotationInput value={form.annotation} onChange={annotation => setForm(f => ({ ...f, annotation }))} onEnter={add} />
        </label>
        {(entryEnvelopeId || entryAccountId) && (
          <label className="field-w">
            <span className="field-label">Source <span className="field-optional">facultatif</span></span>
            <input className="text-input" value={form.source} placeholder="Ex. Garage" onChange={e => setForm(f => ({ ...f, source: e.target.value }))} onKeyDown={e => e.key === 'Enter' && add()} />
          </label>
        )}
        <div>
          <div className="field-label is-gap">Type</div>
          <div className="chips is-wrap">
            {(['var', 'env', 'epa', 'fix', 'rev'] as const).map(t => (
              <Chip key={t} on={!transfer && form.type === t} onClick={() => { setTransfer(false); setForm(f => ({ ...f, type: t, target: '' })); }}>
                {{ var: 'Dépense variable', env: 'Enveloppe', epa: 'Sortie épargne', fix: 'Fixe / crédit', rev: 'Entrée d’argent' }[t]}
              </Chip>
            ))}
            <Chip on={transfer} onClick={() => setTransfer(true)}>
              Transfert
            </Chip>
          </div>
        </div>
        {transfer ? (
          <TransferFields month={month} locked={locked} label={form.label} annotation={form.annotation} amount={amount} date={entryDate} onLinkedAmount={setLinkedSum} onDone={() => setForm(f => ({ ...f, label: '', annotation: '', amount: '', date: '' }))} />
        ) : (
          <>
        <div>
          <div className="field-label is-gap">{form.type === 'var' ? 'Ligne de dépense variable' : form.type === 'env' ? 'Enveloppe' : form.type === 'fix' ? 'Ligne fixe ou crédit' : form.type === 'rev' ? (accountTargets.length > 0 ? 'Revenu, enveloppe ou compte' : 'Revenu ou enveloppe') : 'Compte d’épargne débité'}</div>
          {form.type === 'rev' && envelopeTargets.length + accountTargets.length > 0 ? (
            // Groups, as in a select with optgroups: the revenue lines, the envelopes (spec 0036, RG1), the accounts out of the budget (spec 0042, RG1); an empty group is absent.
            ([['Lignes de revenu', revenueTargets], ['Enveloppes', envelopeTargets], ['Comptes hors budget', accountTargets]] as [string, [string, string][]][]).filter(([, group]) => group.length > 0).map(([title, group]) => (
              <Fragment key={title}>
                <div className="muted is-small">{title}</div>
                <div className="chips is-wrap">
                  {group.map(([id, name]) => (
                    <Chip key={id} on={target === id} onClick={() => setForm(f => ({ ...f, target: id }))}>
                      {name}
                    </Chip>
                  ))}
                </div>
              </Fragment>
            ))
          ) : (
            <Choice options={targets} value={target} onPick={id => setForm(f => ({ ...f, target: id }))} />
          )}
        </div>
        <div>
          <div className="field-label is-gap">{form.type === 'epa' || form.type === 'rev' ? 'Reçu sur' : 'Payé avec'}</div>
          {cashLine ? (
            <div className="muted">Espèces : aucun compte n’est débité. Le montant s’ajoute au réel de la ligne.</div>
          ) : form.type === 'env' ? (
            // An envelope expense is always on the envelope's account: only cash or virtual is chosen (spec 0026, RG5).
            <div className="chips is-wrap">
              {([['virtuel', 'Virtuel'], ['especes', 'Espèces']] as const).map(([mode, name]) => (
                <Chip key={mode} on={form.payMode === mode} onClick={() => setForm(f => ({ ...f, payMode: mode }))}>
                  {name}
                </Chip>
              ))}
            </div>
          ) : (
          <Choice
            options={(envelopeAccount ? [envelopeAccount] : activeBankAccounts(data)).map(a => [a.id, a.name])}
            value={accountId}
            onPick={envelopeAccount ? () => undefined : id => setForm(f => ({ ...f, accountId: id }))}
            render={(id, name) => (
              <span className="acc-item">
                <AccountDot account={data.accounts.find(a => a.id === id)!} />
                {name}
              </span>
            )}
          />
          )}
        </div>
        {isAssignableType(txType) && <AssignPicker accounts={assignOptions} value={assignedId} disabled={locked} onChange={assignedAccountId => setForm(f => ({ ...f, assignedAccountId, transferLineKey: '' }))} transferLines={formTransferLines.map(l => ({ key: l.key, name: lineDisplayName(data, l) }))} transferLineKey={formTransferKey} onChangeTransferLine={transferLineKey => setForm(f => ({ ...f, transferLineKey }))} />}
        {isCategorizableType(txType) && <CategorySelect categories={categories} value={formCategory} disabled={locked} lockedHint={LOCKED_HINT} onChange={categoryId => setForm(f => ({ ...f, categoryId }))} />}
        {cashRefused && <div className="alert-box">Espèces insuffisantes sur cette enveloppe.</div>}
        {lineBlocker && <div className="alert-box">{lineBlocker}</div>}
        {accountRefused && <div className="alert-box">Choisis un compte différent du compte débité (le compte dédié de la ligne).</div>}
        <div className="impact">
          <div className="field-label">Impact sur le réel</div>
          {impact.map(([l, v]) => (
            <div key={l} className="impact-row">
              <span>{l}</span>
              <b>{v}</b>
            </div>
          ))}
        </div>
        <div className={`btn-dark is-block${!amount || locked || accountRefused || lineBlocker || cashRefused ? ' is-disabled' : ''}`} onClick={add}>
          <Icon name="plus" size={15} stroke={3} />
          {form.type === 'rev' ? 'Ajouter l’entrée' : 'Ajouter la dépense'}
        </div>
          </>
        )}
      </aside>
      )}

      <div className="dep-side">
        <div className="panel-lg">
          <div className="tx-head">
            <div>
              <div className="tx-title">{view === 'ops' ? 'Opérations' : 'Transferts'} de {monthLabel(month)}</div>
              <div className="tx-sub" title={view === 'ops' ? `Total des dépenses (les entrées d’argent ne comptent pas)${assignedSpent > 0 ? `\ndont ${money(assignedSpent)} hors budget / affectés` : ''}${envelopeEntriesTotal > 0 ? `\nEntrées sur enveloppe du mois : ${money(envelopeEntriesTotal)} (non déduites)` : ''}${accountEntriesTotal > 0 ? `\nEntrées sur compte hors budget du mois : ${money(accountEntriesTotal)} (non déduites)` : ''}` : undefined}>
                {view === 'ops' ? `${txs.length} opération${txs.length > 1 ? 's' : ''} · total ${money(spentOf(txs))}` : `${allMovements.length} transfert${allMovements.length > 1 ? 's' : ''} · total ${money(allMovements.reduce((a, m) => a + m.amount, 0))}`}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button type="button" className="btn-outline" onClick={onImport}>
                <Icon name="download" size={15} />
                Importer
              </button>
              <button type="button" className="btn-dark" onClick={() => setFormOpen(true)}>
                <Icon name="plus" size={15} stroke={3} />
                Nouvelle opération
              </button>
            </div>
          </div>
          <div style={{ margin: '0 22px 10px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="tabs" style={{ margin: 0 }}>
            {([['ops', 'Opérations', txs.length], ['transferts', 'Transferts', allMovements.length]] as const).map(([id, name, n]) => (
              <div key={id} className={`tab${view === id ? ' is-active' : ''}`} onClick={() => setView(id)}>
                {name} ({n})
              </div>
            ))}
          </div>
          <input className="text-input tx-search tx-search-inline" value={filter.q} placeholder="Rechercher un libellé ou une annotation" onChange={e => setFilter(f => ({ ...f, q: e.target.value }))} />
          <span className="tx-pill-field">
            <span className="tx-pill-label">Période</span>
            <input type="date" aria-label="Du" value={filter.from} max={filter.to || undefined} onChange={e => setFilter(f => ({ ...f, from: e.target.value }))} />
            <span aria-hidden="true">→</span>
            <input type="date" aria-label="Au" value={filter.to} min={filter.from || undefined} onChange={e => setFilter(f => ({ ...f, to: e.target.value }))} />
          </span>
          <span className="tx-pill-field">
            <span className="tx-pill-label">Montant</span>
            <input className="is-amount" aria-label="Montant minimum" value={filter.min} placeholder="min" inputMode="decimal" onChange={e => setFilter(f => ({ ...f, min: sanitizeAmountInput(e.target.value) }))} />
            <span aria-hidden="true">→</span>
            <input className="is-amount" aria-label="Montant maximum" value={filter.max} placeholder="max" inputMode="decimal" onChange={e => setFilter(f => ({ ...f, max: sanitizeAmountInput(e.target.value) }))} />
          </span>
          {(filter.from || filter.to || filter.min || filter.max) && (
            <span className="btn-outline tx-clear" onClick={() => setFilter(f => ({ ...f, from: '', to: '', min: '', max: '' }))}>
              Effacer ✕
            </span>
          )}
          </div>
          <div className="tx-toolbar">
            {view === 'ops' && (
              <div className="chips">
                {([['all', 'Toutes'], ['var', 'Variables'], ['env', 'Enveloppes'], ['epa', 'Épargne']] as const).map(([t, name]) => (
                  <Chip key={t} on={filter.type === t} onClick={() => setFilter(f => ({ ...f, type: t }))}>{name}</Chip>
                ))}
              </div>
            )}
            {view === 'ops' && <span className="tx-divider" aria-hidden="true" />}
            <div>
              <Menu
                pill
                options={[['all', 'Tous les comptes'], ...accountFilterOptions.map(a => [a.id, a.name] as [string, string])]}
                groupOf={id => (id === 'all' ? undefined : accountGroupOf(data.accounts.find(a => a.id === id)))}
                value={filter.accountId}
                onPick={id => setFilter(f => ({ ...f, accountId: id }))}
                render={(id, name) => (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    {id !== 'all' && <AccountDot account={data.accounts.find(a => a.id === id)} />}
                    {name}
                  </span>
                )}
              />
            </div>
            {view === 'ops' && (
              <div>
                <Menu
                  pill
                  options={categoryFilterOptions}
                  value={filter.categoryId}
                  onPick={id => setFilter(f => ({ ...f, categoryId: id }))}
                  render={(id, name) => (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      {/* Spec 0068: a subcategory is indented in the open list only (CSS), not in the closed pill. */}
                      {parentIdOfFilter(id) && <span className="menu-indent" aria-hidden="true" />}
                      {id !== 'all' && <span className="dot is-10" style={{ background: tone(categories.find(c => c.id === id.replace(DIRECT_PREFIX, ''))?.hue ?? 0).base }} />}
                      {name}
                    </span>
                  )}
                />
              </div>
            )}
            {view === 'ops' && (
              <Menu
                pill
                options={[['all', 'Tous les types'], ...(Object.keys(TYPE_LABEL) as TxType[]).map(t => [t, TYPE_LABEL[t]] as [string, string])]}
                value={filter.type}
                onPick={id => setFilter(f => ({ ...f, type: id as TxType | 'all' }))}
                render={(_id, name) => name}
              />
            )}
            {view === 'ops' && (
              <Menu
                pill
                options={[['all', 'Toutes les lignes'], ...lineOptions.map(([key, name]) => [key, name] as [string, string])]}
                value={filter.line || 'all'}
                onPick={id => setFilter(f => ({ ...f, line: id === 'all' ? '' : id }))}
                render={(_id, name) => name}
              />
            )}
            {view === 'ops' && <span className="tx-divider" aria-hidden="true" />}
            {view === 'ops' && (
              <div className="chips">
                <Chip on={filter.flaggedOnly} onClick={() => setFilter(f => ({ ...f, flaggedOnly: !f.flaggedOnly }))}>Marquées</Chip>
                <Chip on={filter.uncategorizedOnly} onClick={() => setFilter(f => ({ ...f, uncategorizedOnly: !f.uncategorizedOnly }))}>Sans catégorie</Chip>
              </div>
            )}
            {focus && (filter.target || filter.movementLine) && (
              <span className="btn-outline tx-clear" title="Retirer le filtre sur la ligne" onClick={() => setFilter(f => ({ ...f, target: '', movementLine: '', type: 'all' }))}>
                {focus.label} ✕
              </span>
            )}
          </div>
          {view === 'ops' && <>
          {isFiltered && (
            <div className="tx-bulk">
              <span>
                {shown.length} opération{shown.length > 1 ? 's' : ''} filtrée{shown.length > 1 ? 's' : ''} · Total dépenses {money(spentOf(shown))}
                {shownRevenue > 0 && ` · Revenus ${money(shownRevenue)} · Différence ${money(round2(shownRevenue - spentOf(shown)))}`}
              </span>
            </div>
          )}
          {picked.length > 0 && (
            <div className="tx-bulk">
              <span>
                {picked.length} sélectionnée{picked.length > 1 ? 's' : ''} · {money(spentOf(picked))}
              </span>
              <span className="btn-outline" onClick={() => setSelected(new Set())}>
                Désélectionner
              </span>
              <span className="btn-outline" onClick={exportPicked}>
                <Icon name="download" size={15} />
                Exporter la sélection
              </span>
              <span className={`btn-outline is-danger${locked ? ' is-disabled' : ''}`} onClick={removePicked}>
                Supprimer la sélection
              </span>
              <span className="bulk-category">
                <CategorySelect variant="box" categories={categories} value={bulkCategory} label="Catégorie à appliquer à la sélection" disabled={categoryLocked} lockedHint={LOCKED_HINT} onChange={setBulkCategory} />
                <button type="button" className="btn-outline" disabled={categoryLocked} title={categoryLocked ? LOCKED_HINT : undefined} onClick={applyCategory}>
                  Classer {picked.length} écriture{picked.length > 1 ? 's' : ''}
                </button>
              </span>
              {locked && <span className="field-optional">{categoryLocked ? 'Mois clôturé : rouvrir le mois pour modifier' : 'Mois clôturé : seule la catégorie reste modifiable'}</span>}
              {bulkMessage && <span role="status">{bulkMessage}</span>}
            </div>
          )}
          <div className="tx-grid tx-cols">
            <input type="checkbox" aria-label="Tout sélectionner" checked={allPicked} disabled={shown.length === 0} onChange={() => setSelected(allPicked ? new Set() : new Set(shown.map(t => t.id)))} />
            <span>Date</span>
            <span>Libellé</span>
            <span>Imputation</span>
            <span>Catégorie</span>
            <span>Compte</span>
            <span className="num">Montant</span>
            <span />
          </div>
          {shown.map(t => (
            <Fragment key={t.id}>
              <div ref={focus?.transactionId === t.id ? scrollTo : undefined} className={`tx-grid tx-row${selected.has(t.id) ? ' is-selected' : ''}${focus?.transactionId === t.id ? ' is-focused' : ''}`}>
                <input type="checkbox" aria-label={`Sélectionner ${t.label}`} checked={selected.has(t.id)} onChange={() => toggle(t.id)} />
                <EntryDate entry={t} attachedWord="Rattachée" />
                <EntryLabel entry={t} />
                <span className="tx-target">
                  <span className="dot is-9" style={{ background: tone(targetHue(t.type, t.target)).base }} />
                  <span className="ellipsis">{targetLabel(t.type, t.target)}</span>
                  <span className="tx-type">{TYPE_LABEL[t.type]}</span>
                  {t.assignedAccountId && (
                    <span className="tx-assigned" title="Affectée à ce compte d’épargne : hors budget, sans effet sur les soldes">
                      {data.accounts.find(a => a.id === t.assignedAccountId)?.name ?? 'Compte'}
                    </span>
                  )}
                  {t.payMode === 'especes' && (t.type === 'var' || t.type === 'env') && (
                    <span className="tx-assigned" title="Payée en espèces : ne débite aucun compte, absente des mouvements du compte">
                      Espèces
                    </span>
                  )}
                  {t.offBudget && (
                    <span className="tx-assigned" title="Hors budget : n’entre pas dans les chiffres du budget, sans effet sur les soldes">
                      Hors budget
                    </span>
                  )}
                </span>
                {isCategorizableType(t.type) ? (
                  <CategorySelect
                    variant="inline"
                    categories={categories}
                    value={t.categoryId ?? ''}
                    label={`Catégorie de ${t.label}`}
                    disabled={categoryLocked}
                    lockedHint={LOCKED_HINT}
                    onChange={id => update(d => void setTransactionCategory(d, t.id, id || undefined))}
                  />
                ) : (
                  <span className="tx-category-none" title="Cette écriture ne peut pas avoir de catégorie">—</span>
                )}
                <AccountPicker data={data} accountId={t.accountId} showName disabled={locked || isEnvelopeAccount(bankAccount(data, t.accountId)) || fixedTransactionAccountId(data, t) !== undefined} onPick={id => update(d => setTransactionAccount(d, t.id, id))} />
                <b className="num" style={signedAmount(t) > 0 ? { color: GOOD } : undefined}>{money(signedAmount(t), true)}</b>
                <span className="tx-actions">
                  {/* Spec 0047, RG6, RG12: an annotation changes no figure, so it is available on a locked month too. */}
                  {!t.annotation && (
                    <button type="button" className="icon-btn annot-add" title="Ajouter une annotation" aria-label="Ajouter une annotation" onClick={() => annotation.open({ kind: 'tx', id: t.id }, t.label)}>
                      <Icon name="note" size={13} stroke={2} />
                    </button>
                  )}
                  <span className={`icon-btn${t.flagged ? ' is-on' : ''}`} title={t.flagged ? 'Retirer le drapeau' : 'Marquer d’un drapeau (filtre « Marquées »)'} onClick={() => update(d => setTransactionFlag(d, t.id, !t.flagged))}>
                    <Icon name="flag" size={13} stroke={2} />
                  </span>
                  {!locked && (<>
                    {t.type !== 'envin' && t.type !== 'accin' && <span className="icon-btn" title="Modifier" onClick={() => (editingTx?.id === t.id ? setEditingTx(null) : startEdit(t))}>
                      <Icon name="pencil" size={13} stroke={2} />
                    </span>}
                    <span className="icon-btn" title="Supprimer" onClick={() => setDeleting({ id: t.id, label: t.label })}>
                      <Icon name="close" size={14} />
                    </span>
                  </>)}
                </span>
              </div>
              {t.annotation && <AnnotationLine kind="tx" text={t.annotation} onEdit={() => annotation.open({ kind: 'tx', id: t.id }, t.label, t.annotation)} />}
              {editingTx?.id === t.id && (
                <div className="tx-edit">
                  <div className="form-row">
                    <label className="field-w">
                      <span className="field-label">Libellé</span>
                      <input className="text-input" value={editingTx.label} onChange={e => setEditingTx({ ...editingTx, label: e.target.value })} onKeyDown={e => e.key === 'Enter' && saveEdit()} />
                    </label>
                    <label className="field-w">
                      <span className="field-label">Montant</span>
                      <input className="text-input is-amount" value={editingTx.amount} inputMode="decimal" onChange={e => setEditingTx({ ...editingTx, amount: sanitizeAmountInput(e.target.value) })} onKeyDown={e => e.key === 'Enter' && saveEdit()} />
                    </label>
                    <label className="field-w">
                      <span className="field-label">Date</span>
                      <input className="text-input" type="date" value={editingTx.date} onChange={e => setEditingTx({ ...editingTx, date: e.target.value })} />
                    </label>
                  </div>
                  <label className="field-w">
                    <span className="field-label">Annotation <span className="field-optional">facultatif</span></span>
                    <AnnotationInput value={editingTx.annotation} onChange={annotation => setEditingTx({ ...editingTx, annotation })} onEnter={saveEdit} onEscape={() => setEditingTx(null)} />
                  </label>
                  {editingTx.type !== 'rev' && editingTx.type !== 'epd' && (
                    <div>
                      <div className="field-label is-gap">Type</div>
                      <div className="chips is-wrap">
                        {(['var', 'env', 'epa', 'fix'] as const).map(ty => (
                          <Chip key={ty} on={editingTx.type === ty} onClick={() => setEditingTx({ ...editingTx, type: ty, target: ty === t.type ? t.target : targetsOf(ty)[0]?.[0] ?? '' })}>
                            {{ var: 'Dépense variable', env: 'Enveloppe', epa: 'Sortie épargne', fix: 'Fixe / crédit' }[ty]}
                          </Chip>
                        ))}
                      </div>
                    </div>
                  )}
                  <div>
                    <div className="field-label is-gap">Imputation</div>
                    <Choice options={targetsOf(editingTx.type, t.accountId)} value={editingTx.target} onPick={id => setEditingTx({ ...editingTx, target: id })} />
                  </div>
                  {(isAssignableType(editingTx.type) || editingTx.assignedAccountId !== '') && (
                    <AssignPicker
                      accounts={[...assignableAccounts(data, t.accountId), ...data.accounts.filter(a => a.id === t.assignedAccountId && a.archived)]}
                      value={editingTx.assignedAccountId}
                      onChange={assignedAccountId => setEditingTx({ ...editingTx, assignedAccountId, transferLineKey: '' })}
                      transferLines={editingTx.assignedAccountId && editingTx.assignedAccountId !== OFF_BUDGET_CHOICE && isAssignableType(editingTx.type) ? transferLinesTo(data, t.month, editingTx.assignedAccountId).map(l => ({ key: l.key, name: lineDisplayName(data, l) })) : []}
                      transferLineKey={editingTx.transferLineKey}
                      onChangeTransferLine={transferLineKey => setEditingTx({ ...editingTx, transferLineKey })}
                    />
                  )}
                  {isCategorizableType(editingTx.type) && <CategorySelect categories={categories} value={editingTx.categoryId} disabled={locked} lockedHint={LOCKED_HINT} onChange={categoryId => setEditingTx({ ...editingTx, categoryId })} />}
                  {!editAllowed && <div className="alert-box">Cette modification est refusée : vérifie le libellé, le montant, la date et l’imputation (compte de la ligne, ligne archivée…).</div>}
                  <div className="tx-edit-actions">
                    <span className="btn-outline" onClick={() => setEditingTx(null)}>Annuler</span>
                    <span className={`btn-dark${editAllowed ? '' : ' is-disabled'}`} onClick={saveEdit}>
                      <Icon name="check" size={14} stroke={3} />
                      Enregistrer
                    </span>
                  </div>
                </div>
              )}
            </Fragment>
          ))}
          {txs.length > 0 && shown.length === 0 && <div className="empty">Aucune opération ne correspond aux filtres.</div>}
          {txs.length === 0 && <div className="empty">Aucune opération saisie ce mois-ci.</div>}
          <div style={{ height: 8 }} />
          </>}
          {annotation.modal}
          {deleting && <ConfirmModal title="Supprimer l’opération" message={`Supprimer « ${deleting.label} » ? Cette action est définitive.`} onConfirm={() => update(d => deleteTransaction(d, deleting.id))} onClose={() => setDeleting(null)} />}
          {view === 'transferts' && <MovementsBlock month={month} locked={locked} movements={shownMovements} total={allMovements.length} />}
        </div>
      </div>
    </div>
  );
}

/** Transfers of the month (spec 0013, RG10d; spec 0019): created by the import or by the « Transfert » form, edited (label, amount) or deleted here. */
function MovementsBlock({ month, locked, movements, total }: { month: MonthKey; locked: boolean; movements: AccountMovement[]; total: number }) {
  const { data, update } = useStore();
  const { openMenu } = useUi();
  // `keys`: the variable lines checked (spec 0045); `initial`: the ones the transfer had when the edit began (RG5: only an added line recomputes the amount).
  const [deleting, setDeleting] = useState<{ id: string; label: string } | null>(null);
  const [editing, setEditing] = useState<{ id: string; label: string; amount: string; annotation: string; date: string; from: string; to: string; keys: string[]; initial: string[]; item: string; passThrough: boolean } | null>(null);
  const annotation = useOperationAnnotation();
  if (movements.length === 0) return <div className="empty">{total === 0 ? 'Aucun transfert ce mois-ci.' : 'Aucun transfert ne correspond aux filtres.'}</div>;
  const nameOf = (id: string) => movementAccountName(data, id);
  // Pill colours of an account: its own hue (same as its dot); neutral grey for cash and the envelopes pool.
  const accStyle = (id: string): React.CSSProperties | undefined => {
    const a = data.accounts.find(x => x.id === id);
    return a ? { background: tone(a.hue).soft, color: tone(a.hue).ink, boxShadow: `inset 0 0 0 1px ${tone(a.hue).line}` } : undefined;
  };
  const gapOf = (m: AccountMovement) => budgetGap(data, m);
  // Accounts offered when editing a transfer: active ones, plus the current ones (possibly archived); never the reserved cash account.
  const editableAccounts = data.accounts.filter(a => a.id !== CASH_ACCOUNT_ID && (!a.archived || a.id === editing?.from || a.id === editing?.to));
  // « Réparti dans les enveloppes » next to a debit « vers enveloppes » (spec 0016, RG29): calculated, never typed, no balance.
  const split = envelopeSplit(data, month);
  // Several debits « vers enveloppes » in a month: the monthly total is shown once, on the first one listed.
  const firstPoolId = [...movements].sort((a, b) => bankDateOf(b, data).localeCompare(bankDateOf(a, data))).find(m => isEnvelopesPool(m.toAccountId))?.id;
  // State of the link between the two lines of the bank file (spec 0016, RG18).
  const linkLabel = (m: AccountMovement) => {
    const state = linkStateOf(m);
    const day = (date: string) => date.slice(8, 10) + '/' + date.slice(5, 7);
    if (state === 'lie') return `Lié · Débit ${day(debitDateOf(m, data))} ${nameOf(m.fromAccountId)}, Crédit ${day(creditDateOf(m, data))} ${nameOf(m.toAccountId)}`;
    if (state === 'debit') return 'Une face (débit)';
    if (state === 'credit') return 'Une face (crédit)';
    return null;
  };
  // Tooltip of a transfer: the budget item it stands for, if any (list lines carry their extra information in the tooltip, spec 0019).
  const targetLabel = (targets: MovementTarget[]) => {
    if (targets.length === 0) return 'Transfert libre : sans ligne de budget';
    const items = transferItems(data, month);
    return targets.map(target => items.find(i => (target.kind === 'line' ? i.target.kind === 'line' && i.target.key === target.key : i.target.kind === 'env' && i.target.id === target.id))?.label ?? 'Poste de budget supprimé').join(', ');
  };
  // Variable lines (spec 0045): checkboxes when the transfer has no target or only variable lines; an envelope / savings target keeps its single link (RG2).
  const isVarKey = (m: AccountMovement, key: string) => !!data.months[m.month]?.lines.some(l => l.key === key && l.block === 'var');
  const linksLines = (m: AccountMovement) => targetsOf(m).every(t => t.kind === 'line' && isVarKey(m, t.key));
  const linkedKeys = (m: AccountMovement) => proposableLines(data, m.month, m.toAccountId).filter(l => lineKeysOf(m).includes(l.key)).map(l => l.key);
  const asText = (n: number) => String(n).replace('.', ',');
  // Amount of a transfer typed by hand once its lines changed (RG5, RG13): the sum of the budgets after an added line or a dropped one, else unchanged.
  const amountAfter = (m: AccountMovement, keys: string[], to: string, changed: boolean) => {
    if (!editing || !isManualMovement(m)) return editing?.amount ?? '';
    if (keys.length > 0) return changed ? asText(amountForLines(data, m.month, to, keys)) : asText(m.amount);
    return editing.keys.length > 0 ? asText(m.amount) : editing.amount;
  };
  const toggleKey = (m: AccountMovement, key: string) => {
    if (!editing) return;
    const keys = editing.keys.includes(key) ? editing.keys.filter(k => k !== key) : [...editing.keys, key];
    setEditing({ ...editing, keys, amount: amountAfter(m, keys, editing.to, keys.some(k => !editing.initial.includes(k))) });
  };
  const changeTo = (m: AccountMovement, to: string) => {
    if (!editing) return;
    const valid = proposableLines(data, m.month, to).map(l => l.key);
    const keys = editing.keys.filter(k => valid.includes(k));
    // The attached item must still be one of the destination (spec 0050, RG48); otherwise the attachment is dropped.
    const item = attachableItems(data, m.month, to).some(i => targetValue(i.target) === editing.item) ? editing.item : '';
    setEditing({ ...editing, to, keys, item, amount: amountAfter(m, keys, to, keys.length < editing.keys.length) });
  };
  const save = () => {
    if (!editing || isAnnotationTooLong(editing.annotation)) return;
    const m = movements.find(x => x.id === editing.id);
    const valid = proposableLines(data, month, editing.to).map(l => l.key);
    const keys = editing.keys.filter(k => valid.includes(k));
    // Savings, investment and envelope item (one target) or variable lines (checkboxes), or none (spec 0050, RG47, RG50); the application validates it. The account of an envelopes transfer stays frozen.
    // A transfer whose item is left as it was keeps its targets untouched.
    const startItem = m ? targetValue(targetsOf(m).find(t => !(t.kind === 'line' && isVarKey(m, t.key)))) : '';
    const targets = m && startItem !== '' && editing.item === startItem ? undefined : m && !isEnvelopesPool(m.fromAccountId) && !isEnvelopesPool(m.toAccountId) && editing.to !== CASH_ID ? editedTargets(data, m.month, editing.to, keys, editing.item) : m && linksLines(m) ? keys.map(key => ({ kind: 'line' as const, key })) : undefined;
    update(d => void updateAccountMovement(d, editing.id, { label: editing.label, amount: parseAmount(editing.amount) ?? 0, annotation: editing.annotation, date: editing.date, fromAccountId: editing.from, toAccountId: editing.to, passThrough: editing.passThrough, ...(targets ? { targets } : {}) }));
    setEditing(null);
  };
  return (
    <>
      {[...movements]
        .sort((a, b) => bankDateOf(b, data).localeCompare(bankDateOf(a, data)))
        .map(m => {
          const linked = linkedLines(data, m);
          return editing?.id === m.id ? (
            <Fragment key={m.id}>
              <div className="mv-grid tx-row">
                <input className="text-input" type="date" value={editing.date} onChange={e => setEditing({ ...editing, date: e.target.value })} />
                <span />
                <input className="text-input" value={editing.label} onChange={e => setEditing({ ...editing, label: e.target.value })} />
                {!isEnvelopesPool(m.fromAccountId) && !isEnvelopesPool(m.toAccountId) ? (
                  <span style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                    <select className="text-input" value={editing.from} onChange={e => setEditing({ ...editing, from: e.target.value })}>
                      {editableAccounts.filter(a => a.id !== editing.to || a.id === editing.from).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                    →
                    <select className="text-input" value={editing.to} onChange={e => changeTo(m, e.target.value)}>
                      {editableAccounts.filter(a => a.id !== editing.from && (a.id === m.toAccountId || !archivedEnvelopeOfAccount(data, a.id, m.month))).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                      {!isEnvelopeAccount(data.accounts.find(a => a.id === editing.from)) && <option value={CASH_ID}>{CASH_LABEL} (retrait)</option>}
                    </select>
                  </span>
                ) : (
                  <span className="muted ellipsis" title="Comptes figés : virement vers les enveloppes.">
                    {nameOf(m.fromAccountId)} → {nameOf(m.toAccountId)}
                  </span>
                )}
                <span />
                <input className="text-input is-amount" value={editing.amount} inputMode="decimal" disabled={linkStateOf(m) === 'lie'} readOnly={editing.keys.length > 0} title={linkStateOf(m) === 'lie' ? 'Montant figé : les deux lignes du fichier ont ce montant. Déliez ou supprimez le virement.' : editing.keys.length > 0 ? 'Montant lié aux lignes associées. Décoche toutes les lignes pour le modifier.' : undefined} onChange={e => setEditing({ ...editing, amount: sanitizeAmountInput(e.target.value) })} />
                <span className="icon-btn" title="Enregistrer" onClick={save}>
                  <Icon name="check" size={14} />
                </span>
              </div>
              {!isEnvelopesPool(m.fromAccountId) && !isEnvelopesPool(m.toAccountId) && editing.to !== CASH_ID && editing.keys.length === 0 && attachableItems(data, m.month, editing.to).length > 0 && (
                <div className="annot-edit">
                  <label className="field-w">
                    <span className="field-label">Rattacher à (facultatif)</span>
                    <select className="text-input" value={editing.item} onChange={e => setEditing({ ...editing, item: e.target.value })}>
                      <option value="">Aucun (transfert libre)</option>
                      {attachableItems(data, m.month, editing.to).map(i => (
                        <option key={targetValue(i.target)} value={targetValue(i.target)}>{i.label}</option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              {!editing.item && editing.to !== CASH_ID && !isEnvelopeAccount(data.accounts.find(a => a.id === editing.to)) && !isEnvelopesPool(editing.to) && !isEnvelopesPool(m.fromAccountId) && (
                <div className="annot-edit">
                  <MovementLines lines={proposableLines(data, m.month, editing.to)} checked={editing.keys} onToggle={key => toggleKey(m, key)} />
                  {editing.keys.length > 0 && budgetOf(proposableLines(data, m.month, editing.to).filter(l => editing.keys.includes(l.key))) !== (parseAmount(editing.amount) ?? 0) && (
                    <MovementGap budget={budgetOf(proposableLines(data, m.month, editing.to).filter(l => editing.keys.includes(l.key)))} amount={parseAmount(editing.amount) ?? 0} />
                  )}
                </div>
              )}
              {!isEnvelopesPool(m.fromAccountId) && !isEnvelopesPool(m.toAccountId) && editing.to !== CASH_ID && (
                <div className="annot-edit">
                  <PassThroughCheck checked={editing.passThrough} onChange={passThrough => setEditing({ ...editing, passThrough })} />
                </div>
              )}
              <div className="annot-edit">
                <AnnotationInput value={editing.annotation} onChange={annotation => setEditing({ ...editing, annotation })} onEnter={save} />
              </div>
            </Fragment>
          ) : (
            <Fragment key={m.id}>
              <div className="mv-grid tx-row">
                <EntryDate entry={m} attachedWord="Rattaché" />
                <span className="mv-annot">
                  {!m.annotation && (
                    <button type="button" className="annot-badge annot-add" title="Ajouter une annotation" aria-label="Ajouter une annotation" onClick={() => annotation.open({ kind: 'mv', id: m.id }, m.label)}>
                      <Icon name="note" size={13} />
                    </button>
                  )}
                </span>
                <EntryLabel entry={m} />
                <span className="mv-accounts" title={[targetLabel(targetsOf(m)), linkLabel(m)].filter(Boolean).join('\n')}>
                  <b className="mv-acc ellipsis" style={accStyle(m.fromAccountId)}>{nameOf(m.fromAccountId)}</b>
                  <span className="mv-arrow" aria-hidden="true">→</span>
                  <b className="mv-acc ellipsis" style={accStyle(m.toAccountId)}>{nameOf(m.toAccountId)}</b>
                </span>
                <span className="mv-meta">
                  {linkLabel(m) && <span className="state-chip is-neutral" title={linkLabel(m)!}>{linkStateOf(m) === 'lie' ? 'Lié' : linkLabel(m)}</span>}
                  {gapOf(m) && <span style={{ marginLeft: 6 }}><MovementGap {...gapOf(m)!} /></span>}
                  {isEnvelopesPool(m.toAccountId) && m.id === firstPoolId && <span className="state-chip is-neutral" style={{ marginLeft: 6 }} title="Total du mois : tous les virements vers enveloppes et tous les crédits individuels">Réparti : {money(split.distributed)} sur {money(split.sent)}</span>}
                </span>
                <b className="num">{money(m.amount)}</b>
                {locked ? (
                  <span />
                ) : (
                  <span style={{ display: 'flex', gap: 4, justifyContent: 'flex-end', whiteSpace: 'nowrap' }}>
                    {linkStateOf(m) === 'lie' ? (
                      <span className="icon-btn" title="Délier une face" aria-haspopup="menu" onClick={e => openMenu(e, 'Délier le virement', [
                        { label: 'Délier le débit (garde la face crédit)', onSelect: () => update(d => void unlinkMovementFace(d, m.id, 'debit')) },
                        { label: 'Délier le crédit (garde la face débit)', onSelect: () => update(d => void unlinkMovementFace(d, m.id, 'credit')) },
                      ])}>
                        <span style={{ fontSize: 14, lineHeight: 1 }}>⋯</span>
                      </span>
                    ) : <span className="icon-btn" aria-hidden="true" style={{ visibility: 'hidden' }} />}
                    <span className="icon-btn" title="Modifier" onClick={() => setEditing({ id: m.id, label: m.label, amount: String(m.amount).replace('.', ','), annotation: m.annotation ?? '', date: bankDateOf(m, data), from: m.fromAccountId, to: m.toAccountId, keys: linkedKeys(m), initial: linkedKeys(m), item: targetValue(targetsOf(m).find(t => !(t.kind === 'line' && isVarKey(m, t.key)))), passThrough: m.passThrough === true })}>
                      <Icon name="pencil" size={13} stroke={2} />
                    </span>
                    <span className="icon-btn" title="Supprimer" onClick={() => setDeleting({ id: m.id, label: m.label })}>
                      <Icon name="close" size={14} />
                    </span>
                  </span>
                )}
              </div>
              {linked.length > 0 && (
                <div className="mv-lines">
                  <span className="mv-lines-title">Lignes associées</span>
                  {linked.map(l => (
                    <span key={l.key} className="state-chip is-neutral" title={`${l.name} · budget ${money(budgetOf([l]))}`}>
                      {l.name} · {money(budgetOf([l]))}
                    </span>
                  ))}
                </div>
              )}
              {m.annotation && <AnnotationLine kind="mv" text={m.annotation} onEdit={() => annotation.open({ kind: 'mv', id: m.id }, m.label, m.annotation)} />}
            </Fragment>
          );
        })}
      <div style={{ height: 8 }} />
      {annotation.modal}
      {deleting && <ConfirmModal title="Supprimer le transfert" message={`Supprimer « ${deleting.label} » ? Cette action est définitive.`} onConfirm={() => update(d => void deleteAccountMovement(d, deleting.id))} onClose={() => setDeleting(null)} />}
    </>
  );
}

/** « Simple passage » (spec 0054): the money only goes through the source account, so the transfer is not a withdrawal deducted from its savings line. */
function PassThroughCheck({ checked, disabled, onChange }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="acc-item" title="Cochez si l'argent ne fait que transiter (épargne → principal → compte travaux), ou pour annuler un virement et son retour : le virement ne compte ni en « Viré » ni en « Dépensé » sur la ligne d'épargne.">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} style={{ accentColor: 'var(--violet-ink)' }} />
      Simple passage <span className="muted">ne compte ni en viré ni en dépensé</span>
    </label>
  );
}

/**
 * Fields of the « Transfert » type (spec 0019, RG14, RG15): source and destination accounts, day and the budget items the transfer stands for
 * (optional): the envelope or the savings line of the destination (one, proposed by default), or several variable lines of the destination (spec 0045:
 * checked boxes, then the amount is their sum, told to the form through `onLinkedAmount`). The label, annotation and amount are those of the form.
 */
function TransferFields({ month, locked, label, annotation, amount, date, onLinkedAmount, onDone }: { month: MonthKey; locked: boolean; label: string; annotation: string; amount: number; date: string; onLinkedAmount: (sum: number | null) => void; onDone: () => void }) {
  const { data, update } = useStore();
  // The reserved « Espèces » account is hidden (spec 0037, RG21).
  const accounts = data.accounts.filter(a => !a.archived && a.id !== CASH_ACCOUNT_ID);
  const main = accounts.find(a => a.isDefault) ?? accounts[0];
  const [fromId, setFromId] = useState(main?.id ?? '');
  const [toChoice, setToChoice] = useState('');
  // `undefined`: not chosen yet, the default of the destination applies; `''`: « aucune ».
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  // « Espèces » (a withdrawal, spec 0037, RG1) is a destination of any account but an envelope's; it is not an account and credits none.
  const canWithdraw = !isEnvelopeAccount(accounts.find(a => a.id === fromId));
  // The account of an archived envelope stays a source, never a destination (spec 0070, RG13).
  const destinations = accounts.filter(a => a.id !== fromId && !archivedEnvelopeOfAccount(data, a.id, month));
  const toId = toChoice === CASH_ID && canWithdraw ? CASH_ID : toChoice && toChoice !== CASH_ID && destinations.some(a => a.id === toChoice) ? toChoice : destinations[0]?.id ?? '';
  // Variable lines of the destination are checked boxes (spec 0045); the select keeps the envelope and the savings/investment lines (one target).
  const varLines = toId === CASH_ID ? [] : proposableLines(data, month, toId);
  const [lineKeys, setLineKeys] = useState<string[]>([]);
  const [passThrough, setPassThrough] = useState(false);
  const checkedKeys = lineKeys.filter(k => varLines.some(l => l.key === k));
  const linkedSum = checkedKeys.length > 0 ? amountForLines(data, month, toId, checkedKeys) : null;
  useEffect(() => { onLinkedAmount(linkedSum); }, [linkedSum, onLinkedAmount]);
  useEffect(() => () => onLinkedAmount(null), [onLinkedAmount]);
  const items = toId === CASH_ID ? [] : attachableItems(data, month, toId);
  const valueOf = targetValue;
  const defaultItem = toId === CASH_ID ? undefined : creationDefaultItem(data, month, fromId, toId);
  const value = toId === CASH_ID || checkedKeys.length > 0 ? '' : chosen !== undefined ? chosen : valueOf(defaultItem);
  const item = items.find(i => valueOf(i.target) === value);
  const toggleLine = (key: string) => setLineKeys(k => (k.includes(key) ? k.filter(x => x !== key) : [...k, key]));
  const ready = !!fromId && !!toId && (fromId !== toId) && amount > 0 && isRealDate(date) && !locked && !isAnnotationTooLong(annotation);
  const add = () => {
    if (!ready) return;
    update(d => void addManualTransfer(d, { id: newId('m'), month, label: label.trim() || (toId === CASH_ID ? 'Retrait' : 'Transfert'), amount, fromAccountId: fromId, toAccountId: toId, ...(checkedKeys.length > 0 ? { targets: checkedKeys.map(key => ({ kind: 'line' as const, key })) } : item ? { targets: [item.target] } : {}), ...(passThrough && toId !== CASH_ID ? { passThrough: true } : {}), annotation }, date));
    setPassThrough(false);
    setChosen(undefined);
    setLineKeys([]);
    onDone();
  };
  const accountChips = (current: string, pick: (id: string) => void, list = accounts, withCash = false) => (
    <Choice
      options={[...list.map((a): [string, string] => [a.id, a.name]), ...(withCash ? [[CASH_ID, `${CASH_LABEL} (retrait)`] as [string, string]] : [])]}
      value={current}
      onPick={pick}
      render={(id, name) =>
        id === CASH_ID ? (
          <span className="acc-item">
            <Icon name="cash" size={13} stroke={2.2} />
            {name}
          </span>
        ) : (
          <span className="acc-item">
            <AccountDot account={accounts.find(a => a.id === id)!} />
            {name}
          </span>
        )
      }
    />
  );
  return (
    <>
      <div>
        <div className="field-label is-gap">De</div>
        {accountChips(fromId, id => { setFromId(id); setChosen(undefined); setLineKeys([]); })}
      </div>
      <div>
        <div className="field-label is-gap">Vers</div>
        {accountChips(toId, id => { setToChoice(id); setChosen(undefined); setLineKeys([]); }, destinations, canWithdraw)}
      </div>
      <div className="form-row">
        {toId !== CASH_ID && checkedKeys.length === 0 && (
          <label className="field-w">
            <span className="field-label">Rattacher à (facultatif)</span>
            <select className="text-input" value={value} onChange={e => setChosen(e.target.value)}>
              <option value="">Aucun (transfert libre)</option>
              {items.map(i => (
                <option key={valueOf(i.target)} value={valueOf(i.target)}>{i.label}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {toId !== CASH_ID && !value && !isEnvelopeAccount(accounts.find(a => a.id === toId)) && <MovementLines lines={varLines} checked={checkedKeys} onToggle={toggleLine} disabled={locked} />}
      {toId !== CASH_ID && <PassThroughCheck checked={passThrough} disabled={locked} onChange={setPassThrough} />}
      {locked && <div className="alert-box">Ce mois est clôturé : aucun transfert ne peut y être créé.</div>}
      <div className={`btn-dark is-block${ready ? '' : ' is-disabled'}`} onClick={add}>
        <Icon name="plus" size={15} stroke={3} />
        Ajouter le transfert
      </div>
    </>
  );
}

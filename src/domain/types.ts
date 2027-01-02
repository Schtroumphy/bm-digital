/** Month identifier, `YYYY-MM`. */
export type MonthKey = string;

export type BlockKey = 'rev' | 'cre' | 'fix' | 'var' | 'epa' | 'inv';

/** How a variable line is paid: with the bank card of an account, or in cash. Absent = `virtuel`. */
export type PayMode = 'virtuel' | 'especes';

/** What decides the account of an expense made on a variable line (an envelope has its own account, spec 0011). */
export interface PaymentSetting {
  /** Account assigned to the box for `virtuel` payments; absent = the main account. */
  accountId?: string;
  payMode?: PayMode;
}

/** How an outgoing line is executed (spec 0009, RG18). Absent = not specified. `informatif`: no late badge, left out of « Reste à sortir ». */
export type ExecMode = 'prelevement' | 'virement_auto' | 'virement_manuel' | 'retrait' | 'informatif';

/** A budget line as it exists in one month. `key` is stable across months. */
export interface Line extends PaymentSetting {
  key: string;
  block: BlockKey;
  section: string;
  name: string;
  budget: number;
  /**
   * Sum of the entries recorded on the line in the month, null when there is none (spec 0019, RG20). Never typed: it is a cache
   * recomputed by `syncLineActuals` (domain/lineActuals) after every change of an entry.
   */
  actual: number | null;
  /** `epa`/`inv` lines only: bank account that receives the line's payments (spec 0007); absent = no dedicated account. */
  linkedAccountId?: string;
  /** Planned day of the month (1 to 31), optional. Part of the model: carried into the months created later (spec 0009, RG16, RG17). */
  dueDay?: number;
  /** Execution mode, optional. Also carried by the model. */
  execMode?: ExecMode;
  // `accountId` (from PaymentSetting): bank account the line goes through; absent = the main account.
  // For a `var` line it is the account assigned to the box, and `payMode` its mode (spec 0006).
}

/** A line of the budget model. It carries no actual: the actual of a line is the sum of its entries, never typed (spec 0019, RG19). */
export type TemplateLine = Omit<Line, 'actual'>;

export interface Template {
  lines: TemplateLine[];
  /** Default monthly allocation per envelope id. */
  envAlloc: Record<string, number>;
}

/** Old pointage (« the money has moved ») of one line in one month. Inert since spec 0043: no calculation reads it. */
export interface LineCheck {
  /** Day the money moved, `YYYY-MM-DD`. */
  doneOn: string;
  /**
   * Pointage of an envelope's allocation only. Written before spec 0011 (the account it was sent to, spec 0009, RG90):
   * kept for the months before the envelope's own account exists, ignored from then on (spec 0011, RG18).
   */
  accountId?: string;
}

/** Bank statement of an account for a month: the balance its bank shows, at a date. Compared with the real balance, never part of it (spec 0009, RG62). */
export interface AccountBalanceEntry {
  amount: number;
  /** Date of the entry, `YYYY-MM-DD`. */
  on: string;
}

export interface MonthData {
  initialized: boolean;
  lines: Line[];
  /** Allocation per envelope id for this month. */
  alloc: Record<string, number>;
  /** Transfer id → done. */
  transfersDone: Record<string, boolean>;
  /** The month was closed by the user (« Clôturer le mois »): read-only. Absent = open. */
  closed?: boolean;
  /** Old pointages (line key → check). Inert since spec 0043: loaded and saved as they are, never read by a calculation nor shown. Kept until a cleanup spec. */
  checks?: Record<string, LineCheck>;
  /** Bank account id → statement of this month (one per account and month; spec 0009, RG62). */
  accountBalances?: Record<string, AccountBalanceEntry>;
  /**
   * Envelope id → cash part of the month (spec 0037, RG11): the share of the envelope's allocation held in cash, informative, 0 ≤ part ≤ allocation.
   * The envelope's virtual balance drops by it and its cash balance rises by it. Absent or missing key = 0.
   */
  cashPart?: Record<string, number>;
  /** Personal notes of the month, in creation order (spec 0027, RG12). Editable even on a locked or uninitialized month; never copied to another month. */
  notes?: MonthNote[];
  /**
   * Last day of the month's period, `YYYY-MM-DD` (spec 0039, RG3). Absent = the default end (same day number as the end of the previous month, `periods.ts`).
   * The start of a month is never stored: it is the day after the end of the previous one.
   */
  endDate?: string;
}

/** A note of the « Notes du mois » card of the dashboard (spec 0027). */
export interface MonthNote {
  id: string;
  text: string;
  done: boolean;
}

export interface Envelope {
  id: string;
  name: string;
  /** OKLCH hue used for the envelope's accent. */
  hue: number;
  /**
   * Cash balance of the envelope at its opening (spec 0026, RG1): a balance APART from the envelope's account, which holds its virtual
   * balance. The cash balance is derived from it (see `envelopeCash`); it is never typed afterwards.
   */
  openingCash: number;
  /** Bank account of the envelope, of kind `enveloppe`: its balance is the envelope's balance (spec 0011, RG1). */
  accountId: string;
  /** Emoji chosen for the envelope (spec 0056); absent = none. Purely visual: it changes no name, balance or figure. */
  emoji?: string;
  /** Envelope archived from a month on (spec 0070). Absent = not archived. The account itself is not archived: its past months stay. */
  archive?: EnvelopeArchive;
}

export interface EnvelopeArchive {
  /** First month the envelope is gone from the lists, the model, the allocations and the screens of the month. */
  from: MonthKey;
  /** What archiving took out of the model and of the months, given back when unarchiving (RG8). */
  removed: RemovedAllocations;
}

export interface RemovedAllocations {
  /** Allocation of the budget model. */
  template?: number;
  months: Record<MonthKey, { alloc?: number; cashPart?: number }>;
}

/** Imported month for an envelope, before the app managed it. */
export interface EnvHistory {
  alloc: number;
  spent: number;
  balance: number;
}

/**
 * - `var`: variable expense, adds to the actual of a `var` line (target = line key)
 * - `env`: spent from an envelope (target = envelope id)
 * - `epa`: withdrawal from a savings/investment account (target = line key)
 * - `fix`: expense on a fixed or credit line (target = line key, spec 0014); on the account of the line
 * - `rev`: money coming in on a revenue line (target = line key, spec 0015); an ENTRY, never to be added up as an expense
 * - `epd`: expense paid from a savings account and categorised by a savings line (target = `epa` line key, `accountId` = the PAYER, the dedicated
 *   account of that line; spec 0035). It is an expense funded by savings, not a withdrawal: no account is credited (unlike `epa`).
 */
/** `envin` = money coming back to an envelope (refund, sale; spec 0036): an entry on the account of the envelope that lowers its spending and is never a revenue. */
/** `accin` = money entering a current account that is out of the budget (e.g. Swile, spec 0042): target = id of the account, never a revenue, in no budget figure. */
export type TxType = 'var' | 'env' | 'epa' | 'fix' | 'rev' | 'envin' | 'accin' | 'epd';

export interface Transaction {
  id: string;
  month: MonthKey;
  day: number;
  label: string;
  amount: number;
  type: TxType;
  target: string;
  /** Bank account the money comes from (`var`, `env`) or goes to (`epa`); absent = the main account. */
  accountId?: string;
  /** Imported from a bank file (spec 0013): the bank account the file belongs to, which can differ from `accountId` (envelope, box account). */
  importAccountId?: string;
  /** Imported transactions only: fingerprint of the file line (date + amount + label) and its rank among identical lines (spec 0013, RG20, RG21). */
  fingerprint?: string;
  rank?: number;
  /** Category given by the bank aggregator (Linxo), kept as information only: not part of the fingerprint (spec 0013, RG37). */
  category?: string;
  /** Written summary of this operation (spec 0047): at most 500 characters, trimmed, line breaks kept, absent when empty. Information only: touches no figure, not part of the fingerprint. Follows the operation, never copied to another month. Replaces the former `detail` (spec 0051). */
  annotation?: string;
  /** Real date at the bank, `YYYY-MM-DD` (imported entries): balances rank and date the entry by it; the budget follows `month`. Absent = `month`/`day` (spec 0015, RG1, RG2). */
  bankDate?: string;
  /** `env` expenses only: `especes` = paid with the cash of the envelope (spec 0026, RG5, RG6). Absent = `virtuel`. */
  payMode?: PayMode;
  /**
   * Account of savings the operation is « affectée » to (spec 0028): a `var`, `fix` or `rev` operation that leaves the budget figures and is
   * listed in the detail of that account, WITHOUT moving any money (its own account and its bank balances are untouched). Absent = counted in the budget.
   */
  assignedAccountId?: string;
  /**
   * Key of the ONE transfer line (spec 0050, RG36) the operation is associated with: a `var`, `fix` or `rev` operation assigned to the target account of a
   * « transfert entre comptes » of its month. Only the operations carrying a line's key count in that line's actual and rest. Absent = not associated.
   * Ignored (never erased) when the line is gone; never copied to another month and never set by the import.
   */
  transferLineKey?: string;
  /**
   * « Hors budget » (spec 0031): a `var`, `fix` or `rev` operation that leaves the budget figures WITHOUT any savings account (money that is not the user's,
   * e.g. a pooled gift). Same effect as an assignment on every figure and balance. Only ever `true`; absent = counted. Exclusive with `assignedAccountId`.
   */
  offBudget?: true;
  /** Flagged by the user to find it again through the filter of the Saisie screen. Information only: touches no figure. Only ever `true`; absent = not flagged. */
  flagged?: true;
  /** Category of the expense (spec 0046): id of a `BudgetData.categories` entry, for `var`, `env`, `fix` and `epd` only. Absent = « Sans catégorie ». Not the Linxo `category` text. */
  categoryId?: string;
  /** `rev` and `envin` entries only: who paid (free text, facultative). Information only: not part of the fingerprint nor of any figure (spec 0016, RG3). */
  source?: string;
}

/** The trace of one line of the bank file on a transfer: its import key and its date at the bank (spec 0016, RG11). */
export interface ImportTrace {
  importAccountId: string;
  fingerprint: string;
  rank: number;
  /** `YYYY-MM-DD`. */
  bankDate: string;
}

/**
 * The budget item a transfer stands for (spec 0019, RG10, RG14): a savings/investment line or a `var` line of a dedicated account
 * (`line`, by key), or an envelope (`env`, by id). Absent = a transfer with no budget item (cash withdrawal, plain transfer).
 */
export type MovementTarget = { kind: 'line'; key: string } | { kind: 'env'; id: string };

/**
 * « Transfert » (spec 0019): money that moves from one of the user's accounts to another (withdrawal, internal transfer, savings
 * payment, envelope funding), created by the CSV import (spec 0013, RG10a) or typed in the Saisie screen. A real entry: it debits
 * the source account and credits the destination on its day, in the real balance. Not a `Transaction`.
 */
export interface AccountMovement {
  id: string;
  month: MonthKey;
  day: number;
  label: string;
  /** Positive. */
  amount: number;
  /** Account debited, or `ENVELOPES_ID` (« Enveloppes (global) »): the credit of an envelope's account whose debit was the global one (spec 0016, RG27). */
  fromAccountId: string;
  /**
   * Account credited, or `ENVELOPES_ID`: a debit « vers enveloppes », no account credited (spec 0016, RG25). Or `CASH_ID` (« Espèces »): a cash
   * withdrawal, the source account is debited and no account is credited (spec 0037, RG1).
   */
  toAccountId: string;
  importAccountId?: string;
  fingerprint?: string;
  rank?: number;
  category?: string;
  /** Written summary of this transfer (spec 0047), same rule as `Transaction.annotation`. */
  annotation?: string;
  /** Real date at the bank (spec 0015, RG1); absent = `month`/`day`. */
  bankDate?: string;
  /**
   * Budget items this transfer stands for, in `month` (spec 0019, RG10; a list since spec 0045, RG3): the rest of an item (spec 0043) counts what it
   * already sent. An envelope or a savings/investment line: one target. Dedicated variable lines: one or several. Absent = none.
   */
  targets?: MovementTarget[];
  /**
   * Trace of the CREDIT face of an internal transfer imported from the file (spec 0016, RG11). The flat fields above (`importAccountId`, `fingerprint`,
   * `rank`, `bankDate`) are the trace of the DEBIT face; a movement made from a credit alone has no flat trace, only this one, and its `bankDate` is
   * that of the credit. Debit trace + credit trace = « Lié »; one of them = « Une face ».
   */
  creditTrace?: ImportTrace;
  /**
   * « Simple passage » (spec 0054): the money only goes through the account to reach another one (e.g. savings → main account → works account).
   * Such a transfer counts nowhere on a savings line: not received (« Viré »), not passed on (« Dépensé »). Also used to cancel a transfer out against its
   * return. Absent = false.
   */
  passThrough?: boolean;
}

/**
 * Which account of the app an account of the bank file belongs to (spec 0013, RG32): the pair (account name, connection name)
 * of the file, as it is written there, is matched to a bank account; `accountId: null` means « Ne pas importer ».
 */
export interface ImportAccountLink {
  id: string;
  accountName: string;
  connectionName: string;
  accountId: string | null;
}

/** Where an imported line goes: a `var` line or a fixed/credit `line` (stable key), an envelope (id), a bank account (id; withdrawals and internal transfers) or a `savings` (`epa`) line of the account (key; spec 0035). */
export type ImportTarget = { kind: 'var'; key: string } | { kind: 'line'; key: string } | { kind: 'env'; id: string } | { kind: 'account'; id: string } | { kind: 'savings'; key: string };

/** What an imported debit is: `depense` and `externe` become a `Transaction`, `retrait` and `interne` an `AccountMovement` (spec 0013, RG9). */
export type ImportNature = 'depense' | 'retrait' | 'interne' | 'externe' | 'revenu' | 'recu';

/** Remembered rule « label contains X → nature and target » (spec 0013, RG18). `pattern` is stored normalized. */
export interface ImportRule {
  id: string;
  pattern: string;
  nature: ImportNature;
  /** Absent for a rule « Virement reçu » (`recu`): it only presets the nature (spec 0015, RG19a). */
  target?: ImportTarget;
  /** Category the rule presets on the imported line (spec 0046, RG14). Absent = « Sans catégorie ». */
  categoryId?: string;
}

/** Indicative budget of a category for one month (spec 0054, RG1): amount in euros, >= 0. At most one per (category, month). */
export interface CategoryBudget {
  categoryId: string;
  month: MonthKey;
  amount: number;
}

/** A category of expenses (spec 0046, RG1, RG3): stable id, unique name, hue given at creation and never edited. */
export interface Category {
  id: string;
  name: string;
  /** OKLCH hue of the category's dot. */
  hue: number;
  /** Emoji chosen for the category; absent = the one suggested by `categoryEmoji` from its name. */
  emoji?: string;
  /** Parent category (spec 0068): absent = first level. One level only; an unknown parent is ignored (`parentIdOf`). */
  parentId?: string;
}

/**
 * Kind of a bank account (spec 0010). It decides the group of the account in the year closing.
 * `enveloppe` (spec 0011) is the account of one envelope: created and kept up to date with it, never chosen by hand.
 */
export type AccountKind = 'courant' | 'epargne' | 'invest' | 'enveloppe';

/** A bank account (principal, Espèces, Swile…). Not to be confused with savings/investment lines. */
export interface BankAccount {
  id: string;
  name: string;
  /** OKLCH hue of the account's dot. */
  hue: number;
  /** Visual only, chosen for a savings account (spec 0062, RG13, RG19); absent = none. Kept if the account changes kind (RG20). */
  emoji?: string;
  /** Exactly one account is the main one. */
  isDefault: boolean;
  /** Amount on the 1st day of `openingMonth`. */
  openingBalance: number;
  openingMonth: MonthKey;
  /** False: the account's operations are left out of the monthly budget figures (still counted in its balance). */
  inBudget: boolean;
  archived: boolean;
  /** Kind of account; absent = not decided yet, read as `courant` (spec 0010, RG1). */
  kind?: AccountKind;
  /** Account of kind `enveloppe` only: the envelope it belongs to. Kept after the envelope is deleted, so its past allocations stay in the history (spec 0011). */
  envelopeId?: string;
  /** The user has entered (or dismissed) the opening balance; drives the reminder banner. */
  openingConfirmed?: boolean;
  /** Joint account: left out of « Disponible sur les comptes courants » on the accounts screen. Absent = false. */
  joint?: boolean;
  /** Favourite account: listed in the « Favoris » tab of the accounts screen. Absent = false. */
  favorite?: boolean;
}

/** Where a transfer goes: another bank account, or a savings/investment line. Absent = informative only. */
export type TransferTarget = { kind: 'bank'; id: string } | { kind: 'saving'; key: string };

export interface Transfer {
  id: string;
  name: string;
  amount: number;
  /** Bank account the transfer leaves. */
  fromAccountId: string;
  to?: TransferTarget;
}

export interface PlannedItem {
  id: string;
  year: number;
  /** 0 = janvier … 11 = décembre */
  month: number;
  label: string;
  amount: number;
  /** Envelope that pays the expense; empty when it has none, or when a savings line pays it (`savingsKey`). */
  envelopeId: string;
  /** Key of the medium-term savings line that pays the expense (spec 0062, RG1). Set = the source is this line and `envelopeId` is empty. */
  savingsKey?: string;
}

export interface YearClose {
  closed: boolean;
  /** `acc:<lineKey>`, `env:<envelopeId>` or `bank:<accountId>` → adjusted base for 1 January of the next year. */
  overrides: Record<string, number>;
}

/**
 * A traced correction of a bank account: « écart constaté » between its bank statement and the real balance
 * (spec 0009, RG65, RG66). Never deleted nor edited: it is cancelled (`cancelledOn`) and a cancelled one never counts again.
 */
export interface Adjustment {
  id: string;
  accountId: string;
  /** Day of the statement it corrects, `YYYY-MM-DD`; the month it belongs to is its first 7 characters. */
  date: string;
  /** Signed: positive adds money to the account, negative removes some. Never 0. */
  amount: number;
  label: string;
  /** Day it was created, `YYYY-MM-DD`. */
  createdOn: string;
  /** Day it was cancelled; absent = active. */
  cancelledOn?: string;
}

/**
 * A correction of the cash balance of an envelope (spec 0026, RG28): the cash is informative and not traced, so the user types the balance he
 * really has and the application records the difference, dated the day it is typed. It touches neither the virtual balance nor any account.
 */
export interface CashAdjustment {
  id: string;
  envelopeId: string;
  /** Day of the adjustment (the day it was made), `YYYY-MM-DD`. */
  date: string;
  /** Signed: positive adds cash, negative removes some. Never 0. */
  amount: number;
}

export interface Settings {
  emergencyAccounts: string[];
  emergencyTarget: number;
  investTarget: number;
  savingsRateTarget: number;
  /** Savings/investment lines counted for the « Investir » goal (spec 0025); absent = every `inv` line. */
  investAccounts?: string[];
  /** Due date of the emergency fund goal, `YYYY-MM-DD`; absent = to be defined (spec 0025). */
  emergencyDue?: string;
  /** Due date of the « Investir » goal, `YYYY-MM-DD`; absent = to be defined (spec 0025). */
  investDue?: string;
  /** Spec 0032, RG15: the three goals above have been turned into `BudgetData.goals`. The fields above are never read again. */
  goalsMigrated?: true;
  /** Start of the budget, `YYYY-MM-DD` (spec 0039, RG2): start of the period of the first month and date of the opening balances. Absent = the 1st of the first month. */
  startDate?: string;
}

/** The four kinds of annual goal (spec 0032): amount on accounts, savings rate, spending ceiling, amount saved during the year. */
export type GoalKind = 'amount' | 'rate' | 'cap' | 'saved';

/** What a spending ceiling watches: a whole block of expenses, one section of a block, or one line (spec 0032, RG4). */
export type GoalScope =
  | { kind: 'block'; block: 'cre' | 'fix' | 'var' }
  | { kind: 'section'; block: 'cre' | 'fix' | 'var'; section: string }
  | { kind: 'line'; key: string };

/** An annual goal (spec 0032, RG1). The kind and the scope of a ceiling never change after creation. */
export interface Goal {
  id: string;
  /** Calendar year, January to December. */
  year: number;
  kind: GoalKind;
  name: string;
  /** Always > 0; a percentage (≤ 100) for a savings rate. */
  target: number;
  /** `amount` goals only: due date `YYYY-MM-DD`, absent = to be defined. */
  due?: string;
  /** `amount` and `saved` goals: keys of the `epa` / `inv` lines taken into account. */
  accounts?: string[];
  /**
   * Spec 0063: « fonds de secours » mark of an `amount` goal, at most one `true` per year. `false` = the mark was given to another goal;
   * absent = never marked. The difference keeps the loading step from marking the migrated goal again (RG4).
   */
  emergency?: boolean;
  /** `cap` goals only. */
  scope?: GoalScope;
  /** Creation order; goals of a year are shown by increasing position. */
  position: number;
}

/** The 7 blocks of a simulation: the 6 budget blocks plus « Enveloppes », which a simulation holds as free lines (spec 0034, RG1). */
export type SimBlockKey = BlockKey | 'env';

/** A line of a simulation: free text and a monthly amount, linked to nothing real (spec 0034, RG2). */
export interface SimulationRow {
  id: string;
  block: SimBlockKey;
  /** Free, may be empty. */
  name: string;
  /** Monthly amount as typed (« 1 234,5 »). Empty = 0, unreadable = 0 (spec 0034, RG2, RG3). Read by `simulationAmount`. */
  amount: string;
}

/** A saved simulation: a sandbox month that never touches the real budget (spec 0034). */
export interface Simulation {
  id: string;
  name: string;
  notes: string;
  /** In display order. */
  rows: SimulationRow[];
}

/**
 * Money put aside outside the budget (saving challenge, cash box...), noted in the closing of a year (spec 0065). It is information only: no balance
 * reads it. Unrelated to the « hors budget » marker of an operation (spec 0031).
 */
export interface YearExtra {
  id: string;
  /** Year of the closing where it was typed (RG1). */
  year: number;
  label: string;
  /** Always > 0, to the cent (RG4). */
  amount: number;
  payMode: PayMode;
}

export interface BudgetData {
  version: 1;
  /**
   * First month managed in the app; earlier months only exist as imported history.
   * `null` until the « Démarrage » assistant has created the first month.
   */
  firstMonth: MonthKey | null;
  template: Template;
  months: Record<MonthKey, MonthData>;
  envelopes: Envelope[];
  /** Bank accounts: always one main account and the « Espèces » account. */
  accounts: BankAccount[];
  envHistory: Record<MonthKey, Record<string, EnvHistory>>;
  /**
   * Statement balance of an epa/inv line (line key) at the end of a month. Imported history before the first month, and the starting balances of the assistant (ADR 0001).
   * For the months of the budget it is no longer written: the statement of the dedicated account replaces it (`MonthData.accountBalances`, spec 0041, RG23).
   */
  statements: Record<MonthKey, Record<string, number>>;
  transactions: Transaction[];
  transfers: Transfer[];
  /** Movements between the user's accounts (spec 0013). Absent = none. */
  accountMovements?: AccountMovement[];
  /** Remembered attachment rules of the CSV import (spec 0013). Absent = none. */
  importRules?: ImportRule[];
  /** Matches between the accounts of the imported file and the accounts of the app (spec 0013). Absent = none. */
  importAccountLinks?: ImportAccountLink[];
  /** Corrections of bank accounts (spec 0009). Absent = none. */
  adjustments?: Adjustment[];
  /** Corrections of the cash balance of an envelope (spec 0026, RG27 to RG34). Absent = none. */
  cashAdjustments?: CashAdjustment[];
  /**
   * Categories of expenses (spec 0046), in display order. Absent = never initialised (the default list is created on load, RG2);
   * an empty list is a list the user emptied, which is not created again.
   */
  categories?: Category[];
  /** Indicative budgets of the categories, by month (spec 0054). Absent or no entry for a (category, month) = no budget (RG3, RG11). */
  categoryBudgets?: CategoryBudget[];
  /** Annual goals (spec 0032). Absent = none (or data saved before the goals existed, see `Settings.goalsMigrated`). */
  goals?: Goal[];
  /** Saved simulations, most recent first (spec 0034). Absent = none. */
  simulations?: Simulation[];
  planned: PlannedItem[];
  closes: Record<string, YearClose>;
  /** Additions outside the budget noted in the year closings, in typing order (spec 0065). Absent = none. */
  yearExtras?: YearExtra[];
  settings: Settings;
}

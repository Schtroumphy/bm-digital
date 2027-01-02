import { CASH_ACCOUNT_ID, kindOf } from './bank';
import { isLineLinked, savingsLines } from './accountKind';
import { envelopeCash } from './envelopeCash';
import { monthKey, round2 } from './format';
import { closeKey, Ledger } from './ledger';
import type { AccountKind, BankAccount, BudgetData, MonthKey } from './types';

/*
 * Rows of the year closing (spec 0010). Each amount appears in one group only:
 * a bank account is in the group of its kind, and a savings/investment line tied to
 * an account is represented by that account.
 */

export type ClosingGroupId = AccountKind;

export interface ClosingRow {
  /** Key of the adjustment (`bank:` or `acc:`; `env:` only in closings saved before spec 0011): never renamed, so saved closings stay valid (RG13). */
  id: string;
  name: string;
  /** Balance at 31 December, as computed. */
  calc: number;
  /** Base of 1 January: the computed balance, or the saved adjustment. */
  val: number;
  adj: number;
  /** The row is a bank account (dot shown). */
  account?: BankAccount;
  /** A savings/investment line that is tied to no account (RG11, Q7). */
  unlinked?: boolean;
  /** The row is the account of an archived envelope: its archive month (spec 0070, RG20). */
  archivedFrom?: MonthKey;
  /** Envelope rows: cash balance at 31 December, apart from the account (spec 0026): outside the budget, in no total of balances. */
  cash?: number;
}

export interface ClosingGroup {
  id: ClosingGroupId;
  title: string;
  rows: ClosingRow[];
  tcalc: number;
  tval: number;
  tadj: number;
  /** Cash of the group's envelopes: 0 outside the envelopes. */
  tcash: number;
}

export interface ClosingView {
  groups: ClosingGroup[];
  total: number;
  /** Number of balances adjusted compared to the calculation. */
  nAdj: number;
  /** Cash of the envelopes, not in `total`. */
  cash: number;
}

/** Display order of the groups (spec 0010, Design). */
export const CLOSING_TITLES: Record<ClosingGroupId, string> = {
  courant: 'Comptes bancaires',
  epargne: 'Épargnes',
  enveloppe: 'Enveloppes',
  invest: 'Investissements',
};
const ORDER: ClosingGroupId[] = ['courant', 'epargne', 'enveloppe', 'invest'];

type RawRow = Pick<ClosingRow, 'id' | 'name' | 'calc' | 'account' | 'unlinked' | 'archivedFrom' | 'cash'>;

/** Groups of the closing of `year`, empty groups left out (RG9 to RG14). */
export function closingView(d: BudgetData, ledger: Ledger, year: number): ClosingView {
  const dec = monthKey(year, 11);
  const overrides = d.closes[year]?.overrides ?? {};
  const raw: Record<ClosingGroupId, RawRow[]> = { courant: [], epargne: [], enveloppe: [], invest: [] };

  // Bank accounts, the accounts of the envelopes included (one row per envelope, spec 0011, RG14): archived ones stay while they have a balance to carry over (RG12).
  for (const a of d.accounts) {
    if (a.id === CASH_ACCOUNT_ID) continue; // reserved and hidden: it holds no money (spec 0037, RG21)
    const r = ledger.bankMonth(a.id, dec);
    const envelope = d.envelopes.find(e => e.accountId === a.id);
    const cash = envelope ? round2(envelopeCash(d, envelope.id, dec)) : 0;
    if (!r || (a.archived && r.balance === 0 && cash === 0)) continue;
    // Archived envelopes stay listed, even at 0 (spec 0070, RG20).
    const archivedFrom = envelope?.archive?.from;
    raw[kindOf(a)].push({ id: closeKey('bank', a.id), name: a.name, calc: r.balance, account: a, ...(archivedFrom ? { archivedFrom } : {}), ...(envelope ? { cash } : {}) });
  }
  // Savings/investment lines: a linked one is represented by its account (RG10); the others keep their own row (RG11).
  for (const l of savingsLines(d)) {
    if (isLineLinked(d, l)) continue;
    raw[l.block === 'epa' ? 'epargne' : 'invest'].push({ id: closeKey('acc', l.key), name: l.name, calc: ledger.accMonth(l.key, dec)?.balance ?? 0, unlinked: true });
  }

  let nAdj = 0;
  const groups = ORDER.map((id): ClosingGroup => {
    const rows = raw[id].map((r): ClosingRow => {
      const val = overrides[r.id] ?? r.calc;
      const adj = round2(val - r.calc);
      if (adj) nAdj++;
      return { ...r, val, adj };
    });
    const tcalc = round2(rows.reduce((s, r) => s + r.calc, 0));
    const tval = round2(rows.reduce((s, r) => s + r.val, 0));
    const tcash = round2(rows.reduce((s, r) => s + (r.cash ?? 0), 0));
    return { id, title: CLOSING_TITLES[id], rows, tcalc, tval, tadj: round2(tval - tcalc), tcash };
  }).filter(g => g.rows.length > 0);
  const cash = round2(groups.reduce((s, g) => s + g.tcash, 0));
  return { groups, total: round2(groups.reduce((s, g) => s + g.tval, 0)), nAdj, cash };
}

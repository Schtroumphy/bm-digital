import { envelopeAccountAt, isTransactionInBudget } from './bank';
import { provisionMoves } from './envelopeArchive';
import { envelopeCash, envelopeTotal } from './envelopeCash';
import { cashHistory, type HistoryRow } from './envelopeHistory';
import { addMonths, compareMonths, parseMonth, round2 } from './format';
import { closeKey, envelopeEntries, isCashPaid, sumTx, type Ledger } from './ledger';
import { inPeriod } from './periods';
import type { BudgetData, Envelope, MonthKey, Transaction } from './types';

/*
 * The Provision of an envelope for a month, line by line, virtual on one side and cash on the other (spec 0070, RG26). It explains the figures of
 * `Ledger` and `envelopeCash` without changing them: the lines of each side add up to the amount shown on the card.
 */

export interface ProvisionLine {
  label: string;
  /** Signed. */
  amount: number;
}

export interface ProvisionSide {
  /** The first line is the balance at the start of the month. */
  lines: ProvisionLine[];
  /** Balance at the end of the month. */
  end: number;
}

export interface ProvisionDetail {
  virtual: ProvisionSide;
  /** Null when there is no cash at all in the month. */
  cash: ProvisionSide | null;
  /** The Provision: virtual + cash. */
  total: number;
}

const cashOf = (rows: HistoryRow[], kind: HistoryRow['kind']) => rows.filter(r => r.kind === kind).reduce((s, r) => s + r.amount, 0);

/** The lines of one side: a zero line is left out unless it is `always` shown. */
function lineList() {
  const lines: ProvisionLine[] = [];
  const add = (label: string, amount: number, always = false) => {
    if (always || round2(amount) !== 0) lines.push({ label, amount: round2(amount) || 0 }); // never « -0 »
  };
  return { lines, add, sum: () => lines.reduce((s, l) => s + l.amount, 0) };
}

function virtualSide(d: BudgetData, ledger: Ledger, e: Envelope, m: MonthKey): ProvisionSide {
  const em = ledger.envMonth(e.id, m);
  const end = em?.balance ?? 0;
  const previous = ledger.envMonth(e.id, addMonths(m, -1))?.balance ?? 0;
  const history = d.firstMonth !== null && compareMonths(m, d.firstMonth) < 0;
  const account = history ? undefined : envelopeAccountAt(d, e, m);
  const keep = account || history ? () => true : (t: Transaction) => isTransactionInBudget(d, t);
  const spent = history ? em?.spent ?? 0 : sumTx(d, m, 'env', e.id, t => !isCashPaid(t) && keep(t));
  const entries = history ? 0 : envelopeEntries(d, m, e.id, keep);
  const moves = account ? provisionMoves(d, e.id).filter(x => inPeriod(d, m, x.date)) : [];
  const sumOf = (positive: boolean) => moves.filter(x => x.amount > 0 === positive).reduce((s, x) => s + x.amount, 0);

  const { lines, add, sum } = lineList();
  add('Solde de début de mois', previous, true);
  if (em) {
    // What the calculation started the month from, against what was left the month before.
    if (em.start === Math.max(0, previous)) add('Dépassement remis à 0', em.start - previous);
    else {
      const { year, month } = parseMonth(m);
      const closed = month === 0 && d.closes[year - 1]?.closed && d.closes[year - 1].overrides[account ? closeKey('bank', e.accountId) : closeKey('env', e.id)] !== undefined;
      add(account?.openingMonth === m ? 'Solde de départ du compte' : closed ? `Reprise du solde à la clôture ${year - 1}` : 'Reprise de solde', em.start - previous);
    }
  }
  add('Alloué', em?.alloc ?? 0, true);
  // Only the calculation by account takes the cash part out of the virtual balance.
  add('Passé en espèces', account ? -(d.months[m]?.cashPart?.[e.id] ?? 0) : 0);
  add('Dépenses', -spent, true);
  add('Remboursements et entrées', entries);
  add('Virements sortants (enveloppe archivée)', sumOf(false));
  add('Virements reçus d’une enveloppe archivée', sumOf(true));
  // Only an imported history or a balance stated for a month can differ from the sum of the moves.
  add(em ? 'Solde repris de l’historique' : 'Mois non calculé', end - sum());
  return { lines, end };
}

function cashSide(d: BudgetData, e: Envelope, m: MonthKey): ProvisionSide | null {
  const before = addMonths(m, -1);
  const end = envelopeCash(d, e.id, m);
  // Cash of the month: what the cash list holds at the end of `m` and did not hold the month before.
  const rows = cashHistory(d, e.id, m);
  const rowsBefore = cashHistory(d, e.id, before);
  const move = (kind: HistoryRow['kind']) => cashOf(rows, kind) - cashOf(rowsBefore, kind);
  /** What the floor of the cash balance at 0 added, at the end of a month. */
  const floored = (list: HistoryRow[]) => Math.max(0, list.at(-1)?.balance ?? 0) - (list.at(-1)?.balance ?? 0);

  const { lines, add } = lineList();
  add('Solde de début de mois', envelopeCash(d, e.id, before), true);
  add('Espèces de départ', move('opening'));
  add('Part de l’allocation', move('movement'));
  add('Dépenses', move('expense'));
  add('Ajustements', move('adjustment'));
  add('Espèces ramenées à 0', floored(rows) - floored(rowsBefore));
  return end === 0 && lines.every(l => l.amount === 0) ? null : { lines, end };
}

export function provisionDetail(d: BudgetData, ledger: Ledger, envelopeId: string, m: MonthKey): ProvisionDetail {
  const e = d.envelopes.find(x => x.id === envelopeId);
  const virtual = e ? virtualSide(d, ledger, e, m) : { lines: [], end: 0 };
  const cash = e ? cashSide(d, e, m) : null;
  return { virtual, cash, total: envelopeTotal(virtual.end, cash?.end ?? 0) };
}

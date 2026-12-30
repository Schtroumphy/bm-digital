import { boursoBankPurchaseDate } from '../domain/bankLabels';
import { normalizeLabel, type StatementError, type StatementReading, type StatementRow } from '../domain/statement';
import { isoDate, lastDigits, parseSpacedAmount, tokenize } from './csv';

/*
 * Reader of the BoursoBank export (spec 0059, RG11 to RG14). UTF-8 with a byte order mark, separator `;`, dates `AAAA-MM-JJ`.
 * Two columns are named « Solde »: the first one is the signed amount of the operation, the second the balance (ignored).
 */

const CONNECTION = 'BoursoBank';

const COLUMNS = {
  date: 'date operation',
  label: 'libelle',
  suggested: 'libelle suggere',
  category: 'categorie',
  amount: 'solde',
  number: 'numero compte',
  account: 'libelle compte',
} as const;
type Column = keyof typeof COLUMNS;
const REQUIRED: readonly Column[] = ['date', 'label', 'amount', 'number', 'account'];

/** Index of each column of a header line, the first one when a name appears twice (RG12); null when it is not the header. */
function readHeader(fields: string[]): Partial<Record<Column, number>> | null {
  const cells = fields.map(normalizeLabel);
  const columns: Partial<Record<Column, number>> = {};
  for (const column of Object.keys(COLUMNS) as Column[]) {
    const i = cells.indexOf(COLUMNS[column]);
    if (i >= 0) columns[column] = i;
  }
  return REQUIRED.every(c => columns[c] !== undefined) ? columns : null;
}

const recordsOf = (text: string) => tokenize(text.replace(/^\uFEFF/, ''), ';');

/** Whether the first line is the header of this bank (RG2). */
export const isBoursoBank = (text: string): boolean => {
  const first = recordsOf(text.slice(0, 2000))[0];
  return !!first && readHeader(first.fields) !== null;
};

export function parseBoursoBankStatement(text: string): StatementReading {
  const [header, ...records] = recordsOf(text);
  const columns = header && readHeader(header.fields);
  if (!columns) {
    return {
      format: 'boursobank', rows: [], errors: [],
      fileError: 'Le contenu ne correspond pas au format BoursoBank : la première ligne doit contenir les colonnes Date Opération, Libellé, Solde, Numéro Compte et Libellé Compte.',
    };
  }
  const lastRequired = Math.max(...REQUIRED.map(c => columns[c]!));
  const rows: StatementRow[] = [];
  const errors: StatementError[] = [];
  records.forEach((r, i) => {
    const record = i + 1;
    const fail = (reason: string) => errors.push({ record, reason });
    if (r.unterminated) return fail('opération tronquée (guillemet non fermé) : la suite du fichier est perdue, vérifiez le fichier');
    if (r.fields.length <= lastRequired) return fail('opération tronquée (colonnes manquantes)');
    const cell = (c: Column) => (columns[c] === undefined ? '' : (r.fields[columns[c]!] ?? '').trim());
    const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cell('date'));
    const date = day && isoDate(+day[1], +day[2], +day[3]);
    if (!date) return fail('date invalide');
    const raw = cell('label');
    if (!raw) return fail('libellé vide');
    const [number, account] = [lastDigits(cell('number')), cell('account')];
    if (!number || !account) return fail('numéro ou libellé de compte manquant');
    const signed = parseSpacedAmount(cell('amount'));
    if (signed === null || signed === 0) return fail('montant invalide');
    const purchaseDate = boursoBankPurchaseDate(raw);
    rows.push({
      format: 'boursobank', date, label: cell('suggested') || raw, notes: raw, category: cell('category'), ...(purchaseDate ? { purchaseDate } : {}),
      accountName: `${account} (x${number})`, connectionName: CONNECTION, amount: Math.abs(signed), direction: signed < 0 ? 'debit' : 'credit',
    });
  });
  return { format: 'boursobank', rows, errors };
}

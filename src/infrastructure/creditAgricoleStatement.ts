import { creditAgricoleText } from '../domain/bankLabels';
import { normalizeLabel, type StatementError, type StatementReading, type StatementRow } from '../domain/statement';
import { lastDigits, parseFrenchDate, parseSpacedAmount, tokenize } from './csv';

/*
 * Reader of the Crédit Agricole export (spec 0059, RG6 to RG10). Separator `;`. After a preamble, one section per account: a title
 * « … carte n° NNN », then either a header and a list of operations, or « Aucune opération ». The « Libellé » cell holds several lines.
 * Pure: decoded text in, `StatementReading` out (the Windows-1252 decoding is done by the caller).
 */

const CONNECTION = 'Crédit Agricole';
/** « Compte de Dépôt carte n° 123 » : the name of the account and its number. */
const TITLE = /^(.+?)\s+(?:carte\s+)?n°\s*(\d[\d ]*)$/i;

const isHeader = (fields: string[]): boolean => {
  const cells = fields.map(f => normalizeLabel(f).replace(/’/g, "'"));
  return cells[0] === 'date d\'operation' && cells[1] === 'libelle' && (cells[2] ?? '').startsWith('debit') && (cells[3] ?? '').startsWith('credit');
};

/** Whether the text has the header line of a list of operations of this bank (RG2). */
export const isCreditAgricole = (text: string): boolean => tokenize(text, ';').some(r => isHeader(r.fields));

export function parseCreditAgricoleStatement(text: string): StatementReading {
  const records = tokenize(text, ';');
  const rows: StatementRow[] = [];
  const errors: StatementError[] = [];
  let account: string | null = null;
  let inTable = false;
  let headerSeen = false;
  let record = 0;

  for (const r of records) {
    const first = (r.fields[0] ?? '').trim();
    if (isHeader(r.fields)) {
      inTable = true;
      headerSeen = true;
      continue;
    }
    // Inside a list, a record is an operation when it starts with a date or has the columns of one; anything else ends the list.
    const operation = inTable && (/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(first) || r.fields.length >= 4 || r.unterminated);
    if (!operation) {
      inTable = false;
      const title = TITLE.exec(first);
      if (title) account = `${title[1].replace(/\s+/g, ' ')} (x${lastDigits(title[2])})`;
      continue;
    }

    record++;
    const fail = (reason: string) => errors.push({ record, reason });
    if (r.unterminated) {
      fail('opération tronquée (guillemet non fermé) : la suite du fichier est perdue, vérifiez le fichier');
      continue;
    }
    const [, labelCell = '', debit = '', credit = ''] = r.fields.map(f => f.trim());
    const date = parseFrenchDate(first);
    const lines = labelCell.split('\n').map(l => l.trim()).filter(Boolean);
    if (!date) fail('date invalide');
    else if (lines.length === 0) fail('libellé vide');
    else if (!account) fail('compte non identifié (titre « … n° … » absent)');
    else if ((debit === '') === (credit === '')) fail('une seule des colonnes Débit et Crédit doit être remplie');
    else {
      const amount = parseSpacedAmount(debit || credit);
      if (amount === null || amount === 0) fail('montant invalide');
      else {
        rows.push({
          format: 'credit_agricole', date, ...creditAgricoleText(lines), notes: lines.join('\n'), category: '',
          accountName: account, connectionName: CONNECTION, amount: Math.abs(amount), direction: debit ? 'debit' : 'credit',
        });
      }
    }
  }
  if (!headerSeen) {
    return {
      format: 'credit_agricole', rows: [], errors: [],
      fileError: 'Le contenu ne correspond pas au format Crédit Agricole : aucune ligne « Date d’opération ; Libellé ; Débit euros ; Crédit euros ».',
    };
  }
  return { format: 'credit_agricole', rows, errors };
}

/*
 * A bank statement once read (spec 0013): the lines of a file, whatever its format. Pure helpers shared by the
 * reader (infrastructure) and the import use cases (application): label normalization and fingerprint.
 */

/** The exports that can be read (spec 0059). A row with no format is a Linxo one, the only format before that spec. */
export type StatementFormat = 'linxo' | 'credit_agricole' | 'boursobank';

export const FORMAT_LABEL: Record<StatementFormat, string> = { linxo: 'Linxo', credit_agricole: 'Crédit Agricole', boursobank: 'BoursoBank' };

/** Mark put in front of the fingerprint of a bank statement line. A Linxo one has none, so the fingerprints already stored stay valid (spec 0059, RG28). */
const FINGERPRINT_PREFIX: Record<StatementFormat, string> = { linxo: '', credit_agricole: 'ca#', boursobank: 'bb#' };

/** Whether a stored fingerprint was written from a bank statement, not from a Linxo export (spec 0059, RG34). */
export const isBankFingerprint = (fingerprint: string): boolean => /^(ca|bb)#/.test(fingerprint);

export const isBankRow = (row: { format?: StatementFormat }): boolean => row.format !== undefined && row.format !== 'linxo';

/** One debit or credit of the file. */
export interface StatementRow {
  /** Unique among the rows of several files read together; absent = the position in the reading (spec 0059). */
  id?: string;
  /** Export the row comes from; absent = Linxo. */
  format?: StatementFormat;
  /** `JJ/MM`: day of the purchase written in the label by the bank; information only, never stored (spec 0059, RG15, RG16). */
  purchaseDate?: string;
  /** `YYYY-MM-DD`. */
  date: string;
  /** « Libellé » column: what is shown in the preview and stored as the label of the transaction (RG31). */
  label: string;
  /** « Notes » column: the bank's raw text, often (RG31). Empty when absent. */
  notes: string;
  /** « Catégorie » column given by the aggregator; empty when absent. Information only (RG37). */
  category: string;
  /** « Nom du compte » and « Nom de la connexion »: which account of the file the line belongs to (RG32). */
  accountName: string;
  connectionName: string;
  /** Positive. */
  amount: number;
  direction: 'debit' | 'credit';
}

/** A record that could not be read; never imported (RG5). */
export interface StatementError {
  /** Number of the record in the file, starting at 1, the header not counted. */
  record: number;
  reason: string;
  /** Name of the file, when several are read together (spec 0059, RG5). */
  file?: string;
}

export interface StatementReading {
  /** Format the file was read with; absent when it was not recognised. */
  format?: StatementFormat;
  rows: StatementRow[];
  errors: StatementError[];
  /** The whole file is refused (no recognised header, empty file...): nothing is proposed (RG29). */
  fileError?: string;
}

/** Lowercase, no accents, whitespace and line breaks reduced to one space (RG20). */
export function normalizeLabel(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Complete label of a row: « Libellé » followed by « Notes » (RG31). It feeds the fingerprint, the rules and the nature detection. */
export const fullLabelOf = (row: Pick<StatementRow, 'label' | 'notes'>): string => `${row.label}\n${row.notes}`.trim();

/** Key of the account of the file a row belongs to: the pair (account name, connection name), as written in the file (RG32). */
export const accountPairKey = (accountName: string, connectionName: string): string => `${accountName.trim()}\u0001${connectionName.trim()}`;

/** A purchase date (« 21/10 ») or a masked card number (« X2222 », « 1234XXXXXX5678 ») in a label: what changes from one purchase to the next. */
const VARYING_PART = /\s*\b(?:\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|X\d{3,}|\d{4}[\dX*]{4,})\b/i;

/**
 * Text proposed for « Mémoriser la règle » (RG18): the « Libellé » (else the notes), cut before the first date or card
 * number so that the rule matches the next purchases too. The user can still edit it.
 */
export function suggestedPattern(row: Pick<StatementRow, 'label' | 'notes' | 'format'>): string {
  let base = (row.label.trim() || row.notes.trim()).replace(/\s+/g, ' ');
  // BoursoBank with no suggested label: « CARTE 16/12/26 SHOP CB*0000 » would be cut to « CARTE », which matches every card payment (spec 0059).
  if (row.format === 'boursobank') base = base.replace(/^CARTE \d{2}\/\d{2}\/\d{2} /i, '').replace(/ CB\*\d+$/i, '') || base;
  const at = base.search(VARYING_PART);
  // A label of a bank that starts with a long number (loan contract, spec 0059, RG24) is kept whole: the number is what tells the loans apart.
  return (at < 0 ? base : base.slice(0, at).trim()) || base;
}

/**
 * Fingerprint of a line: date + amount + normalized text; the category is left out (RG34, CA33a). The text of a Linxo line is its complete label
 * (label and notes). For a bank statement it is the raw text of the bank only (`notes`), never the computed label, so changing the label rules
 * creates no duplicate (spec 0059, RG28); the mark of the format keeps it apart from the other formats.
 */
export const fingerprintOf = (row: Pick<StatementRow, 'date' | 'amount' | 'label' | 'notes'> & Partial<Pick<StatementRow, 'direction' | 'format'>>): string =>
  // The sense enters the fingerprint of a credit only, so the fingerprints already stored for debits stay valid (spec 0015, RG20).
  `${FINGERPRINT_PREFIX[row.format ?? 'linxo']}${row.direction === 'credit' ? '+' : ''}${row.date}|${row.amount.toFixed(2)}|${normalizeLabel(isBankRow(row) ? row.notes : fullLabelOf(row))}`;

/** An entry of money whose label or notes speak of a transfer (« virement », « vir »): only a hint, it qualifies nothing (spec 0013, RG62). */
export const isTransferReceived = (row: Pick<StatementRow, 'label' | 'notes'>): boolean => /\b(virement|vir)\b/.test(normalizeLabel(fullLabelOf(row)));

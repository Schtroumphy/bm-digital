/* What the readers of the bank exports share: splitting the text into records and reading dates and amounts. No dependency. */

export interface RawRecord {
  fields: string[];
  /** The text ended inside quotes: the record is cut (RG5). */
  unterminated: boolean;
}

/** Splits text into records of fields: quoted fields may hold line breaks and doubled quotes. Blank records are dropped. */
export function tokenize(text: string, separator: string): RawRecord[] {
  const records: RawRecord[] = [];
  let fields: string[] = [];
  let cur = '';
  let inQuotes = false;
  const endRecord = (unterminated: boolean) => {
    fields.push(cur);
    if (unterminated || fields.some(f => f.trim() !== '')) records.push({ fields, unterminated });
    fields = [];
    cur = '';
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c !== '"') cur += c;
      else if (text[i + 1] === '"') {
        cur += '"';
        i++;
      } else inQuotes = false;
    } else if (c === '"' && cur === '') inQuotes = true;
    else if (c === separator) {
      fields.push(cur);
      cur = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRecord(false);
    } else cur += c;
  }
  if (inQuotes) endRecord(true);
  else if (cur !== '' || fields.length) endRecord(false);
  return records;
}

/** `YYYY-MM-DD` when the day exists, else null. */
export function isoDate(year: number, month: number, day: number): string | null {
  const real = new Date(Date.UTC(year, month - 1, day));
  if (real.getUTCFullYear() !== year || real.getUTCMonth() !== month - 1 || real.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** « 28/03/2026 » → « 2026-03-28 ». */
export function parseFrenchDate(raw: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw.trim());
  return m ? isoDate(+m[3], +m[2], +m[1]) : null;
}

/** « 1 234,56 » → 1234.56, sign kept. Any space, non breaking ones included, separates thousands (spec 0059, RG9). Null when it is not an amount. */
export function parseSpacedAmount(raw: string): number | null {
  const s = raw.replace(/\s/g, '').replace('−', '-').replace('.', ',');
  if (!/^[+-]?\d+(,\d{1,2})?$/.test(s)) return null;
  return Math.round(parseFloat(s.replace(',', '.')) * 100) / 100;
}

/** Last 4 digits of an account number: the only part of it that is kept (spec 0059, RG18). */
export const lastDigits = (accountNumber: string): string => accountNumber.replace(/\D/g, '').slice(-4);

/*
 * Readable label and purchase date computed from the text a bank writes (spec 0059, RG15, RG17, RG21 to RG23). Pure functions:
 * the readers (infrastructure) give them the raw text, they know nothing of the file.
 */

export interface BankText {
  label: string;
  /** `JJ/MM`; absent when the text holds no date of purchase. */
  purchaseDate?: string;
}

/** Parts of a line are separated by ` - `, spaces included, so « Saint-Exemple » is never cut. */
const SEPARATOR = ' - ';

const clean = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** Lowercase, no accents: to compare the type of operation whatever its writing. */
const plain = (s: string): string => clean(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const CARD_NUMBER = /\bX\d{4}\b/g;
/** `JJ/MM` at the end of a text, not preceded by another part of a date. */
const FINAL_DAY = /(?:^|\s)(\d{2}\/\d{2})$/;

/**
 * Label and purchase date of a Crédit Agricole operation from the lines of its « Libellé » cell. The first line is the type of the
 * operation, the second holds the detail. The text is never split as a whole: its last lines can be a name or a town.
 */
export function creditAgricoleText(lines: readonly string[]): BankText {
  const [type = '', line2 = '', line3 = ''] = lines.map(clean);
  const parts = line2.split(SEPARATOR).map(clean);
  const last = parts[parts.length - 1];
  const fallback = clean(`${type} ${line2}`);
  const result = (label: string, purchaseDate?: string): BankText => ({ label: label || fallback, ...(purchaseDate ? { purchaseDate } : {}) });

  switch (plain(type)) {
    case 'paiement par carte': {
      const purchaseDate = FINAL_DAY.exec(parts[0])?.[1];
      // With no separator, the second line without the card number nor the date (RG21).
      return result(parts.length > 1 ? last : clean(line2.replace(CARD_NUMBER, '').replace(FINAL_DAY, '')), purchaseDate);
    }
    case 'avoir': {
      const card = /^CARTE\b/i.test(line2);
      const merchant = clean(line2.replace(/^CARTE\b/i, '').replace(CARD_NUMBER, '').replace(FINAL_DAY, ''));
      return result(merchant ? `Avoir ${merchant}` : '', card ? FINAL_DAY.exec(parts[0])?.[1] : undefined);
    }
    case 'cotisation':
      return result(clean(`Cotisation ${line2}`));
    case 'reglement':
      // The final date is a month (`MM/AA`).
      return result(clean(line2.replace(/\s\d{2}\/\d{2}(?:\/\d{2,4})?$/, '')));
    case 'prelevement': {
      // A debit of the bank itself: « … CRCA … - Crédit Agricole - WHAT IT IS -ECHEANCE … ».
      if (parts.length > 2 && plain(parts[1]) === 'credit agricole') return result(clean(parts[2].split(/-\s*ECHEANCE/i)[0]));
      return result(parts[1] ?? '');
    }
    case 'virement emis': {
      // The reason written on the third line, else who received it.
      const reason = line3 || last;
      return result(reason ? `Virement émis ${reason}` : '');
    }
    case 'virement en votre faveur':
      return result(parts[1] ? `Virement reçu ${parts[1]}` : '');
    case 'remboursement de pret':
      // The second line as it is, without its date: the contract number stays, it tells the loans apart (RG23).
      return result(clean(line2.replace(/(^|\s)\d{2}\/\d{2}\/\d{2}(?=\s|$)/g, ' ')));
    default:
      return result(fallback);
  }
}

/** Purchase date of a BoursoBank card payment, written « CARTE JJ/MM/AA » at the start of its « Libellé » (RG17). */
export const boursoBankPurchaseDate = (text: string): string | undefined => /^CARTE (\d{2}\/\d{2})\/\d{2}\b/i.exec(clean(text))?.[1];

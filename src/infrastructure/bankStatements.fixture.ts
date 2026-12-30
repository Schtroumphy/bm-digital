/* Invented exports, in the exact shape of the two banks (spec 0059). No real name, number or amount. */

const block = (date: string, label: string[], debit: string, credit: string) => `${date};"${label.join('\n')}\n\n\n\n";${debit};${credit};`;

const CA_HEADER = 'Date d\'opération;Libellé;Débit euros;Crédit euros;';
const HOLDER = 'MONSIEUR ALEX TEST';

export const CA_OPERATIONS = {
  card: block('28/12/2026', ['Paiement par carte', 'X0000 SUPERM VILLEX 24/12 - Super Exemple'], '50,00', ''),
  thousands: block('20/12/2026', ['Paiement par carte', 'X0000 GARAGE TEST 19/12 - Garage Éxemple'], '1\u00a0234,56', ''),
  refund: block('14/12/2026', ['Avoir', 'CARTE X0000 BRICO TEST 13/12'], '', '30,00'),
  debit: block('10/12/2026', ['Prélèvement', 'EXEMPLE ENERGIE SA - Exemple Énergie - QUITTANCE 123', 'REF MANDAT 123'], '60,00', ''),
  loanA: block('05/12/2026', ['Remboursement de prêt', '10000000001 05/12/26 INTERETS - LOGEMENT TEST', `${HOLDER} - VILLEX`], '100,00', ''),
  loanB: block('05/12/2026', ['Remboursement de prêt', '10000000002 05/12/26 INTERETS - LOGEMENT TEST', `${HOLDER} - VILLEX`], '80,00', ''),
  transfer: block('04/12/2026', ['Virement émis', 'WEB M TEST - Alex', 'Compte commun'], '500,00', ''),
} as const;

/** A full export: preamble, a current account with operations, two accounts without any. */
export const caSample = (operations: string[] = Object.values(CA_OPERATIONS)): string =>
  [
    'Téléchargement du 29/12/2026;', '', '', HOLDER,
    'Compte de Dépôt carte n° 00000001234;', 'Solde au 29/12/2026 1\u00a0000,00 €', '',
    'Liste des opérations du compte entre le 01/12/2026 et le 29/12/2026;', '',
    CA_HEADER, ...operations, '', '', HOLDER, '', '',
    'Livret A carte n° 00000005678', '', 'Solde au 29/12/2026 2\u00a0000,00 €', 'Aucune opération effectuée sur ce compte sur la période renseignée', '', HOLDER, '', '',
    'LDD Solidaire carte n° 00000009012', '', 'Solde au 29/12/2026 10,00 €', 'Aucune opération effectuée sur ce compte sur la période renseignée', '',
  ].join('\n');

/** The bytes as the bank writes them: Windows-1252, one byte per character. */
export const windows1252 = (text: string): Uint8Array => Uint8Array.from([...text].map(c => (c === '€' ? 0x80 : c === '’' ? 0x92 : c.charCodeAt(0))));

const BB_HEADER = '"Date Opération";"Date Valeur";Libellé;"Libellé Suggéré";Catégorie;"Catégorie Parente";Solde;Commentaire;"Numéro Compte";"Libellé Compte";Solde;Pointage';

export const bbLine = (date: string, label: string, suggested: string, amount: string, number = '00000004321', account = 'BoursoBank') =>
  `${date};${date};"${label}";"${suggested}";Alimentation;"Vie quotidienne";${amount};;${number};"${account}";99.9;Non`;

export const BB_OPERATIONS = [
  bbLine('2026-12-17', 'CARTE 16/12/26 CAFE TEST CB*0000', 'Café Test', '-5,00'),
  bbLine('2026-12-15', 'PRLV SEPA TELECOM TEST', 'Télécom Test', '-12,34', '00000008765', 'BoursoBank (joint)'),
  bbLine('2026-12-14', 'VIR Boutique Test', 'Achat Boutique Test', '-25,00', '00000008765', 'BoursoBank (joint)'),
  bbLine('2026-12-04', 'VIR INST ALEX TEST', 'Virement de Alex Test', '500,00', '00000008765', 'BoursoBank (joint)'),
];

export const bbSample = (operations: string[] = BB_OPERATIONS): string => `\uFEFF${[BB_HEADER, ...operations].join('\n')}\n`;

export const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

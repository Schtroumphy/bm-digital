import type { ReleveRow, ReleveStatus } from './releve';

const amount = (n: number | null) => (n === null ? '' : n.toFixed(2).replace('.', ','));
const day = (s: string | null) => (s === null ? '' : `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`);
const cell = (s: string) => (/[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/**
 * CSV of the page « Relevé » for a month, one line per account in the order of the page: dates as `JJ/MM/AAAA`, separator `;`,
 * decimal comma. As on screen, `Solde réel` is the one expected at the date of the statement. Unknown values are left empty.
 */
export function releveToCsv(rows: ReleveRow[], groups: { kind: ReleveRow['kind']; title: string }[], statusLabel: (s: ReleveStatus) => string): string {
  const lines = groups.flatMap(g =>
    rows
      .filter(r => r.kind === g.kind)
      .map(r =>
        [
          cell(r.account.name), cell(g.title), r.inBudget ? '' : 'oui',
          amount(r.real.start), amount(r.inflow), amount(r.outflow), amount(r.expected),
          day(r.date), amount(r.statement?.amount ?? null), amount(r.gap), statusLabel(r.status),
        ].join(';'),
      ),
  );
  return ['Compte;Type;Hors budget;Début;Entrées;Sorties;Solde réel;Date relevé;Solde relevé;Écart;Statut', ...lines].join('\n');
}

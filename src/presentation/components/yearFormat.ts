/*
 * Number formats of the Vue annuelle (spec 0060, RG22, RG23): calculations are made to the cent; the table shows whole euros, or two decimals
 * with « Centimes », without « € ».
 */

export const DASH = '—';

/** The value at the precision it is shown with: what decides its sign and whether it is zero on screen. */
export const shown = (n: number, cents = false): number => (cents ? Math.round(n * 100) / 100 : Math.round(n));

const digits = (n: number, cents: boolean) =>
  Math.abs(shown(n, cents))
    .toLocaleString('fr-FR', cents ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : undefined)
    .replace(/\s/g, '\u00a0');
const minus = (n: number, cents = false) => (shown(n, cents) < 0 ? '−' : '');

/** An amount of the table. `dashZero`: lines and totals show « — » for a zero; a « Restant » or a balance shows « 0 ». */
export function tableAmount(v: number | null, dashZero: boolean, cents = false): string {
  if (v === null || (dashZero && v === 0)) return DASH;
  return minus(v, cents) + digits(v, cents);
}

/** « Écart »: the sign is always shown, except for a difference that shows as zero. */
export function signedAmount(v: number | null, cents = false): string {
  if (v === null) return DASH;
  return (shown(v, cents) > 0 ? '+' : minus(v, cents)) + digits(v, cents);
}

/** A rate or a share, in whole %. */
export const wholePercent = (v: number | null): string => (v === null ? DASH : `${minus(v)}${digits(v, false)} %`);

/** « Écart % », signed. */
export const signedPercent = (v: number | null): string => (v === null ? DASH : `${signedAmount(v)} %`);

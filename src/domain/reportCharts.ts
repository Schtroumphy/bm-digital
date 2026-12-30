import { MONTH_NAMES, MONTH_SHORT, money, monthKey, round2 } from './format';
import type { MonthKey } from './types';
import type { YearReport } from './yearReport';

/*
 * Data of the two charts of the Bilan (spec 0058, RG22 to RG24). Pure functions: they decide which points and which states are drawn and write the
 * texts (summary and table) that make the charts readable without colour. The screen only maps them to SVG.
 */

const shortDate = (iso: string) => `${iso.slice(8, 10)} ${MONTH_SHORT[+iso.slice(5, 7) - 1]}`;

export interface WealthChartPoint {
  /** `YYYY-MM-DD`. */
  date: string;
  amount: number;
  /** « 30 sept. ». */
  dateLabel: string;
}

export interface WealthChart {
  /** `empty`: nothing to draw; `single`: one marker, no line; `line`: two points or more (RG22). */
  state: 'empty' | 'single' | 'line';
  points: WealthChartPoint[];
  /** Shown when 1 January is unknown and the curve starts later: « Départ au 30 sept. : 1er janvier non disponible ». Null otherwise. */
  startNotice: string | null;
  /** Value range of the vertical axis, a little wider than the points; null without point. */
  range: { min: number; max: number } | null;
  /** One sentence for the alternative text (RG24). */
  summary: string;
}

/** Wealth curve of the year (RG22): the points of the report, oldest first, with the start and the arrival labelled by the screen. */
export function wealthChart(report: YearReport): WealthChart {
  const points = report.wealth.points.map(p => ({ ...p, dateLabel: shortDate(p.date) }));
  if (points.length === 0) return { state: 'empty', points, startNotice: null, range: null, summary: 'Évolution du patrimoine non disponible.' };
  const amounts = points.map(p => p.amount);
  const lo = Math.min(...amounts);
  const hi = Math.max(...amounts);
  // A flat curve still needs a range to be drawn in the middle of the chart.
  const pad = Math.max((hi - lo) * 0.1, Math.abs(hi) * 0.02, 1);
  const range = { min: round2(lo - pad), max: round2(hi + pad) };
  const first = points[0];
  const last = points[points.length - 1];
  const startKnown = report.wealth.start !== null;
  const startNotice = startKnown ? null : `Départ au ${first.dateLabel} : 1er janvier non disponible`;
  const from = startKnown ? `${money(first.amount)} au 1er janvier` : `${money(first.amount)} au ${first.dateLabel}`;
  const summary =
    points.length === 1
      ? `Patrimoine : ${money(first.amount)} au ${first.dateLabel} (un seul point connu).`
      : `Patrimoine de ${from} à ${money(last.amount)} au ${last.dateLabel}${startKnown ? '' : ` (${startNotice})`}.`;
  return { state: points.length === 1 ? 'single' : 'line', points, startNotice, range, summary };
}

export type OverrunState = 'over' | 'within' | 'none';

export interface OverrunCell {
  month: MonthKey;
  /** « janv. ». */
  label: string;
  /** « janvier ». */
  name: string;
  state: OverrunState;
  /** Best and worst month of the year (RG7); can be combined with an overrun. */
  best: boolean;
  worst: boolean;
  /** Symbol that carries the state without colour: « ! » over budget, « ✓ » within, « – » no data (RG24). */
  symbol: '!' | '✓' | '–';
  /** Words for the equivalent table and the tooltip, markers included. */
  text: string;
}

export interface OverrunCalendar {
  /** Always 12 cells, January to December (RG23). */
  cells: OverrunCell[];
  overCount: number;
  withinCount: number;
  summary: string;
}

const STATE_TEXT: Record<OverrunState, string> = { over: 'dépassement du budget', within: 'dans le budget', none: 'sans données' };
const SYMBOL: Record<OverrunState, OverrunCell['symbol']> = { over: '!', within: '✓', none: '–' };

/** Calendar of the overruns (RG23): a month without figures is never an overrun, so a partial year keeps its missing months grey. */
export function overrunCalendar(report: YearReport): OverrunCalendar {
  const over = new Set(report.highlights.overruns.map(o => o.month));
  const best = report.highlights.bestMonth?.month ?? null;
  const worst = report.highlights.worstMonth?.month ?? null;
  const cells: OverrunCell[] = report.months.map((m, i) => {
    const state: OverrunState = !m.known ? 'none' : over.has(m.month) ? 'over' : 'within';
    const isBest = m.month === best;
    const isWorst = m.month === worst;
    const markers = [isBest ? 'meilleur mois' : '', isWorst ? 'pire mois' : ''].filter(Boolean);
    const name = MONTH_NAMES[i];
    return {
      month: monthKey(report.year, i),
      label: MONTH_SHORT[i],
      name,
      state,
      best: isBest,
      worst: isWorst,
      symbol: SYMBOL[state],
      text: [STATE_TEXT[state], ...markers].join(', '),
    };
  });
  const overCount = cells.filter(c => c.state === 'over').length;
  const withinCount = cells.filter(c => c.state === 'within').length;
  const summary =
    overCount + withinCount === 0
      ? 'Calendrier des dépassements : aucun mois renseigné.'
      : `Calendrier des dépassements : ${overCount} mois en dépassement, ${withinCount} dans le budget, ${12 - overCount - withinCount} sans données.`;
  return { cells, overCount, withinCount, summary };
}

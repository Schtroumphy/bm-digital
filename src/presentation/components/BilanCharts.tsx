import { money } from '../../domain/format';
import type { OverrunCalendar, WealthChart } from '../../domain/reportCharts';

/*
 * The two charts of the Bilan (spec 0058, RG22 to RG24), in inline SVG: no chart library. All data and texts come from `domain/reportCharts.ts`;
 * this file only maps them to coordinates. Nothing relies on colour alone: shapes, symbols and text say the same thing, every chart has a
 * one-sentence alternative text and a table with the same information.
 */

const W = 760;
const H = 230;
const M = { left: 78, right: 96, top: 28, bottom: 38 };

const dayNumber = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000;

export function WealthChartView({ chart }: { chart: WealthChart }) {
  if (chart.state === 'empty' || chart.range === null) {
    return <div className="empty" role="status">Évolution du patrimoine non disponible</div>;
  }
  const { points, range } = chart;
  const t0 = dayNumber(points[0].date);
  const t1 = dayNumber(points[points.length - 1].date);
  const x = (iso: string) => (t1 === t0 ? M.left + (W - M.left - M.right) / 2 : M.left + ((dayNumber(iso) - t0) / (t1 - t0)) * (W - M.left - M.right));
  const y = (v: number) => M.top + (1 - (v - range.min) / (range.max - range.min)) * (H - M.top - M.bottom);
  const first = points[0];
  const last = points[points.length - 1];
  const ticks = [range.min, (range.min + range.max) / 2, range.max];
  return (
    <div className="bilan-chart">
      <svg className="bilan-chart-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={chart.summary}>
        {ticks.map(v => (
          <g key={v}>
            <line className="bilan-grid" x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} />
            <text className="bilan-axis" x={M.left - 8} y={y(v)} textAnchor="end" dominantBaseline="middle">{money(Math.round(v))}</text>
          </g>
        ))}
        {chart.state === 'line' && <polyline className="bilan-line" fill="none" points={points.map(p => `${x(p.date)},${y(p.amount)}`).join(' ')} />}
        {points.map((p, i) => (
          <g key={p.date}>
            <circle className={`bilan-dot${i === 0 || i === points.length - 1 ? ' is-end' : ''}`} cx={x(p.date)} cy={y(p.amount)} r={i === 0 || i === points.length - 1 ? 5 : 3.5} />
            <text className="bilan-axis" x={x(p.date)} y={H - M.bottom + 18} textAnchor="middle">{p.dateLabel}</text>
          </g>
        ))}
        {/* Start and arrival are labelled with their date and amount (RG22). */}
        <text className="bilan-label" x={x(first.date)} y={y(first.amount) - 12} textAnchor={chart.state === 'single' ? 'middle' : 'start'}>
          {first.dateLabel} · {money(first.amount)}
        </text>
        {chart.state === 'line' && (
          <text className="bilan-label" x={x(last.date)} y={y(last.amount) - 12} textAnchor="end">
            {last.dateLabel} · {money(last.amount)}
          </text>
        )}
      </svg>
      {chart.startNotice && <div className="muted bilan-chart-note">{chart.startNotice}</div>}
      <details className="bilan-chart-table">
        <summary>Tableau équivalent : date et patrimoine</summary>
        <table className="bilan-table">
          <thead>
            <tr><th>Date</th><th className="num">Patrimoine</th></tr>
          </thead>
          <tbody>
            {points.map(p => (
              <tr key={p.date}><td>{p.dateLabel}</td><td className="num">{money(p.amount)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

const CW = 840;
const CH = 112;
const CELL = CW / 12;

export function OverrunCalendarView({ calendar }: { calendar: OverrunCalendar }) {
  return (
    <div className="bilan-chart">
      <svg className="bilan-chart-svg" viewBox={`0 0 ${CW} ${CH}`} role="img" aria-label={calendar.summary}>
        {calendar.cells.map((c, i) => {
          const cx = CELL * i + CELL / 2;
          return (
            <g key={c.month} className={`bilan-cell is-${c.state}`}>
              <title>{`${c.name} : ${c.text}`}</title>
              <circle cx={cx} cy={36} r={19} />
              <text className="bilan-cell-symbol" x={cx} y={36} textAnchor="middle" dominantBaseline="central">{c.symbol}</text>
              <text className="bilan-axis" x={cx} y={74} textAnchor="middle">{c.label}</text>
              <text className="bilan-marker" x={cx} y={96} textAnchor="middle">{c.best ? '▲' : ''}{c.worst ? '▼' : ''}</text>
            </g>
          );
        })}
      </svg>
      <ul className="bilan-legend">
        <li><b>–</b> sans données</li>
        <li><b>✓</b> dans le budget</li>
        <li><b>!</b> dépassement</li>
        <li><b>▲</b> meilleur mois</li>
        <li><b>▼</b> pire mois</li>
      </ul>
      <details className="bilan-chart-table">
        <summary>Tableau équivalent : état de chaque mois</summary>
        <table className="bilan-table">
          <thead>
            <tr><th>Mois</th><th>État</th></tr>
          </thead>
          <tbody>
            {calendar.cells.map(c => (
              <tr key={c.month}><td>{c.name}</td><td>{c.symbol} {c.text}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

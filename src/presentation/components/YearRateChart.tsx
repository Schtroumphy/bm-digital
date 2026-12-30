import { MONTH_SHORT } from '../../domain/format';
import { wholePercent } from './yearFormat';

const WIDTH = 1160;
const HEIGHT = 175;
const LEFT = 45;
const RIGHT = 1135;
const TOP = 15;
const BOTTOM = 150;
const STEPS = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2500, 5000, 10000];

/** Axis adapted to the values, negative or above 100 % included (RG40): it always holds 0. The step is chosen so that the values span at most 6 of them; rounding both ends to a step can add a seventh. */
export function rateAxis(values: number[]): { min: number; max: number; ticks: number[] } {
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  const step = STEPS.find(s => (hi - lo) / s <= 6) ?? STEPS[STEPS.length - 1];
  const min = Math.floor(lo / step) * step;
  const max = Math.max(Math.ceil(hi / step) * step, min + step);
  const ticks: number[] = [];
  for (let t = min; t <= max; t += step) ticks.push(t);
  return { min, max, ticks };
}

/** Runs of consecutive months that have a rate: the curve stops at a month without one (RG38). */
export function rateSegments(rates: (number | null)[]): number[][] {
  const out: number[][] = [];
  rates.forEach((v, i) => {
    if (v === null) return;
    const last = out[out.length - 1];
    if (last && last[last.length - 1] === i - 1) last.push(i);
    else out.push([i]);
  });
  return out;
}

/** Savings rate by month: curve, dashed mean and the 12 values in text below (RG37 to RG41). Drawn in SVG, without any library. */
export function YearRateChart({ rates, mean, year }: { rates: (number | null)[]; mean: number | null; year: number }) {
  const axis = rateAxis(rates.filter((v): v is number => v !== null));
  const x = (i: number) => LEFT + (i * (RIGHT - LEFT)) / 11;
  const y = (v: number) => BOTTOM - ((v - axis.min) / (axis.max - axis.min)) * (BOTTOM - TOP);
  return (
    <>
      {mean === null ? (
        <div className="ya-empty">Aucune donnée pour {year}</div>
      ) : (
        <svg className="yv-rate-chart" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} width="100%" role="img" aria-label={`Évolution du taux d’épargne par mois en ${year}, moyenne ${wholePercent(mean)}`}>
          {axis.ticks.map(t => (
            <g key={t}>
              <line x1={35} x2={RIGHT + 10} y1={y(t)} y2={y(t)} className="yv-grid" />
              <text x={28} y={y(t) + 4} textAnchor="end" className="yv-axis">
                {wholePercent(t)}
              </text>
            </g>
          ))}
          <line x1={35} x2={RIGHT + 10} y1={y(mean)} y2={y(mean)} className="yv-mean" />
          <text x={60} y={y(mean) - 5} className="yv-axis">
            moyenne {wholePercent(mean)}
          </text>
          {rateSegments(rates)
            .filter(s => s.length > 1)
            .map(s => (
              <polyline key={s[0]} className="yv-curve" points={s.map(i => `${x(i)},${y(rates[i]!)}`).join(' ')} />
            ))}
          {rates.map((v, i) =>
            v === null ? null : (
              <g key={i}>
                <title>{`${MONTH_SHORT[i]} : ${wholePercent(v)}`}</title>
                {/* Wider invisible target for the hover. */}
                <circle cx={x(i)} cy={y(v)} r={11} fill="transparent" />
                <circle cx={x(i)} cy={y(v)} r={4} className="yv-point" />
              </g>
            ),
          )}
          {MONTH_SHORT.map((m, i) => (
            <text key={m} x={x(i)} y={168} textAnchor="middle" className="yv-axis">
              {m}
            </text>
          ))}
        </svg>
      )}
      <div className="yv-rates">
        {rates.map((v, i) => (
          <div key={i} className="yv-rate">
            <b>{wholePercent(v)}</b>
            <span>{MONTH_SHORT[i]}</span>
          </div>
        ))}
      </div>
    </>
  );
}

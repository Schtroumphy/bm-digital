import { useState } from 'react';
import { money, MONTH_SHORT } from '../../domain/format';
import { yearIndicators, type UsageId } from '../../domain/yearIndicators';
import type { YearViewData } from '../../domain/yearView';
import { DetailsBubble } from './DetailsBubble';
import { Icon } from './Icon';
import { InfoButton } from './InfoButton';
import { toneVars } from './tone';
import { DASH, wholePercent } from './yearFormat';
import { YEAR_HELP_TITLES, yearHelp, type YearHelpId } from './yearHelp';
import { YEAR_HUES } from './yearHues';
import { YearRateChart } from './YearRateChart';

/** « Non affecté » and the closing balance are no block of the table: their own hue. */
const LEFT_HUE = 190;
/** Height kept under the top of a calculation bubble. */
const HELP_ROOM = 440;
const USAGE_HUES: Record<UsageId, number> = { fix: YEAR_HUES.fix, var: YEAR_HUES.var, cre: YEAR_HUES.cre, sav: YEAR_HUES.epa, left: LEFT_HUE };

const euros = (v: number | null) => (v === null ? DASH : money(Math.round(v)));

/** « Indicateurs » tab (spec 0060, RG32 to RG41 and RG62): the whole year, in the chosen mode, whatever the filters of the table. */
export function YearIndicatorsPanel({ view }: { view: YearViewData }) {
  const [help, setHelp] = useState<{ id: YearHelpId; rect: DOMRect } | null>(null);
  const k = yearIndicators(view);
  const { year } = view;

  // The bubble opens at the height of its button, but never so low that the text would be squeezed.
  const open = (id: YearHelpId, r: DOMRect) => ({ id, rect: new DOMRect(r.x, Math.max(8, Math.min(r.y, window.innerHeight - HELP_ROOM)), r.width, r.height) });
  const info = (id: YearHelpId) => <InfoButton label={YEAR_HELP_TITLES[id]} open={help?.id === id} onToggle={r => setHelp(h => (h?.id === id ? null : open(id, r)))} />;

  const cards: { id: YearHelpId; value: number | null; sub: string; hue: number; icon: 'trend' | 'list' | 'target' | 'bank' }[] = [
    { id: 'income', value: k.income.total, sub: k.income.mean === null ? DASH : `${euros(k.income.mean)} par mois`, hue: YEAR_HUES.rev, icon: 'trend' },
    { id: 'expenses', value: k.expenses.total, sub: k.expenses.mean === null ? DASH : `${euros(k.expenses.mean)} par mois`, hue: YEAR_HUES.cre, icon: 'list' },
    { id: 'savings', value: k.savings.total, sub: k.savings.pctOfIncome === null ? DASH : `${wholePercent(k.savings.pctOfIncome)} des revenus`, hue: YEAR_HUES.epa, icon: 'target' },
    { id: 'balance', value: k.balance.closing, sub: k.balance.opening === null ? DASH : `début d’année : ${euros(k.balance.opening)}`, hue: LEFT_HUE, icon: 'bank' },
  ];

  const series = [
    { label: 'Revenus', values: k.monthly.income, hue: YEAR_HUES.rev },
    { label: 'Dépenses', values: k.monthly.expenses, hue: YEAR_HUES.cre },
    { label: 'Épargne et placements', values: k.monthly.savings, hue: YEAR_HUES.epa },
  ];
  const highest = Math.max(1, ...series.flatMap(s => s.values.map(v => v ?? 0)));
  const empty = <div className="ya-empty">Aucune donnée pour {year}</div>;

  return (
    <>
      <div className="ya-kpis">
        {cards.map(c => (
          <div key={c.id} className="panel-lg ya-kpi" style={toneVars(c.hue)}>
            <div className="ya-kpi-head">
              <span className="ya-kpi-icon">
                <Icon name={c.icon} size={16} stroke={2} />
              </span>
              <span className="ya-kpi-label">{YEAR_HELP_TITLES[c.id]}</span>
              {info(c.id)}
            </div>
            <div className="ya-kpi-value">{euros(c.value)}</div>
            <div className="ya-kpi-sub">{c.sub}</div>
          </div>
        ))}
      </div>

      <div className="panel-lg yv-panel">
        <div className="yv-panel-head">
          <h3>{YEAR_HELP_TITLES.monthly}</h3>
          {info('monthly')}
          {series.map(s => (
            <span key={s.label} className="yv-key">
              <i style={toneVars(s.hue)} />
              {s.label}
            </span>
          ))}
        </div>
        {view.hasData ? (
          <div className="yv-bars">
            {MONTH_SHORT.map((m, i) => (
              <div key={m} className="yv-bar-month" role="group" aria-label={`${m} · ${series.map(s => `${s.label} ${euros(s.values[i])}`).join(', ')}`} title={[m, ...series.map(s => `${s.label} : ${euros(s.values[i])}`)].join('\n')}>
                <div className="yv-bar-set">
                  {series.map(s => (
                    <i key={s.label} style={toneVars(s.hue, { height: `${(Math.max(0, s.values[i] ?? 0) / highest) * 100}%` })} title={`${s.label} : ${euros(s.values[i])}`} />
                  ))}
                </div>
                <span>{m}</span>
              </div>
            ))}
          </div>
        ) : (
          empty
        )}
      </div>

      <div className="panel-lg yv-panel">
        <div className="yv-panel-head">
          <h3>{YEAR_HELP_TITLES.usage}</h3>
          {info('usage')}
        </div>
        {view.hasData
          ? k.usage.map(u => (
              <div key={u.id} className="yv-usage" style={toneVars(USAGE_HUES[u.id])}>
                <span>{u.label}</span>
                <div className="yv-usage-track">
                  <i style={{ width: `${Math.max(0, Math.min(100, u.pct ?? 0))}%` }} />
                </div>
                <b>{euros(u.amount)}</b>
                <em>{wholePercent(u.pct)}</em>
              </div>
            ))
          : empty}
      </div>

      <div className="panel-lg yv-panel">
        <div className="yv-panel-head">
          <h3>{YEAR_HELP_TITLES.rates}</h3>
          {info('rates')}
        </div>
        <YearRateChart rates={k.rates} mean={k.meanRate} year={year} />
      </div>

      {help && <DetailsBubble title={YEAR_HELP_TITLES[help.id]} text={yearHelp(help.id, view.mode)} rect={help.rect} onClose={() => setHelp(null)} />}
    </>
  );
}

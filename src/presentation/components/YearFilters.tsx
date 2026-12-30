import { MONTH_SHORT, monthLabel } from '../../domain/format';
import { comparedMonths, periodShortcuts, sameMonths, toggleMonth } from '../../domain/yearColumns';
import { YEAR_BLOCKS, type YearMode, type YearMonthHead } from '../../domain/yearView';
import { toneVars } from './tone';
import { toggled, type YearFilterState } from './yearFilterState';
import { YEAR_HUES } from './yearHues';

interface Props {
  heads: YearMonthHead[];
  mode: YearMode;
  filters: YearFilterState;
  onChange: (next: YearFilterState) => void;
}

/** The two rows of filters above the annual table (spec 0060, RG42 to RG52). */
export function YearFilters({ heads, mode, filters, onChange }: Props) {
  const set = (patch: Partial<YearFilterState>) => onChange({ ...filters, ...patch });
  const { compare, months } = filters;
  const pair = comparedMonths(heads, filters.choice);

  return (
    <div className="panel-lg yv-filters">
      <div className="yv-filter-row">
        <div className="yv-months" role="group" aria-label="Mois affichés">
          {MONTH_SHORT.map((label, i) => (
            <button
              key={label}
              type="button"
              className="yv-month"
              aria-pressed={compare ? i === pair.a || i === pair.b : months.includes(i)}
              aria-label={monthLabel(heads[i].month)}
              disabled={compare}
              onClick={() => set({ months: toggleMonth(months, i) })}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="yv-presets" role="group" aria-label="Raccourcis de période">
          {periodShortcuts(heads).map(s => (
            <button
              key={s.label}
              type="button"
              className="yv-preset"
              aria-pressed={!compare && sameMonths(s.months, months)}
              disabled={compare || s.months.length === 0}
              onClick={() => set({ months: s.months })}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>
      <div className="yv-filter-row is-sub">
        <div className="yv-blocks" role="group" aria-label="Blocs affichés">
          {YEAR_BLOCKS.map(b => (
            <button
              key={b.id}
              type="button"
              className="yv-pill"
              style={toneVars(YEAR_HUES[b.id])}
              aria-pressed={!filters.hiddenBlocks.has(b.id)}
              onClick={() => set({ hiddenBlocks: toggled(filters.hiddenBlocks, b.id) })}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>
      <div className="yv-filter-row is-options">
        {/* Spending only exists in real mode (RG65). */}
        {mode === 'real' && (
          <div className="yv-env-view">
            <span className="muted">Enveloppes</span>
            <div className="ya-seg" role="group" aria-label="Montants des enveloppes">
              {([['alloc', 'Allocations'], ['spent', 'Dépenses']] as const).map(([id, label]) => (
                <button key={id} type="button" className={`ya-seg-btn${filters.envelopes === id ? ' is-on' : ''}`} aria-pressed={filters.envelopes === id} onClick={() => set({ envelopes: id })}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        <div style={{ flex: 1 }} />
        <Switch label="Masquer les lignes vides" on={filters.hideEmpty} onToggle={() => set({ hideEmpty: !filters.hideEmpty })} />
        <Switch label="Totaux seuls" on={filters.totalsOnly} onToggle={() => set({ totalsOnly: !filters.totalsOnly })} />
        <Switch label="Centimes" on={filters.cents} onToggle={() => set({ cents: !filters.cents })} />
        <div className="yv-compare">
          <Switch label="Comparer" on={compare} onToggle={() => set({ compare: !compare })} />
          {compare && (
            <span className="yv-pair">
              <MonthSelect label="Premier mois (A)" heads={heads} value={pair.a} other={pair.b} onPick={a => set({ choice: { a, b: pair.b } })} />
              <span className="muted">→</span>
              <MonthSelect label="Second mois (B)" heads={heads} value={pair.b} other={pair.a} onPick={b => set({ choice: { a: pair.a, b } })} />
            </span>
          )}
        </div>
      </div>
      {mode === 'real' && filters.envelopes === 'spent' && (
        <div className="yv-filter-note" role="status">
          Les lignes et le total des enveloppes montrent les dépenses. Les Restant, les soldes, les grands totaux et les indicateurs restent calculés sur les allocations.
        </div>
      )}
    </div>
  );
}

export function Switch({ label, on, onToggle, disabled, title }: { label: string; on: boolean; onToggle: () => void; disabled?: boolean; title?: string }) {
  return (
    <button type="button" className={`switch${on ? ' is-on' : ''}`} role="switch" aria-checked={on} onClick={onToggle} disabled={disabled} title={title}>
      <span className="switch-track">
        <span className="switch-thumb" />
      </span>
      {label}
    </button>
  );
}

/** A month of the year, except the other compared one: A and B are always two different months (RG52). */
function MonthSelect({ label, heads, value, other, onPick }: { label: string; heads: YearMonthHead[]; value: number; other: number; onPick: (month: number) => void }) {
  return (
    <select className="yv-select" aria-label={label} value={value} onChange={e => onPick(Number(e.target.value))}>
      {heads.map((h, i) => (
        <option key={h.month} value={i} disabled={i === other}>
          {MONTH_SHORT[i]}
        </option>
      ))}
    </select>
  );
}

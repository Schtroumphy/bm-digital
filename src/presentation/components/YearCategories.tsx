import { useState } from 'react';
import { categoryEmoji, categoryYear } from '../../domain/categories';
import { currentMonthKey, money, MONTH_SHORT } from '../../domain/format';
import { useStore } from '../state/store';
import { tone } from './tone';

const dash = '—';

/** Tab « Dépenses par catégorie »: the expenses of the 12 months, one line per category (same figures as the monthly « Répartition »). */
export function YearCategories({ year }: { year: number }) {
  const { data } = useStore();
  const [average, setAverage] = useState(false);
  const today = currentMonthKey();
  const y = categoryYear(data, year);
  const cur = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).indexOf(today);
  const cell = (v: number | null) => (v === null || v === 0 ? dash : money(v));
  const grid = { gridTemplateColumns: '232px repeat(12, minmax(82px, 1fr)) minmax(108px, 1.3fr)' };
  return (
    <>
      <div className="ya-bar">
        <div className="ya-bar-tools">
          <div className="ya-seg" role="group" aria-label="Colonne de synthèse">
            {([false, true] as const).map(a => (
              <button key={String(a)} type="button" className={`ya-seg-btn${average === a ? ' is-on' : ''}`} aria-pressed={average === a} onClick={() => setAverage(a)}>
                {a ? 'Moyenne' : 'Total'}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="panel-lg ya-scroll">
        <div className="ya-table" style={{ minWidth: 1320 }}>
          <div className="ya-row ya-head" style={{ ...grid, minWidth: 1320 }}>
            <div className="ya-label" />
            {MONTH_SHORT.map((m, i) => (
              <div key={m} className={`ya-cell ya-head-cell${i === cur ? ' is-current' : ''}`}>
                <span>{m}</span>
              </div>
            ))}
            <div className="ya-cell ya-head-cell is-total">{average ? 'Moyenne' : 'Total'}</div>
          </div>
          {y.rows.length === 0 && <div className="ya-empty">Aucune dépense pour {year}</div>}
          {y.rows.map(r => (
            <div key={r.category?.id ?? 'none'} className="ya-row ya-line" style={{ ...grid, minWidth: 1320 }}>
              <div className="ya-label">
                <span className="dot" style={{ background: r.category ? tone(r.category.hue).base : 'var(--neutral-fill)' }} />
                {r.category && categoryEmoji(r.category) ? `${categoryEmoji(r.category)} ` : ''}
                {r.category?.name ?? 'Sans catégorie'}
              </div>
              {r.values.map((v, i) => (
                <div key={i} className={`ya-cell${v === null || v === 0 ? ' is-empty' : ''}${i === cur ? ' is-now' : ''}`}>{cell(v)}</div>
              ))}
              <div className="ya-cell is-total">{cell(average ? r.average : r.total)}</div>
            </div>
          ))}
          {y.rows.length > 0 && (
            <div className="ya-row ya-syn ya-total-row" style={{ ...grid, minWidth: 1320 }}>
              <div className="ya-label">Dépenses totales</div>
              {y.totals.map((v, i) => (
                <div key={i} className={`ya-cell${v === null || v === 0 ? ' is-empty' : ''}`}>{cell(v)}</div>
              ))}
              <div className="ya-cell is-total">{cell(average ? y.average : y.total)}</div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

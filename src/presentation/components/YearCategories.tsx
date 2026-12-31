import { Fragment, useState } from 'react';
import { categoryLabel, categoryYear, DIRECT_LABEL, type CategoryYearRow } from '../../domain/categories';
import { currentMonthKey, money, MONTH_SHORT } from '../../domain/format';
import { useStore } from '../state/store';
import { Icon } from './Icon';
import { tone } from './tone';

const dash = '—';

/** Tab « Dépenses par catégorie »: the expenses of the 12 months, one line per category (same figures as the monthly « Répartition »). */
export function YearCategories({ year }: { year: number }) {
  const { data } = useStore();
  const [average, setAverage] = useState(false);
  // Groups unfolded (spec 0068): all folded by default, never remembered.
  const [openIds, setOpenIds] = useState<string[]>([]);
  const toggle = (id: string) => setOpenIds(ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]));
  const today = currentMonthKey();
  const y = categoryYear(data, year);
  const cur = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).indexOf(today);
  const cell = (v: number | null) => (v === null || v === 0 ? dash : money(v));
  const grid = { gridTemplateColumns: '232px repeat(12, minmax(82px, 1fr)) minmax(108px, 1.3fr)' };
  const line = (r: CategoryYearRow, open: boolean, isChild = false) => {
    const name = r.direct ? DIRECT_LABEL : r.category ? categoryLabel(r.category) : 'Sans catégorie';
    const label = (
      <>
        <span className="dot" style={{ background: r.category ? tone(r.category.hue).base : 'var(--neutral-fill)' }} />
        {name}
      </>
    );
    return (
      <div className={`ya-row ya-line${isChild ? ' is-child' : ''}`} style={{ ...grid, minWidth: 1320 }}>
        <div className="ya-label">
          {r.children ? (
            <button type="button" className="ya-group-btn" aria-expanded={open} onClick={() => toggle(r.category!.id)}>
              <Icon name={open ? 'chevronDown' : 'chevronRight'} size={12} />
              {label}
            </button>
          ) : (
            label
          )}
        </div>
        {r.values.map((v, i) => (
          <div key={i} className={`ya-cell${v === null || v === 0 ? ' is-empty' : ''}${i === cur ? ' is-now' : ''}`}>{cell(v)}</div>
        ))}
        <div className="ya-cell is-total">{cell(average ? r.average : r.total)}</div>
      </div>
    );
  };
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
          {y.rows.map(r => {
            const id = r.category?.id ?? 'none';
            const open = openIds.includes(id);
            return (
              <Fragment key={id}>
                {line(r, open)}
                {open && r.children?.map(child => <Fragment key={`${child.category!.id}${child.direct ? '-direct' : ''}`}>{line(child, false, true)}</Fragment>)}
              </Fragment>
            );
          })}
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

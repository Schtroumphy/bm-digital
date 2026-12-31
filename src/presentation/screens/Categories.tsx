import { Fragment, useEffect, useRef, useState } from 'react';
import { addCategory, copyBudgetsMessage, copyPreviousMonthBudgets, deleteCategory, HAS_CHILDREN_MESSAGE, renameCategory, setCategoryBudget, setCategoryEmoji, setCategoryParent, usedMessage } from '../../application/categories';
import { budgetOf, monthInSentence, ofMonthName, parseBudgetInput, planBudgetCopy, type BudgetGap } from '../../domain/categoryBudgets';
import { categoryBreakdown, categoryEmoji, categoryEntries, categoryLabel, categoryUsage, childrenOf, DIRECT_LABEL, EMOJI_CHOICES, orderedCategories, parentIdOf, parseCategoryName, pieSlices, type CategoryShare } from '../../domain/categories';
import { categoryIndicators, type IndicatorRow } from '../../domain/categoryIndicators';
import { currentMonthKey, MONTH_SHORT, money, monthLabel, parseMonth, percent, rawNumber } from '../../domain/format';
import type { Category, MonthKey } from '../../domain/types';
import { ApplyBudgetAction, type SavedDraft } from '../components/ApplyBudgetAction';
import { CategoryPie } from '../components/CategoryPie';
import { Icon } from '../components/Icon';
import { Sparkline } from '../components/Sparkline';
import type { OperationsFocus } from './Expenses';
import { BAD, GOOD, tone, toneVars } from '../components/tone';
import { newId, useStore } from '../state/store';

const BUDGETS_KEY = 'categories.showBudgets';
type CategoriesTab = 'repartition' | 'indicateurs' | 'gerer';
const TABS: { id: CategoriesTab; label: string }[] = [
  { id: 'indicateurs', label: 'Indicateurs' },
  { id: 'repartition', label: 'Répartition' },
  { id: 'gerer', label: 'Gérer' },
];

/**
 * Screen « Catégories » (spec 0046, RG27): three sub-tabs, « Indicateurs » (open by default: the month against its yearly average, spec 0052, read only), « Répartition » (the month's breakdown, read only) and « Gérer » (the list).
 * Same `tabs` look as the rest of the app; arrow keys move between the tabs. The last tab is not remembered: the screen opens on « Indicateurs ».
 */
export function CategoriesScreen({ month, onOpenOperations }: { month: MonthKey; onOpenOperations: (f: OperationsFocus) => void }) {
  const [tab, setTab] = useState<CategoriesTab>('indicateurs');
  // Switch « Montants budgétés » (spec 0054, RG7): display only, off by default, remembered on this device, not in Supabase. Kept when the tab or the month changes.
  const [showBudgets, setShowBudgets] = useState(() => localStorage.getItem(BUDGETS_KEY) === '1');
  const toggleBudgets = () =>
    setShowBudgets(v => {
      localStorage.setItem(BUDGETS_KEY, v ? '0' : '1');
      return !v;
    });
  const move = (e: React.KeyboardEvent, from: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = TABS[(from + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
    setTab(next.id);
    document.getElementById(`cat-tab-${next.id}`)?.focus();
  };
  return (
    <>
      <div className="tabs cat-tabs" role="tablist" aria-label="Catégories">
        {TABS.map((t, i) => (
          <button key={t.id} id={`cat-tab-${t.id}`} type="button" role="tab" aria-selected={tab === t.id} aria-controls={`cat-panel-${t.id}`} tabIndex={tab === t.id ? 0 : -1} className={`tab${tab === t.id ? ' is-active' : ''}`} onClick={() => setTab(t.id)} onKeyDown={e => move(e, i)}>
            {t.label}
          </button>
        ))}
      </div>
      <div id={`cat-panel-${tab}`} role="tabpanel" aria-labelledby={`cat-tab-${tab}`}>
        {tab === 'indicateurs' && <IndicatorsSection key={month} month={month} showBudgets={showBudgets} onToggleBudgets={toggleBudgets} onOpenOperations={onOpenOperations} />}
        {tab === 'repartition' && <BreakdownSection key={month} month={month} />}
        {tab === 'gerer' && <ManageSection key={month} month={month} onOpenOperations={onOpenOperations} />}
      </div>
    </>
  );
}

function BreakdownSection({ month }: { month: MonthKey }) {
  const { data } = useStore();
  // Slice or row under the pointer (shared by the pie and the list, RG28) and the one row unfolded; both are forgotten when the month changes.
  const [hover, setHover] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (id: string) => setOpen(o => (o === id ? null : id));
  const breakdown = categoryBreakdown(data, month);
  const rows: CategoryShare[] = [...breakdown.rows, ...(breakdown.none ? [breakdown.none] : [])];
  const maxAmount = Math.max(...rows.map(r => r.amount), 0);
  return (
    <section className="panel cat-panel" aria-label="Répartition du mois">
      <div className="cat-title">Répartition du mois</div>
      {breakdown.total === 0 && rows.length === 0 ? (
        <div className="empty">Aucune dépense pour {monthLabel(month)}</div>
      ) : (
        <>
          <div className="cat-head">
            <span>
              Dépenses du mois : <b>{money(breakdown.total)}</b>
            </span>
            <span>
              {breakdown.uncategorizedCount} écriture{breakdown.uncategorizedCount > 1 ? 's' : ''} sans catégorie
            </span>
          </div>
          <div className="cat-split">
            <CategoryPie slices={pieSlices(breakdown)} total={breakdown.total} active={hover} onActive={setHover} onSelect={toggle} />
            <div className="cat-legend">
              {rows.map(r => (
                <ShareRow key={r.category?.id ?? 'none'} row={r} max={maxAmount} month={month} active={hover === (r.category?.id ?? 'none')} dimmed={hover !== null && hover !== (r.category?.id ?? 'none')} open={open === (r.category?.id ?? 'none')} onHover={setHover} onToggle={toggle} />
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

/**
 * One row of the breakdown. A group (spec 0068) is folded by default and unfolds into its subcategories, each of them a `ShareRow` too
 * (`onHover` absent: only first-level rows are linked to the pie). Any other row unfolds into its operations.
 */
function ShareRow({ row, max, month, active, dimmed, open, onHover, onToggle }: { row: CategoryShare; max: number; month: MonthKey; active?: boolean; dimmed?: boolean; open: boolean; onHover?: (id: string | null) => void; onToggle: (id: string) => void }) {
  const [openChild, setOpenChild] = useState<string | null>(null);
  const id = row.category?.id ?? 'none';
  const name = row.direct ? DIRECT_LABEL : (row.category?.name ?? 'Sans catégorie');
  const emoji = row.category && !row.direct ? categoryEmoji(row.category) : '';
  const domId = `cat-detail-${id}${row.direct ? '-direct' : ''}`;
  const color = row.category ? tone(row.category.hue).base : 'var(--neutral-fill)';
  return (
    <div className={`cat-share${active ? ' is-active' : ''}${dimmed ? ' is-dimmed' : ''}`} onMouseEnter={() => onHover?.(id)} onMouseLeave={() => onHover?.(null)}>
      <div className="cat-share-main">
        <button type="button" className={`cat-row cat-row-btn${row.category ? '' : ' is-none'}`} aria-expanded={open} aria-controls={domId} onClick={() => onToggle(id)} onFocus={() => onHover?.(id)} onBlur={() => onHover?.(null)}>
          <span className="dot is-9" style={{ background: color }} />
          <span className="cat-name is-share">
            {/* Kept on every row, empty without subcategories (spec 0068), so that the names stay aligned. */}
            <span className="cat-chevron">{row.children && <Icon name={open ? 'chevronDown' : 'chevronRight'} size={13} />}</span>
            {emoji ? `${emoji} ` : ''}
            {name}
          </span>
          <b className="num">{money(row.amount)}</b>
          <span className="num">{percent(row.share)}</span>
          <span className="num cat-count">({row.count})</span>
          <span className="progress" aria-hidden="true">
            <span style={{ display: 'block', height: '100%', borderRadius: 99, width: `${max > 0 ? (row.amount / max) * 100 : 0}%`, background: color }} />
          </span>
        </button>
      </div>
      {open &&
        (row.children ? (
          <div id={domId} className="cat-children" role="group" aria-label={`Détail : ${name}`}>
            {row.children.map(child => {
              const key = `${child.category!.id}${child.direct ? '-direct' : ''}`;
              return <ShareRow key={key} row={child} max={max} month={month} open={openChild === key} onToggle={() => setOpenChild(o => (o === key ? null : key))} />;
            })}
          </div>
        ) : (
          <EntryList id={domId} name={name} month={month} categoryId={row.category?.id ?? null} />
        ))}
    </div>
  );
}

/** Operations of a category for the month, listed in place. */
function EntryList({ id, name, month, categoryId }: { id: string; name: string; month: MonthKey; categoryId: string | null }) {
  const { data } = useStore();
  const entries = categoryEntries(data, month, categoryId);
  return (
    <ul id={id} className="cat-detail" aria-label={`Écritures : ${name}`}>
      {entries.length === 0 && <li className="muted">Aucune écriture</li>}
      {entries.map(e => (
        <li key={e.id}>
          <span className="cat-detail-date">{e.date.slice(8, 10)}/{e.date.slice(5, 7)}</span>
          <span className="cat-detail-label">{e.label}</span>
          <b className="num">{money(e.amount)}</b>
        </li>
      ))}
    </ul>
  );
}

/** A gap to the average (`Variation`) or to the budget (`BudgetGap`, never « nouveau »). */
type Gap = BudgetGap & { isNew?: boolean };
const signed = (n: number, text: string) => (n > 0 ? `+${text}` : text);
const spendGapColor = (delta: number) => (delta > 0 ? BAD : delta < 0 ? GOOD : undefined);

/** « +85,00 € · +21,3 % » or « 0,00 € »: the sign is always written, never colour alone (RG5, RG6). */
const fullGapText = (v: Gap) => `${money(v.delta, true)}${v.isNew ? ' · nouveau' : v.percent !== null ? ` · ${signed(v.percent, percent(v.percent).replace('-', '−'))}` : ''}`;
/** What is shown: a new line (average 0) only says « nouveau »; the amount stays in the hidden text (`SrGap`). */
const gapText = (v: Gap) => (v.isNew ? 'nouveau' : fullGapText(v));
/** Hidden complement for screen readers: the visible « nouveau » plus this gives « nouveau, +X € », once. */
const SrGap = ({ v }: { v: Gap }) => (v.isNew ? <span className="sr-only">, {money(v.delta, true)}</span> : null);

/** Chip of a gap: red above the average, green below, neutral when equal (RG6). */
function GapChip({ v, cell = false }: { v: Gap; cell?: boolean }) {
  return (
    <span role={cell ? 'cell' : undefined} className={`state-chip ${v.isNew ? 'is-violet' : v.delta > 0 ? 'is-red' : v.delta < 0 ? 'is-green' : 'is-neutral'}`}>
      {gapText(v)}
      <SrGap v={v} />
    </span>
  );
}

/** Current month (spec 0054, RG20): no gap to the average, « — » with a tooltip. */
const CURRENT_MONTH = 'mois en cours';
const NO_GAP = (
  <span className="cat-avg" title={CURRENT_MONTH}>
    —
  </span>
);
const NO_REFERENCE = <span className="cat-noref">pas de référence</span>;
const NO_REFERENCE_CELL = (
  <span role="cell" className="cat-noref">
    pas de référence
  </span>
);
type SortKey = 'name' | 'amount' | 'average' | 'gap';
interface Sort { key: SortKey; dir: 'asc' | 'desc' }
const SORT_VALUE: Record<Exclude<SortKey, 'name'>, (r: IndicatorRow) => number | null> = {
  amount: r => r.amount,
  average: r => r.average,
  gap: r => r.variation?.delta ?? null,
};

/** Header with its two arrows: a click on the active arrow brings the default order (the one of the categories list) back. */
function SortHead({ label, k, sort, onSort, num = false }: { label: string; k: SortKey; sort: Sort | null; onSort: (s: Sort | null) => void; num?: boolean }) {
  const on = (dir: 'asc' | 'desc') => sort?.key === k && sort.dir === dir;
  const arrow = (dir: 'asc' | 'desc') => (
    <button type="button" className={`sort-btn${on(dir) ? ' is-on' : ''}`} aria-pressed={on(dir)} aria-label={`Trier par ${label.toLowerCase()} ${dir === 'asc' ? 'croissant' : 'décroissant'}`} onClick={() => onSort(on(dir) ? null : { key: k, dir })}>
      <Icon name={dir === 'asc' ? 'chevronUp' : 'chevronDown'} size={11} />
    </button>
  );
  return (
    <span title={label} role="columnheader" className={`sort-head${num ? ' num' : ''}`} aria-sort={sort?.key === k ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
      {label}
      <span className="sort-arrows">{arrow('asc')}{arrow('desc')}</span>
    </span>
  );
}

const rowName = (r: IndicatorRow) => (r.direct ? DIRECT_LABEL : r.category ? categoryLabel(r.category) : 'Sans catégorie');
/** Key of a row of the table: a parent and its « Non détaillé » share the same category id. */
const rowKey = (r: IndicatorRow) => `${r.category?.id ?? 'none'}${r.direct ? '-direct' : ''}`;

/** Filter of the Opérations screen for one row of the table (spec 0069, RG5 to RG7). */
const rowFocus = (r: IndicatorRow): OperationsFocus =>
  r.category ? { categoryId: r.category.id, directOnly: r.direct, label: rowName(r) } : { uncategorized: true, label: rowName(r) };

/** « janv.–oct. 2026 », or « janv. 2026 » for a single month. */
function referenceLabel(months: MonthKey[]): string {
  const first = parseMonth(months[0]);
  const last = parseMonth(months[months.length - 1]);
  return months.length === 1 ? `${MONTH_SHORT[first.month]} ${first.year}` : `${MONTH_SHORT[first.month]}–${MONTH_SHORT[last.month]} ${last.year}`;
}

/** Tab « Indicateurs » (spec 0052): the month shown against the monthly average of its year, over the past months only. Read only; a right click on a row opens its operations (spec 0069). */
function IndicatorsSection({ month, showBudgets, onToggleBudgets, onOpenOperations }: { month: MonthKey; showBudgets: boolean; onToggleBudgets: () => void; onOpenOperations: (f: OperationsFocus) => void }) {
  const { data } = useStore();
  const [openId, setOpenId] = useState<string | null>(null);
  // Operations unfolded inside an open group (spec 0068).
  const [openChildId, setOpenChildId] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort | null>(null);
  const r = categoryIndicators(data, month, currentMonthKey(), showBudgets);
  const s = r.summary;
  const hasReference = r.reference.length > 0;
  const labels = r.trendMonths.map(m => `${MONTH_SHORT[parseMonth(m).month]} ${m.slice(0, 4)}`);
  // Two parts side by side, in the order of the sort: the first half on the left, the rest (« Sans catégorie » last) on the right.
  const order = new Map((data.categories ?? []).map((c, i) => [c.id, i]));
  const byOrder = (a: IndicatorRow, b: IndicatorRow) => (order.get(a.category!.id) ?? 0) - (order.get(b.category!.id) ?? 0);
  const real = r.rows.filter(x => x.category !== null);
  const none = r.rows.filter(x => x.category === null);
  const dir = sort?.dir === 'desc' ? -1 : 1;
  const compare = !sort
    ? byOrder
    : (a: IndicatorRow, b: IndicatorRow) => {
        if (sort.key === 'name') return dir * a.category!.name.localeCompare(b.category!.name, 'fr');
        const va = SORT_VALUE[sort.key](a);
        const vb = SORT_VALUE[sort.key](b);
        if (va === null || vb === null) return va === vb ? byOrder(a, b) : va === null ? 1 : -1; // no value: last, both ways
        return dir * (va - vb) || byOrder(a, b);
      };
  const sortedReal = [...real].sort(compare);
  /** Detail of a group, in the order of the sort, « Non détaillé » always last. */
  const sortedChildren = (children: IndicatorRow[]) => [...children].sort((a, b) => Number(!!a.direct) - Number(!!b.direct) || compare(a, b));
  const rows = [...sortedReal, ...none];
  const half = Math.ceil(rows.length / 2);
  const parts = [rows.slice(0, half), rows.slice(half)].filter(p => p.length > 0);
  const toggle = (row: IndicatorRow) => setOpenId(o => (o === (row.category?.id ?? 'none') ? null : row.category?.id ?? 'none'));
  /** From the strip: unfold the category in the table below and bring it into view. */
  const open = (row: IndicatorRow) => {
    const id = row.category?.id ?? 'none';
    setOpenId(id);
    window.setTimeout(() => document.getElementById(`cat-ind-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 0);
  };
  /** Right click on a row (spec 0069, RG1): the screen Opérations instead of the menu of the browser. */
  const openRow = (e: React.MouseEvent, row: IndicatorRow) => {
    e.preventDefault();
    onOpenOperations(rowFocus(row));
  };
  /** One line of the table. An open group (spec 0068) is followed by its detail, otherwise an open line by its operations. */
  const renderRow = (row: IndicatorRow, isOpen: boolean, onToggle: () => void, isChild = false) => {
    const name = row.direct ? DIRECT_LABEL : (row.category?.name ?? 'Sans catégorie');
    const color = row.category ? tone(row.category.hue).base : 'var(--neutral-fill)';
    const key = rowKey(row);
    const what = row.children ? 'le détail' : 'les opérations';
    return (
      <Fragment key={key}>
        <div id={`cat-ind-${key}`} className={`cat-ind-row${row.category ? '' : ' is-none'}${showBudgets ? ' has-budget' : ''}${isChild ? ' is-child' : ''}`} role="row" onContextMenu={e => openRow(e, row)}>
          <span className="dot is-9" role="presentation" aria-hidden="true" style={{ background: color }} />
          <span role="cell" className="cat-name" title={`${rowName(row)}\nClic droit : voir les opérations`}>{rowName(row)}</span>
          <b role="cell" className="num">{money(row.amount)}</b>
          {showBudgets && <span role="cell" className="num cat-avg">{row.budget !== null ? money(row.budget) : '—'}</span>}
          {showBudgets && (row.budgetGap ? <GapChip v={row.budgetGap} cell /> : <span role="cell" className="num cat-avg">—</span>)}
          {row.average !== null && row.variation ? (
            <>
              <span role="cell" className="num cat-avg">{money(row.average)}</span>
              <GapChip v={row.variation} cell />
            </>
          ) : row.average !== null && r.isCurrent ? (
            <>
              <span role="cell" className="num cat-avg">{money(row.average)}</span>
              <span role="cell" className="num cat-avg" title={CURRENT_MONTH}>—</span>
            </>
          ) : (
            <>
              {NO_REFERENCE_CELL}
              {NO_REFERENCE_CELL}
            </>
          )}
          <span role="cell">
            <Sparkline values={row.trend} labels={labels} color={color} width={showBudgets ? 52 : 86} />
          </span>
          <span role="cell">
            <button type="button" className="icon-link" aria-expanded={isOpen} aria-controls={`cat-detail-${key}`} aria-label={`${isOpen ? 'Masquer' : 'Voir'} ${what} : ${name}`} title={`Voir ${what}`} onClick={onToggle}>
              <Icon name={isOpen ? 'chevronDown' : 'chevronRight'} size={15} />
            </button>
          </span>
        </div>
        {isOpen &&
          (row.children ? (
            <div id={`cat-detail-${key}`} className="cat-ind-children">
              {sortedChildren(row.children).map(child => renderRow(child, openChildId === rowKey(child), () => setOpenChildId(o => (o === rowKey(child) ? null : rowKey(child))), true))}
            </div>
          ) : (
            <EntryList id={`cat-detail-${key}`} name={name} month={month} categoryId={row.category?.id ?? null} />
          ))}
      </Fragment>
    );
  };
  /** Rise / fall column of the strip: the category is a button (RG16); « — » and a message when there is nothing to click. */
  const pick = (label: string, row: IndicatorRow | null, empty: string) => {
    const clickable = hasReference && row !== null && row.variation !== null;
    // A group (spec 0068) unfolds into its detail, not into operations.
    const action = row?.children ? 'Voir le détail' : 'Voir les opérations';
    return (
      <div className="dash-kpi">
        <div className="kpi-label">{label}</div>
        <div className="dash-val cat-kpi-name">
          {clickable ? (
            <button type="button" className="cat-kpi-btn" aria-label={`${action} : ${row.category?.name}`} title={action} onClick={() => open(row)}>
              {rowName(row)}
            </button>
          ) : (
            '—'
          )}
        </div>
        <div className="dash-sub" style={{ color: clickable ? (row.variation!.isNew ? 'var(--violet-ink)' : spendGapColor(row.variation!.delta)) : undefined }}>
          {clickable ? <>{gapText(row.variation!)}<SrGap v={row.variation!} /></> : r.isCurrent && hasReference ? CURRENT_MONTH : hasReference ? empty : 'pas de référence'}
        </div>
      </div>
    );
  };
  return (
    <>
      <section className="panel cat-panel is-ind" aria-label="Indicateurs du mois">
        <div className="cat-head is-ind">
          <div className="cat-title">Indicateurs du mois</div>
          <span className="state-chip is-violet">{hasReference ? `Moyenne ${referenceLabel(r.reference)}` : 'Aucune référence'}</span>
        </div>
        {r.empty ? (
          <div className="empty">Aucune dépense pour {monthLabel(month)}</div>
        ) : (
          <div className="dash-kpis cat-kpis">
            <div className="dash-kpi is-hero">
              <div className="kpi-label">Dépenses du mois</div>
              <div className="dash-hero">{money(s.total)}</div>
              <div className="dash-sub">
                {s.average !== null && s.variation ? (
                  <>
                    moy. {money(s.average)} <GapChip v={s.variation} />
                  </>
                ) : s.average !== null && r.isCurrent ? (
                  <>
                    moy. {money(s.average)} {NO_GAP}
                  </>
                ) : (
                  NO_REFERENCE
                )}
              </div>
            </div>
            {pick('Plus forte hausse', s.topRise, 'Aucune catégorie au-dessus de sa moyenne')}
            {pick('Plus forte baisse', s.topFall, 'Aucune catégorie en dessous de sa moyenne')}
            <div className="dash-kpi">
              <div className="kpi-label">Sans catégorie</div>
              <div className="dash-val" style={{ color: s.uncategorizedAmount === 0 ? 'var(--muted)' : undefined }}>{money(s.uncategorizedAmount)}</div>
              <div className="dash-sub">
                {s.uncategorizedCount} écriture{s.uncategorizedCount > 1 ? 's' : ''}
              </div>
            </div>
          </div>
        )}
      </section>
      {!r.empty && (
        <section className="panel cat-panel is-ind" aria-label="Par catégorie">
          <div className="cat-head is-ind">
            <div className="cat-title">Par catégorie</div>
            <button type="button" role="switch" aria-checked={showBudgets} className={`switch${showBudgets ? ' is-on' : ''}`} onClick={onToggleBudgets}>
              <span className="switch-track">
                <span className="switch-thumb" />
              </span>
              Montants budgétés
            </button>
          </div>
          <div className={`cat-ind-parts${showBudgets ? ' has-budget' : ''}`}>
            {parts.map((part, i) => (
              <div key={i} role="table" aria-label={`Indicateurs par catégorie, partie ${i + 1}`}>
                <div role="rowgroup">
                  <div className={`cat-ind-row is-head${showBudgets ? ' has-budget' : ''}`} role="row">
                    <span role="presentation" aria-hidden="true" />
                    <SortHead label="Catégorie" k="name" sort={sort} onSort={setSort} />
                    <SortHead label="Mois" k="amount" sort={sort} onSort={setSort} num />
                    {showBudgets && <span role="columnheader" className="num" title="Budget">Budget</span>}
                    {showBudgets && <span role="columnheader" className="num" title="Écart budget">Écart budget</span>}
                    <SortHead label="Moyenne" k="average" sort={sort} onSort={setSort} num />
                    <SortHead label={showBudgets ? 'Écart moy.' : 'Écart'} k="gap" sort={sort} onSort={setSort} num />
                    <span role="columnheader">Tendance</span>
                    <span role="presentation" aria-hidden="true" />
                  </div>
                </div>
                <div role="rowgroup">
                  {part.map(row => renderRow(row, openId === rowKey(row), () => toggle(row)))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function ManageSection({ month, onOpenOperations }: { month: MonthKey; onOpenOperations: (f: OperationsFocus) => void }) {
  const { data, update } = useStore();
  const categories = data.categories ?? [];
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const add = () => {
    const parsed = parseCategoryName(name, categories);
    if ('error' in parsed) {
      setError(parsed.error);
      return;
    }
    const id = newId('cat');
    update(d => void addCategory(d, name, id));
    setName('');
    setError('');
  };
  // Spec 0057: copy the budgets of the previous month into the month shown.
  const plan = planBudgetCopy(data, month);
  const copyBudgets = () => {
    // The message comes from the plan on the data shown (update runs later, on a copy); the write recomputes it on the latest data.
    setMessage(copyBudgetsMessage({ source: plan.source, copied: plan.toCopy.length, ignored: plan.ignored, sourceCount: plan.sourceCount }));
    update(d => void copyPreviousMonthBudgets(d, month));
    setError('');
  };
  return (
    <section className="panel cat-panel" aria-label="Gérer">
      <div className="cat-title">Gérer</div>
      <div className="cat-add">
        <input className="text-input" value={name} placeholder="Nouvelle catégorie…" aria-label="Nouvelle catégorie" onChange={e => { setName(e.target.value); setError(''); }} onKeyDown={e => e.key === 'Enter' && add()} />
        <button type="button" className="btn-dark" onClick={add}>
          Ajouter
        </button>
        <button type="button" className="btn-outline cat-copy" disabled={plan.sourceCount === 0} title={plan.sourceCount === 0 ? `Aucun budget en ${monthInSentence(plan.source)}` : undefined} onClick={copyBudgets}>
          Copier le budget {ofMonthName(plan.source)}
        </button>
      </div>
      {error && <div className="alert-box" role="alert">{error}</div>}
      {message && <div className="alert-box" role="alert">{message}</div>}
      {categories.length === 0 && <div className="empty">Aucune catégorie, ajoutes-en une</div>}
      <div className="cat-cards">
        {orderedCategories(categories).map(({ category: c }) => (
          <ManageCard key={c.id} category={c} categories={categories} month={month} onMessage={setMessage} onOpenOperations={onOpenOperations} />
        ))}
      </div>
    </section>
  );
}

/** One card per category (spec 0054, RG14): dot, emoji, name, usage, monthly budget and the actions. */
function ManageCard({ category: c, categories, month, onMessage, onOpenOperations }: { category: Category; categories: Category[]; month: MonthKey; onMessage: (m: string) => void; onOpenOperations: (f: OperationsFocus) => void }) {
  const { data, update } = useStore();
  const [editing, setEditing] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  const used = categoryUsage(data, c.id);
  // Spec 0068: one level only, so a category with subcategories cannot be attached, nor deleted.
  const hasChildren = childrenOf(categories, c.id).length > 0;
  const parentId = parentIdOf(c, categories);
  const parents = categories.filter(p => p.id !== c.id && parentIdOf(p, categories) === undefined);
  const save = () => {
    if (editing === null) return;
    const parsed = parseCategoryName(editing, categories, c.id);
    if ('error' in parsed) {
      setError(parsed.error);
      return;
    }
    update(d => void renameCategory(d, c.id, editing));
    setEditing(null);
    setError('');
  };
  const remove = () => {
    if (!window.confirm(`Supprimer la catégorie « ${c.name} » ?`)) return;
    onMessage('');
    update(d => void deleteCategory(d, c.id));
  };
  const emojiPicker = (
    <span className="acc-picker">
      <button type="button" className="btn-outline emoji-btn" aria-label={`Choisir l’emoji de ${c.name}`} title="Choisir un emoji" onClick={() => setPicking(p => !p)}>
        {categoryEmoji(c) || '＋'}
      </button>
      {picking && (
        <>
          <div className="backdrop" onClick={() => setPicking(false)} />
          <div className="popmenu emoji-menu">
            {EMOJI_CHOICES.map(e => (
              <button key={e} type="button" className={`emoji-choice${categoryEmoji(c) === e ? ' is-on' : ''}`} onClick={() => { update(d => void setCategoryEmoji(d, c.id, e)); setPicking(false); }}>
                {e}
              </button>
            ))}
            <button type="button" className="emoji-reset" onClick={() => { update(d => void setCategoryEmoji(d, c.id, '')); setPicking(false); }}>
              Emoji par défaut
            </button>
          </div>
        </>
      )}
    </span>
  );
  return (
    <div className={`panel cat-card${parentId ? ' is-child' : ''}`} style={toneVars(c.hue)}>
      <div className="cat-card-head">
        <span className="dot is-9" style={{ background: tone(c.hue).base }} />
        {emojiPicker}
        {editing === null ? (
          <span className="cat-name" title={c.name}>{c.name}</span>
        ) : (
          <input className="text-input" autoFocus value={editing} aria-label={`Nouveau nom de ${c.name}`} onChange={e => { setEditing(e.target.value); setError(''); }} onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') { setEditing(null); setError(''); } }} />
        )}
      </div>
      <div className="cat-card-body">
        {error && <span className="cat-error" role="alert">{error}</span>}
        {/* A parent counts only the expenses classed on itself (spec 0068): said so, since its group holds more. */}
        <div className="cat-count">
          {used} dépense{used > 1 ? 's' : ''}
          {hasChildren ? ` directe${used > 1 ? 's' : ''}` : ''}
        </div>
        {/* The tooltip is on the label: a disabled field does not show its own in every browser. */}
        <label className="cat-parent" title={hasChildren ? HAS_CHILDREN_MESSAGE : undefined}>
          <span className="cat-count">Catégorie parente</span>
          <select className="su-select" disabled={hasChildren} value={parentId ?? ''} aria-label={`Catégorie parente de ${c.name}`} onChange={e => { const next = e.target.value || undefined; onMessage(''); update(d => void setCategoryParent(d, c.id, next)); }}>
            <option value="">Aucune</option>
            {parents.map(p => (
              <option key={p.id} value={p.id}>
                {categoryLabel(p)}
              </option>
            ))}
          </select>
        </label>
        <BudgetField key={`${c.id}-${month}`} category={c} month={month} />
        <div className="cat-card-actions">
          {editing === null ? (
            <>
              <button type="button" className="icon-link" aria-label={`Voir les dépenses : ${c.name}`} title="Voir les dépenses" onClick={() => onOpenOperations({ categoryId: c.id, label: c.name })}>
                <Icon name="list" size={15} />
              </button>
              <button type="button" className="btn-outline" aria-label={`Renommer ${c.name}`} onClick={() => setEditing(c.name)}>
                Renommer
              </button>
              <button type="button" className="btn-outline is-danger" aria-label={`Supprimer ${c.name}`} disabled={hasChildren || used > 0} title={hasChildren ? HAS_CHILDREN_MESSAGE : used > 0 ? usedMessage(used) : undefined} onClick={remove}>
                Supprimer
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn-dark" onClick={save}>
                Enregistrer
              </button>
              <button type="button" className="btn-outline" onClick={() => { setEditing(null); setError(''); }}>
                Annuler
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * « Budget mensuel » of a category for the month shown (spec 0054, RG4 to RG6). Read as an amount on a light background (« Ajouter un budget » when
 * there is none); a click, Entrée or Espace turns it into a field. Entrée saves, Échap puts the saved value back, an empty field removes the budget.
 * Leaving the field (blur) saves a valid text; an invalid one keeps the field open with its message and saves nothing. After Entrée or Échap the
 * focus goes back to the amount, so the keyboard flow is not lost. Remounted (see `key`) when the month changes.
 */
function BudgetField({ category: c, month }: { category: Category; month: MonthKey }) {
  const { data, update } = useStore();
  const saved = budgetOf(data, c.id, month);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const readRef = useRef<HTMLButtonElement>(null);
  // Set by Entrée / Échap: the field closes by itself, so the blur that follows must not save again, and the focus goes back to the amount.
  const closedByKey = useRef(false);
  useEffect(() => {
    if (!editing && closedByKey.current) {
      closedByKey.current = false;
      readRef.current?.focus();
    }
  }, [editing]);
  const open = () => {
    setDraft(rawNumber(saved));
    setError('');
    setEditing(true);
  };
  /** Saves the draft; « invalid » (message shown) saves nothing. */
  const save = (): SavedDraft => {
    const parsed = parseBudgetInput(draft);
    if ('error' in parsed) {
      setError(parsed.error);
      return 'invalid';
    }
    update(d => void setCategoryBudget(d, c.id, month, draft));
    setEditing(false);
    return parsed.value === null ? 'none' : 'budget';
  };
  const cancel = () => {
    setEditing(false);
    setError('');
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      closedByKey.current = true;
      if (save() === 'invalid') closedByKey.current = false;
    } else if (e.key === 'Escape') {
      closedByKey.current = true;
      cancel();
    }
  };
  const onBlur = () => {
    if (closedByKey.current) return;
    save();
  };
  return (
    <div className="cat-budget">
      <div className="cat-budget-line">
        <span className="cat-count">Budget mensuel</span>
        {editing ? (
          <>
            <input className="cell-input cat-budget-input" autoFocus inputMode="decimal" value={draft} placeholder="—" aria-label={`Budget mensuel : ${c.name}`} aria-invalid={error ? true : undefined} onChange={e => { setDraft(e.target.value); setError(''); }} onKeyDown={onKey} onBlur={onBlur} />
            <span className="cat-count">€</span>
          </>
        ) : (
          <button ref={readRef} type="button" className={`cell cat-budget-read${saved === null ? ' is-empty' : ''}`} aria-label={saved === null ? `Ajouter un budget mensuel : ${c.name}` : `Modifier le budget mensuel de ${c.name} : ${money(saved)}`} title="Modifier le budget" onClick={open}>
            {saved === null ? 'Ajouter un budget' : money(saved)}
          </button>
        )}
      </div>
      {error && <span className="cat-error" role="alert">{error}</span>}
      <ApplyBudgetAction category={c} month={month} editing={editing} saveDraft={save} />
    </div>
  );
}

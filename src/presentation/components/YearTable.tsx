import { Fragment, useState, type ReactNode } from 'react';
import { envelopeLabel } from '../../domain/envelopeLabel';
import { money, MONTH_SHORT, monthLabel, percent } from '../../domain/format';
import { ALL_MONTHS, BLOCK_GOOD, comparedMonths, compareMonthsOfRow, evolution, isEmptyLine, totalAndMean, type Good } from '../../domain/yearColumns';
import { yearCellEntries, yearLineDetails, type YearBlock, type YearBlockId, type YearLine, type YearValues, type YearViewData } from '../../domain/yearView';
import { useStore } from '../state/store';
import { useUi } from '../state/ui';
import type { OperationsFocus } from '../screens/Expenses';
import { DetailsBubble } from './DetailsBubble';
import { Icon } from './Icon';
import { toneVars } from './tone';
import type { YearFilterState } from './yearFilterState';
import { DASH, shown, signedAmount, signedPercent, tableAmount } from './yearFormat';
import { YEAR_HUES } from './yearHues';

interface Props {
  view: YearViewData;
  filters: YearFilterState;
  showEvolution: boolean;
  openBlocks: ReadonlySet<YearBlockId>;
  onToggleBlock: (id: YearBlockId) => void;
  today: string;
  onOpenOperations: (month: string, focus: OperationsFocus) => void;
}

/** A line of the table: where its entries are found (click, recap and « Détails »). */
interface LineRef {
  block: YearBlockId;
  section: string;
  name: string;
}

/** `line` and `sum` show « — » for a zero and have an evolution; `rest` and `balance` show « 0 » and turn red below zero (RG11, RG22, RG24). */
type RowKind = 'line' | 'sum' | 'rest' | 'balance';

/** Width of the label column (app.css) and of a column of amounts with cents. */
const LABEL_WIDTH = 196;
const CENTS_COLUMN = 98;

/** The cascade table of the Vue annuelle (spec 0060): read-only, it only lays out what `yearView` returns. */
export function YearTable({ view, filters, showEvolution, openBlocks, onToggleBlock, today, onOpenOperations }: Props) {
  const { data } = useStore();
  const { openMenu } = useUi();
  const [details, setDetails] = useState<{ title: string; text: string; rect: DOMRect } | null>(null);
  const { compare, hiddenBlocks, hideEmpty, totalsOnly, cents } = filters;
  const pair = comparedMonths(view.months, filters.choice);
  // In a comparison the two months keep the calendar order; « Écart » stays B − A (RG52).
  const columns = compare ? [pair.a, pair.b].sort((a, b) => a - b) : filters.months;
  const summaryHeads = compare ? ['Écart', 'Écart %'] : ['Total', 'Moyenne'];
  // « Dépenses » changes what the envelope lines and their total show, nothing else (RG65, RG66): every other row comes from the allocations.
  const spending = view.mode === 'real' && filters.envelopes === 'spent';
  const shownValues = (item: { values: YearValues; spent?: YearValues }) => (spending && item.spent ? item.spent : item.values);
  // Spending going up is bad news, unlike an allocation (RG54).
  const goodOf = (id: YearBlockId): Good => (spending && id === 'env' ? 'down' : BLOCK_GOOD[id]);

  const monthCells = (values: YearValues, kind: RowKind, good?: Good, line?: LineRef) =>
    columns.map(i => {
      const v = values[i];
      const month = view.months[i].month;
      const delta = showEvolution && !compare && (kind === 'line' || kind === 'sum') ? evolution(values, i) : null;
      const entries = line && v !== null ? yearCellEntries(data, month, line.block, line.section, line.name) : null;
      const open = entries ? () => onOpenOperations(month, { type: entries.type, target: entries.target, label: `${line!.name} · ${monthLabel(month)}` }) : undefined;
      const rest = entries ? entries.count - entries.top.length : 0;
      // The cell and the entries behind it do not show the same thing: the recap says the other amount (RG28, RG67).
      const envelope = line?.block === 'env' && view.mode === 'real' ? line : null;
      const other = !envelope ? [] : spending ? [`Alloué ce mois · ${money(view.blocks.find(x => x.id === 'env')!.sections[0].lines.find(x => x.name === envelope.name && !x.deleted)!.values[i] ?? 0)}`] : ['Dépensé ce mois'];
      const recap = entries
        ? [
            ...other,
            `${entries.count} opération${entries.count > 1 ? 's' : ''} · ${money(entries.total)}`,
            ...entries.top.map(t => `${t.date.slice(8, 10)}/${t.date.slice(5, 7)} · ${t.label} · ${money(t.amount)}`),
            ...(rest > 0 ? [`… et ${rest} autre${rest > 1 ? 's' : ''}`] : []),
            'Cliquer pour voir le détail',
          ].join('\n')
        : undefined;
      const negative = (kind === 'rest' || kind === 'balance') && v !== null && shown(v, cents) < 0;
      const text = tableAmount(v, kind === 'line' || kind === 'sum', cents);
      return (
        <td
          key={i}
          className={`yv-num${text === DASH ? ' is-empty' : ''}${negative ? ' is-neg' : ''}${month === today ? ' is-now' : ''}${open ? ' is-link' : ''}`}
          onClick={open}
          title={recap}
          role={open ? 'link' : undefined}
          tabIndex={open ? 0 : undefined}
          onKeyDown={open ? e => e.key === 'Enter' && open() : undefined}
        >
          {delta !== null && (
            <span className={`yv-delta${good ? ((delta > 0) === (good === 'up') ? ' is-good' : ' is-bad') : ''}`} title="Évolution par rapport au mois précédent">
              {delta > 0 ? '+' : '−'}
              {percent(Math.abs(delta))}
            </span>
          )}
          {text}
        </td>
      );
    });

  const summaryCells = (values: YearValues, kind: RowKind, good: Good) => {
    // Balances have neither a total nor a mean nor a difference (RG20, RG57).
    if (kind === 'balance') return <><td className="yv-sumcol" /><td className="yv-sumcol" /></>;
    if (compare) {
      const c = compareMonthsOfRow(values, pair, view.months, good);
      // A difference that rounds to zero is shown « 0 », without colour.
      const color = c.favourable === null || shown(c.diff!, cents) === 0 ? ' is-flat' : c.favourable ? ' is-good' : ' is-bad';
      return (
        <>
          <td className={`yv-num yv-sumcol${color}`}>{signedAmount(c.diff, cents)}</td>
          <td className={`yv-num yv-sumcol${color}`}>{signedPercent(c.pct)}</td>
        </>
      );
    }
    const { total, mean } = totalAndMean(values, columns);
    return [total, mean].map((v, k) => (
      <td key={k} className={`yv-num yv-sumcol${kind === 'rest' && v !== null && shown(v, cents) < 0 ? ' is-neg' : ''}`}>
        {tableAmount(v, kind !== 'rest', cents)}
      </td>
    ));
  };

  /** « Solde compte »: undefined = the row has none (empty cell), null = no account or unknown balance. */
  const balanceCell = (balance?: number | null) => <td className="yv-num yv-balance">{balance === undefined ? '' : balance === null ? DASH : cents ? tableAmount(balance, false, true) : money(Math.round(balance))}</td>;

  const row = (className: string, label: ReactNode, values: YearValues, kind: RowKind, good: Good, balance?: number | null, hue?: number) => (
    <tr className={className} style={hue === undefined ? undefined : toneVars(hue)}>
      <th scope="row">{label}</th>
      {monthCells(values, kind, good)}
      {summaryCells(values, kind, good)}
      {balanceCell(balance)}
    </tr>
  );

  const headCells = () => (
    <>
      {columns.map(i => (
        <td key={i}>{MONTH_SHORT[i]}</td>
      ))}
      {summaryHeads.map(h => (
        <td key={h} className="yv-sumcol">
          {h}
        </td>
      ))}
      <td className="yv-balance" />
    </>
  );

  const hasBalance = (id: YearBlockId) => id === 'inv' || id === 'epa' || id === 'env';

  const lineRow = (b: YearBlock, section: string, l: YearLine) => (
    <tr
      key={l.deleted ? 'deleted-envelopes' : l.name}
      className="yv-line"
      onContextMenu={e => {
        setDetails(null);
        const rect = e.currentTarget.getBoundingClientRect();
        const text = yearLineDetails(data, view.year, b.id, section, l.name);
        openMenu(e, l.name, text ? [{ label: 'Détails', onSelect: () => setDetails({ title: l.name, text, rect }) }] : [{ label: 'Aucun détail saisi', onSelect: () => {} }]);
      }}
    >
      <th scope="row">{envelopeLabel(l)}</th>
      {monthCells(shownValues(l), 'line', goodOf(b.id), l.deleted ? undefined : { block: b.id, section, name: l.name })}
      {summaryCells(shownValues(l), 'line', goodOf(b.id))}
      {balanceCell(hasBalance(b.id) ? l.balance : undefined)}
    </tr>
  );

  /** Band, lines and total of a block; nothing at all when the block is filtered out (RG46). */
  const blockRows = (id: YearBlockId, restant?: YearValues) => {
    if (hiddenBlocks.has(id)) return null;
    const b = view.blocks.find(x => x.id === id)!;
    const isOpen = openBlocks.has(id);
    return (
      <tbody key={id}>
        <tr className="yv-band" style={toneVars(YEAR_HUES[id])}>
          <th scope="row">
            <button type="button" aria-expanded={isOpen} onClick={() => onToggleBlock(id)}>
              <span className={`yv-chev${isOpen ? ' is-open' : ''}`}>
                <Icon name="chevronRight" size={13} />
              </span>
              {spending && id === 'env' ? `${b.label} · dépenses` : b.label}
            </button>
          </th>
          {headCells()}
        </tr>
        {isOpen &&
          !totalsOnly &&
          b.sections.map(s => {
            // A revenue line with nothing over the whole year has no row, whatever the filters (RG71); neither has « Enveloppes supprimées »
            // when it has nothing to show in the chosen reading.
            const present = s.lines.filter(l => !((id === 'rev' || l.deleted) && isEmptyLine(shownValues(l), ALL_MONTHS)));
            const lines = hideEmpty ? present.filter(l => !isEmptyLine(shownValues(l), columns)) : present;
            if (lines.length === 0) return null;
            return (
              <Fragment key={s.title}>
                {s.title && (
                  <tr className="yv-section">
                    <th scope="row">{s.title}</th>
                    <td colSpan={columns.length + 3} />
                  </tr>
                )}
                {lines.map(l => lineRow(b, s.title, l))}
              </Fragment>
            );
          })}
        {row('yv-total', id === 'rev' ? 'Total revenus' : 'Total', shownValues(b), 'sum', goodOf(id), hasBalance(id) ? b.balance : undefined, YEAR_HUES[id])}
        {restant && row('yv-rest', 'Restant', restant, 'rest', 'up')}
      </tbody>
    );
  };

  return (
    <>
      <div className="panel-lg yv-scroll" tabIndex={0} role="region" aria-label={`Tableau annuel ${view.year}`}>
        {/* Two decimals need wider columns: the table then scrolls sideways, the labels staying in place. */}
        <table className="yv-table" style={cents ? { minWidth: LABEL_WIDTH + (columns.length + 3) * CENTS_COLUMN } : undefined}>
          <thead>
            <tr>
              <th scope="col">Budget annuel {view.year}</th>
              {columns.map(i => {
                const m = view.months[i];
                const mark = compare ? (i === pair.a ? 'A' : 'B') : '';
                return (
                  <th key={i} scope="col" className={m.month === today ? 'is-now' : undefined} aria-label={monthLabel(m.month)} aria-current={m.month === today ? 'date' : undefined}>
                    <span className="yv-caption">{[mark, m.caption].filter(Boolean).join(' · ')}</span>
                    {MONTH_SHORT[i]}
                  </th>
                );
              })}
              {summaryHeads.map(h => (
                <th key={h} scope="col" className="yv-sumcol">
                  {h}
                </th>
              ))}
              <th scope="col" className="yv-balance" title="Solde du compte associé à la fin du dernier mois (enveloppes : virtuel + espèces)">
                Solde compte
              </th>
            </tr>
          </thead>
          <tbody>{row('yv-period', 'Solde de début de période', view.opening, 'balance', 'up')}</tbody>
          {blockRows('rev')}
          {blockRows('fix', view.remaining.fix)}
          {blockRows('var', view.remaining.var)}
          {blockRows('cre')}
          <tbody>
            {row('yv-grand', 'Total des dépenses', view.expenses, 'sum', 'down', undefined, YEAR_HUES.cre)}
            {row('yv-rest', 'Restant', view.remaining.expenses, 'rest', 'up')}
          </tbody>
          {blockRows('inv', view.remaining.inv)}
          {blockRows('epa', view.remaining.epa)}
          {blockRows('env')}
          <tbody>
            {row('yv-grand', 'Total épargne et placements', view.savings, 'sum', 'up', undefined, YEAR_HUES.epa)}
            {row('yv-rest', 'Restant', view.remaining.savings, 'rest', 'up')}
          </tbody>
          <tbody>
            {row('yv-period', 'Solde de fin de période', view.closing, 'balance', 'up')}
            <tr className="yv-accounts">
              <th scope="row">Total des soldes comptes</th>
              <td colSpan={columns.length + 2} />
              {balanceCell(view.balanceTotal)}
            </tr>
          </tbody>
        </table>
      </div>
      {details && <DetailsBubble title={details.title} text={details.text} rect={details.rect} onClose={() => setDetails(null)} />}
    </>
  );
}

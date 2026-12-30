import { useState } from 'react';
import { currentMonthKey } from '../../domain/format';
import { YEAR_BLOCKS, yearView, type YearBlockId, type YearMode } from '../../domain/yearView';
import { YearCategories } from '../components/YearCategories';
import { Switch, YearFilters } from '../components/YearFilters';
import { initialFilters, toggled } from '../components/yearFilterState';
import { YearIndicatorsPanel } from '../components/YearIndicatorsPanel';
import { YearTable } from '../components/YearTable';
import { useStore } from '../state/store';
import type { OperationsFocus } from './Expenses';

const TABS = [
  ['table', 'Tableau'],
  ['indicators', 'Indicateurs'],
  ['categories', 'Dépenses par catégorie'],
] as const;

/**
 * Vue annuelle (spec 0060), read-only. The screen keeps what the tabs share (mode, filters, open blocks): it survives a change of tab or year,
 * and starts again when the screen is left.
 */
export function YearViewScreen({ year, onOpenOperations }: { year: number; onOpenOperations: (month: string, focus: OperationsFocus) => void }) {
  const { data, ledger } = useStore();
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('table');
  const [mode, setMode] = useState<YearMode>('real');
  const [filters, setFilters] = useState(initialFilters);
  const [showEvolution, setShowEvolution] = useState(false);
  const [openBlocks, setOpenBlocks] = useState<Set<YearBlockId>>(() => new Set(YEAR_BLOCKS.map(b => b.id)));
  const today = currentMonthKey();
  const view = yearView(data, ledger, year, mode, today);
  const allOpen = openBlocks.size === YEAR_BLOCKS.length;

  return (
    // `yv` also hides every scroll bar while this screen is shown (app.css, RG59).
    <div className="yv">
      <div className="ya-bar">
        <div className="ya-bar-tools">
          <div className="tabs" role="tablist" aria-label="Vue annuelle">
            {TABS.map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} className={`tab${tab === id ? ' is-active' : ''}`} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </div>
          {tab !== 'categories' && (
            <div className="ya-seg" role="group" aria-label="Valeurs affichées">
              {(['budget', 'real'] as const).map(m => (
                <button key={m} type="button" className={`ya-seg-btn${mode === m ? ' is-on' : ''}`} aria-pressed={mode === m} onClick={() => setMode(m)}>
                  {m === 'budget' ? 'Budgété' : 'Réel'}
                </button>
              ))}
            </div>
          )}
        </div>
        {tab === 'table' && (
          <div className="ya-bar-tools">
            <Switch
              label="Évolution mensuelle"
              on={showEvolution && !filters.compare}
              disabled={filters.compare}
              onToggle={() => setShowEvolution(e => !e)}
              title="Afficher l’évolution en % par rapport au mois précédent"
            />
            <button type="button" className="btn-quiet" onClick={() => setOpenBlocks(allOpen ? new Set() : new Set(YEAR_BLOCKS.map(b => b.id)))}>
              {allOpen ? 'Tout replier' : 'Tout déplier'}
            </button>
          </div>
        )}
      </div>
      {tab === 'table' && (
        <>
          <YearFilters heads={view.months} mode={mode} filters={filters} onChange={setFilters} />
          <YearTable
            view={view}
            filters={filters}
            showEvolution={showEvolution}
            openBlocks={openBlocks}
            onToggleBlock={id => setOpenBlocks(open => toggled(open, id))}
            today={today}
            onOpenOperations={onOpenOperations}
          />
        </>
      )}
      {tab === 'indicators' && <YearIndicatorsPanel view={view} />}
      {tab === 'categories' && <YearCategories year={year} />}
    </div>
  );
}

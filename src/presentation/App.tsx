import { useState } from 'react';
import type { AnalysisServices, StatementSource } from '../application/ports';
import { Icon, type IconName } from './components/Icon';
import { currentMonthKey, monthLabel, parseMonth } from '../domain/format';
import { isoDate } from '../domain/checkoff';
import { isMonthClosed, isMonthLocked, isYearClosed } from '../domain/ledger';
import { monthOfDate } from '../domain/periods';
import { useAuth } from './state/auth';
import { newId, useStore } from './state/store';
import { useUi } from './state/ui';
import { AccountsActions, AccountsScreen } from './screens/Accounts';
import { BilanScreen } from './screens/Bilan';
import { BudgetScreen, BudgetActions } from './screens/Budget';
import { CategoriesScreen } from './screens/Categories';
import { ClosingScreen } from './screens/Closing';
import { DashboardScreen, type DashboardTarget } from './screens/Dashboard';
import { EnvelopesBalanceTotal, EnvelopesScreen } from './screens/Envelopes';
import { ExpensesScreen, type OperationsFocus } from './screens/Expenses';
import { GoalsScreen } from './screens/Goals';
import { PlanningScreen } from './screens/Planning';
import { ReleveScreen } from './screens/Releve';
import { YearViewScreen } from './screens/YearView';
import { SimulationScreen } from './screens/Simulation';
import { SetupActions, SetupScreen } from './screens/Setup';
import { TemplateScreen } from './screens/Template';
import { useSetupDraft } from './state/setupDraft';
import { newSimulation, type SimulationDraft } from '../domain/simulation';

export type Screen = 'dashboard' | 'budget' | 'dep' | 'env' | 'comptes' | 'releve' | 'prevAnn' | 'yearView' | 'template' | 'setup' | 'close' | 'goals' | 'simulation' | 'categories' | 'bilan';

type NavItem = { id: Screen | 'invest'; label: string; icon: IconName; hue: number; soon?: boolean };

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Suivi',
    items: [
      { id: 'dashboard', label: 'Accueil', icon: 'house', hue: 260 },
      { id: 'budget', label: 'Budget', icon: 'budget', hue: 150 },
      { id: 'dep', label: 'Opérations', icon: 'list', hue: 35 },
      { id: 'comptes', label: 'Soldes', icon: 'bank', hue: 220 },
      { id: 'env', label: 'Enveloppes', icon: 'mail', hue: 80 },
      { id: 'releve', label: 'Relevé', icon: 'note', hue: 330 },
    ],
  },
  {
    title: 'Analyse',
    items: [
      { id: 'yearView', label: 'Annuel', icon: 'barChart', hue: 190 },
      { id: 'categories', label: 'Analyse', icon: 'lineChart', hue: 300 },
      { id: 'bilan', label: 'Bilan', icon: 'note', hue: 60 },
      { id: 'prevAnn', label: 'Prévisionnel', icon: 'calendar', hue: 20 },
      { id: 'simulation', label: 'Simulation', icon: 'flask', hue: 170 },
    ],
  },
  {
    title: 'Patrimoine',
    items: [
      { id: 'goals', label: 'Objectifs', icon: 'target', hue: 10 },
      { id: 'invest', label: 'Placements', icon: 'trend', hue: 120, soon: true },
    ],
  },
  {
    title: 'Période',
    items: [
      { id: 'setup', label: 'Démarrage', icon: 'flag', hue: 140 },
      { id: 'close', label: 'Clôture', icon: 'calendarCheck', hue: 250 },
    ],
  },
];

const TITLES: Record<Screen, string> = {
  dashboard: 'Tableau de bord',
  budget: 'Budget mensuel',
  dep: 'Opérations',
  env: 'Enveloppes',
  comptes: 'Comptes',
  releve: 'Relevé de fin de mois',
  prevAnn: 'Prévisionnel annuel',
  yearView: 'Vue annuelle',
  template: 'Modèle de budget',
  setup: 'Initialisation',
  close: 'Clôture de l’année',
  goals: 'Objectifs',
  simulation: 'Simulation',
  categories: 'Catégories',
  bilan: 'Bilan annuel',
};

const MONTH_KEY = 'budget-perso:month';
const readSavedMonth = () => {
  try {
    return localStorage.getItem(MONTH_KEY);
  } catch {
    return null;
  }
};
const saveMonth = (m: string) => {
  try {
    localStorage.setItem(MONTH_KEY, m);
  } catch {
    // Remembering the month is a convenience only.
  }
};

export function App({ statementSource, analysis }: { statementSource: StatementSource; analysis: AnalysisServices }) {
  const { data, ledger, saveStatus, retrySave, clearedActuals, dismissClearedActuals, unconvertedStatements, dismissUnconvertedStatements } = useStore();
  const { user, signOut } = useAuth();
  const { setEditing, menu, closeMenu } = useUi();
  // Until the first month exists, the only usable screen is the assistant.
  const [screenState, setScreen] = useState<Screen>(() => (data.firstMonth === null ? 'setup' : 'dashboard'));
  const screen: Screen = data.firstMonth === null ? 'setup' : screenState;
  const [draft, setDraft] = useSetupDraft();
  const [monthState, setMonthState] = useState(readSavedMonth() ?? '');
  const months = ledger.months;
  const month = (() => {
    if (months.includes(monthState)) return monthState;
    const ready = months.filter(m => data.months[m]?.initialized);
    return ready[ready.length - 1] ?? months[0] ?? currentMonthKey();
  })();
  const setMonth = (m: string) => {
    setMonthState(m);
    saveMonth(m);
  };
  const [year, setYear] = useState(() => parseMonth(currentMonthKey()).year);
  const [monthMenu, setMonthMenu] = useState(false);
  // Suggestion of the Bilan opened on the Objectifs screen (spec 0058, RG16): kept here, in memory only, until dismissed or another tab is opened.
  const [goalNote, setGoalNote] = useState<{ year: number; text: string } | null>(null);

  const idx = months.indexOf(month);
  // The month whose period contains today (spec 0039), which may differ from the calendar month.
  const currentMonth = monthOfDate(data, isoDate()) ?? currentMonthKey();
  // Simulation being edited (spec 0034, RG19): kept here so that changing tab does not lose it; never saved until « Enregistrer ».
  const [simDraft, setSimDraft] = useState<SimulationDraft | null>(null);
  // Filter handed to the Opérations tab when a real amount is clicked elsewhere; the tab reads it when it opens.
  const [focus, setFocus] = useState<OperationsFocus | null>(null);
  // Where a click on a real amount came from, so the Opérations tab can offer a way back (floating button).
  const [backTo, setBackTo] = useState<{ screen: Screen; month: string } | null>(null);
  const go = (s: Screen) => {
    if (s !== 'dep') {
      setFocus(null);
      setBackTo(null);
    }
    // First visit: a new simulation started from the budget model (RG20).
    if (s === 'simulation' && simDraft === null) setSimDraft(newSimulation('model', data, () => newId('sr')));
    setGoalNote(null);
    setScreen(s);
    setEditing(null);
    setMonthMenu(false);
  };
  const openGoalsWithNote = (noteYear: number, text: string) => {
    go('goals');
    setGoalNote({ year: noteYear, text });
  };
  const openOperations = (from: Screen, f: OperationsFocus, targetMonth?: string) => {
    const origin = { screen: from, month };
    go('dep');
    if (targetMonth) setMonth(targetMonth);
    setFocus(f);
    setBackTo(origin);
  };
  const goBack = () => {
    if (!backTo) return;
    const { screen: s, month: m } = backTo;
    setMonth(m);
    go(s);
  };
  // The « Démarrage » assistant is only for starting out: it goes away once the first month is closed.
  const started = data.firstMonth !== null && isMonthLocked(data, data.firstMonth);
  const firstYear = data.firstMonth === null ? year : parseMonth(data.firstMonth).year;
  const lastYear = months.length ? parseMonth(months[months.length - 1]).year : year;

  return (
    <div className="app">
      <nav className="sidebar">
        <div className="brand" aria-label="Budget Perso">B<span>M</span></div>
        {NAV_GROUPS.map(g => {
          const items = g.items.filter(n => !(n.id === 'setup' && started));
          return (
            <div key={g.title} className="nav-group">
              <div className="nav-group-title">{g.title}</div>
              {items.map(n => (
                <div
                  key={n.id}
                  className={`nav-item${screen === n.id ? ' is-active' : ''}${n.soon ? ' is-soon' : ''}`}
                  style={{ '--nav-hue': n.hue } as React.CSSProperties}
                  title={n.soon ? `${n.label} · bientôt disponible` : n.label}
                  onClick={n.soon ? undefined : () => go(n.id as Screen)}
                >
                  <Icon name={n.icon} size={20} stroke={2} />
                  <span>{n.label}</span>
                </div>
              ))}
            </div>
          );
        })}
        <div className="sidebar-foot">
          <div className={`save-status is-${saveStatus}`} role="status">
            {saveStatus === 'saving' ? 'Enregistrement…' : saveStatus === 'error' ? 'Non enregistré' : 'Enregistré'}
          </div>
          <button type="button" className="nav-item" title={`Se déconnecter (${user.email})`} onClick={() => void signOut()}>
            <Icon name="logout" size={20} stroke={2} />
            <span>Quitter</span>
          </button>
        </div>
      </nav>

      <main className="main">
        {saveStatus === 'error' && (
          <div className="banner is-error" role="alert">
            <div className="banner-title">Les dernières modifications ne sont pas enregistrées</div>
            <div style={{ flex: 1 }} />
            <button type="button" className="btn-dark" onClick={retrySave}>
              Réessayer
            </button>
          </div>
        )}
        {unconvertedStatements > 0 && (
          <div className="banner" role="status">
            <div style={{ flex: 1 }}>
              <div className="banner-title">
                {unconvertedStatements} {unconvertedStatements > 1 ? 'soldes de lignes d’épargne n’ont pas pu être repris' : 'solde de ligne d’épargne n’a pas pu être repris'}
              </div>
              <div className="banner-text">Saisis le relevé du compte dans la page Relevé.</div>
            </div>
            <button type="button" className="btn-quiet" onClick={dismissUnconvertedStatements}>
              Compris
            </button>
          </div>
        )}
        {clearedActuals > 0 && (
          <div className="banner" role="status">
            <div style={{ flex: 1 }}>
              <div className="banner-title">
                {clearedActuals} {clearedActuals > 1 ? 'réels saisis à la main ne comptent plus' : 'réel saisi à la main ne compte plus'}
              </div>
              <div className="banner-text">Le réel d’une ligne est maintenant la somme de ses écritures : saisissez les écritures correspondantes.</div>
            </div>
            <button type="button" className="btn-quiet" onClick={dismissClearedActuals}>
              Compris
            </button>
          </div>
        )}
        <header className="header">
          <div className="title">{TITLES[screen]}</div>
          {screen === 'prevAnn' || screen === 'yearView' || screen === 'close' ? (
            <div className="picker">
              <button className="picker-arrow" disabled={year <= firstYear} onClick={() => setYear(y => y - 1)} aria-label="Année précédente">
                <Icon name="chevronLeft" />
              </button>
              <div className="picker-label is-year">Année {year}</div>
              <button className="picker-arrow" disabled={year >= lastYear} onClick={() => setYear(y => y + 1)} aria-label="Année suivante">
                <Icon name="chevronRight" />
              </button>
            </div>
          ) : screen === 'setup' || screen === 'template' || screen === 'goals' || screen === 'simulation' || screen === 'bilan' ? null : (
            <div className="picker">
              <button className="picker-arrow" disabled={idx <= 0} onClick={() => setMonth(months[idx - 1])} aria-label="Mois précédent">
                <Icon name="chevronLeft" />
              </button>
              <div className="picker-label" onClick={() => setMonthMenu(o => !o)}>
                {monthLabel(month)}
                <Icon name="chevronDown" size={14} />
              </div>
              <button className="picker-arrow" disabled={idx >= months.length - 1} onClick={() => setMonth(months[idx + 1])} aria-label="Mois suivant">
                <Icon name="chevronRight" />
              </button>
              {monthMenu && (
                <>
                  <div className="backdrop" onClick={() => setMonthMenu(false)} />
                  <div className="popmenu month-menu">
                    {months.map(m => (
                      <div
                        key={m}
                        className={`popmenu-item${m === month ? ' is-active' : ''}`}
                        onClick={() => {
                          setMonth(m);
                          setMonthMenu(false);
                        }}
                      >
                        <span>{monthLabel(m)}</span>
                        <span className="popmenu-tag">{data.months[m]?.initialized ? '' : 'à créer'}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          {!['prevAnn', 'yearView', 'close', 'setup', 'template', 'goals', 'simulation', 'bilan'].includes(screen) && month !== currentMonth && months.includes(currentMonth) && (
            <button
              type="button"
              className="btn-outline picker-today"
              onClick={() => {
                setMonth(currentMonth);
                setMonthMenu(false);
              }}
            >
              Mois en cours
            </button>
          )}
          {screen === 'budget' && isMonthClosed(data, month) && !isYearClosed(data, parseMonth(month).year) && (
            <span className="month-closed">
              <Icon name="lock" size={14} />
              Mois clôturé
            </span>
          )}
          <div style={{ flex: 1 }} />
          {screen === 'budget' && <BudgetActions month={month} onOpenTemplate={() => go('template')} />}
          {screen === 'comptes' && <AccountsActions month={month} />}
          {screen === 'env' && <EnvelopesBalanceTotal month={month} />}
          {screen === 'setup' && <SetupActions setDraft={setDraft} />}
        </header>

        {screen === 'dashboard' && (
          <DashboardScreen
            month={month}
            onOpen={(t: DashboardTarget) => go(t)}
            onOpenOperations={f => openOperations('dashboard', f)}
          />
        )}
        {screen === 'budget' && <BudgetScreen month={month} onOpenGoals={() => go('goals')} onOpenOperations={f => openOperations('budget', f)} />}
        {screen === 'dep' && <ExpensesScreen month={month} statementSource={statementSource} focus={focus} />}
        {screen === 'dep' && backTo && (
          <button type="button" className="fab-back" onClick={goBack}>
            <Icon name="chevronLeft" size={18} stroke={2} />
            Retour · {TITLES[backTo.screen]}
          </button>
        )}
        {screen === 'releve' && (
          <ReleveScreen
            key={month}
            month={month}
            onOpenBudget={() => go('budget')}
            onOpenMonth={m => {
              setMonth(m);
              go('releve');
            }}
          />
        )}
        {screen === 'categories' && <CategoriesScreen month={month} onOpenOperations={f => openOperations('categories', f)} />}
        {screen === 'env' && <EnvelopesScreen month={month} />}
        {screen === 'comptes' && <AccountsScreen month={month} onOpenOperations={(f, m) => openOperations('comptes', f, m)} />}
        {screen === 'prevAnn' && <PlanningScreen year={year} />}
        {screen === 'yearView' && <YearViewScreen year={year} onOpenOperations={(m, f) => openOperations('yearView', f, m)} />}
        {screen === 'template' && <TemplateScreen month={month} />}
        {screen === 'setup' && (
          <SetupScreen
            draft={draft}
            setDraft={setDraft}
            onOpenBudget={() => {
              setMonth(draft.month);
              go('budget');
            }}
          />
        )}
        {screen === 'goals' && <GoalsScreen initialYear={goalNote?.year} note={goalNote?.text} onDismissNote={() => setGoalNote(null)} />}
        {screen === 'bilan' && <BilanScreen analysis={analysis} onUseSuggestion={openGoalsWithNote} />}
        {screen === 'simulation' && simDraft && <SimulationScreen draft={simDraft} setDraft={setSimDraft} />}
        {screen === 'close' && <ClosingScreen year={year} />}
      </main>

      {menu && (
        <>
          <div
            className="backdrop"
            onClick={closeMenu}
            onContextMenu={e => {
              e.preventDefault();
              closeMenu();
            }}
          />
          <div className="ctx-menu" style={{ left: menu.x, top: menu.y }}>
            <div className="ctx-title">{menu.title}</div>
            {menu.items.map(it => (
              <div
                key={it.label}
                className={`ctx-item${it.danger ? ' is-danger' : ''}`}
                onClick={() => {
                  it.onSelect();
                  closeMenu();
                }}
              >
                {it.danger && <Icon name="trash" size={15} />}
                {it.label}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

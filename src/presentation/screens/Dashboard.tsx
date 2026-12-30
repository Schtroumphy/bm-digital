import { useState, type ReactNode } from 'react';
import { addEnvelopeEntry, addLineEntry } from '../../application/quickEntry';
import { dashboardView, hasMovement, type DashboardView, type DonutId, type DashboardWealth, type DashboardWealthEvolution, type WealthAccountRow, type SavingsAccountRow } from '../../domain/dashboard';
import { isoDate } from '../../domain/checkoff';
import { MONTH_NAMES, money, monthLabel, parseMonth, percent } from '../../domain/format';
import type { EmergencyState } from '../../domain/goals';
import { isMonthLocked } from '../../domain/ledger';
import type { MonthKey } from '../../domain/types';
import { DetailsBubble } from '../components/DetailsBubble';
import { Donut, DONUT_COLORS } from '../components/Donut';
import { goalHue } from '../components/goalStyle';
import { Icon } from '../components/Icon';
import { MonthNotes } from '../components/MonthNotes';
import type { OperationsFocus } from './Expenses';
import { QuickEntryPopup } from '../components/QuickEntryPopup';
import { BAD, GOOD, HUE, MUTED, tone, toneVars } from '../components/tone';
import { newId, useStore } from '../state/store';
import { emergencyDraft } from '../../application/goals';
import { NewGoalDrawer } from '../components/NewGoalDrawer';

/** Where a link of the dashboard leads: a screen, or the « Soldes épargnes » tab of Opérations (spec 0027, RG10, RG16). */
export type DashboardTarget = 'budget' | 'env' | 'prevAnn' | 'goals' | 'releve';

const DASH = '—';
const SALMON = 35;
const signed = (n: number) => (n > 0 ? '+' : '') + money(n);

function DetailLink({ to, onOpen }: { to: DashboardTarget; onOpen: (t: DashboardTarget) => void }) {
  return (
    <button type="button" className="btn-quiet dash-detail" onClick={() => onOpen(to)}>
      Détail
    </button>
  );
}

/** « + » of a row: opens the shared quick entry form next to it and records the entry through `record` (spec 0027, RG6, RG8). */
function PlusButton({ month, name, hue, record }: { month: MonthKey; name: string; hue: number; record: (input: { amount: number; date: string; label: string }) => void }) {
  const [open, setOpen] = useState(false);
  const t = tone(hue);
  return (
    <span className="dash-plus-wrap">
      <button type="button" className="dash-plus" style={{ background: t.soft, color: t.ink }} title="Ajouter une écriture" aria-label={`Ajouter une écriture sur ${name}`} onClick={() => setOpen(o => !o)}>
        <Icon name="plus" size={12} stroke={3} />
      </button>
      {open && (
        <QuickEntryPopup
          month={month}
          name={name}
          onClose={() => setOpen(false)}
          onSave={input => {
            record(input);
            setOpen(false);
          }}
        />
      )}
    </span>
  );
}

function Kpis({ v, month }: { v: DashboardView; month: MonthKey }) {
  const k = v.kpis;
  const cell = (f: (x: NonNullable<typeof k>) => string) => (k ? f(k) : DASH);
  const rateOk = !!k && k.savingsRateTarget !== null && k.savingsRate >= k.savingsRateTarget;
  return (
    <div className="dash-kpis">
      <div className="dash-kpi is-hero">
        <div className="kpi-label">Reste à placer en {MONTH_NAMES[parseMonth(month).month]}</div>
        <div className="dash-hero" style={{ color: k && k.remaining < 0 ? BAD : undefined }}>{cell(x => money(x.remaining))}</div>
      </div>
      <div className="dash-kpi">
        <div className="kpi-label">Revenus</div>
        <div className="dash-val">{cell(x => money(x.income))}</div>
        <div className="dash-sub">{k ? `Réel ${money(k.incomeActual)}` : ''}</div>
      </div>
      <div className="dash-kpi">
        <div className="kpi-label">Dépenses</div>
        <div className="dash-val">{cell(x => money(x.expenses))}</div>
        {k && <div className="dash-sub" style={{ color: k.variableRemaining < 0 ? BAD : GOOD }}>Réel {money(k.expensesReal)} · Restant variables {money(k.variableRemaining)}</div>}
      </div>
      <div className="dash-kpi">
        <div className="kpi-label">Taux d’épargne</div>
        <div className="dash-val">{cell(x => percent(x.savingsRate))}</div>
        {k && k.savingsRateTarget !== null && <div className="dash-sub" style={{ color: rateOk ? GOOD : BAD }}>Objectif {k.savingsRateTarget} %</div>}
      </div>
      <div className="dash-kpi">
        <div className="kpi-label">Épargne brute</div>
        <div className="dash-val">{cell(x => money(x.grossSavings))}</div>
        <div className="dash-sub">{k ? 'Budgétisée' : ''}</div>
      </div>
      <div className="dash-kpi">
        <div className="kpi-label">Épargne réelle</div>
        <div className="dash-val">{cell(x => money(x.realSavings))}</div>
        {k && <div className="dash-sub" style={{ color: k.savingsVsGross < 0 ? BAD : GOOD }}>{signed(k.savingsVsGross)} vs brute</div>}
      </div>
    </div>
  );
}

/** Mention under the KPI band (spec 0028 RG25, spec 0031 RG5): operations assigned to a savings account or marked « hors budget » do not count in the figures above. */
function AssignedNote({ v }: { v: DashboardView }) {
  const a = v.assigned;
  if (!a) return null;
  const line = (name: string, x: { count: number; expenses: number; entries: number }) => `${name} : ${x.count} ${x.count > 1 ? 'opérations' : 'opération'} (dépenses ${money(x.expenses)}, entrées ${money(x.entries)})`;
  const tip = [...(a.offBudget ? [line('Hors budget', a.offBudget)] : []), ...a.byAccount.map(x => line(x.accountName, x))].join('\n');
  return (
    <div className="dash-assigned has-tip" data-tip={tip}>
      {a.count} {a.count > 1 ? 'opérations' : 'opération'} ({money(a.expenses)} de dépenses, {money(a.entries)} d’entrées) {a.count > 1 ? 'sont hors budget ou affectées' : 'est hors budget ou affectée'} à un compte d’épargne et {a.count > 1 ? 'ne comptent' : 'ne compte'} pas dans ces chiffres
    </div>
  );
}

function DonutCard({ v }: { v: DashboardView }) {
  const d = v.donut;
  const [active, setActive] = useState<DonutId | null>(null);
  const left = d?.slices.slice(0, 4);
  const right = d?.slices.slice(4);
  const col = (slices: NonNullable<typeof left>) =>
    slices.map(s => (
      <div key={s.id} className={`legend-row${active === s.id ? ' is-active' : ''}`} style={{ opacity: active && active !== s.id ? 0.5 : 1 }} onMouseEnter={() => setActive(s.id)} onMouseLeave={() => setActive(null)}>
        <i style={{ background: DONUT_COLORS[s.id] }} />
        <span className="legend-name">{s.label}</span>
        <b style={{ color: s.amount < 0 ? BAD : undefined }}>{money(s.amount)}</b>
        <span className="legend-pct">{s.pct === null ? DASH : percent(s.pct)}</span>
      </div>
    ));
  return (
    <div className="dash-donut">
      {d ? <Donut donut={d} active={active} onActive={setActive} /> : <div className="donut is-empty">{DASH}</div>}
      <div className="legend">
        <div className="legend-title">Où va chaque euro de revenu</div>
        {d ? (
          <div className="legend-cols">
            <div>{col(left!)}</div>
            <div>{col(right!)}</div>
          </div>
        ) : (
          <div className="dash-empty">{DASH}</div>
        )}
      </div>
      <AssignedNote v={v} />
    </div>
  );
}

function VariablesCard({ v, month, canAdd, onOpen }: { v: DashboardView; month: MonthKey; canAdd: boolean; onOpen: (t: DashboardTarget) => void }) {
  const { update } = useStore();
  const x = v.variables;
  const t = tone(SALMON);
  return (
    <div className="panel block" style={toneVars(SALMON)}>
      <div className="block-head">
        <div className="block-title">Dépenses variables</div>
        <div style={{ flex: 1 }} />
        <DetailLink to="budget" onOpen={onOpen} />
      </div>
      {x ? (
        <div className="dash-body">
          <div className="dash-big">
            <b style={{ color: x.remaining < 0 ? BAD : GOOD }}>{money(x.remaining)}</b>
            <span>restant sur {money(x.budget)}</span>
          </div>
          {x.offBudget !== null && <div className="dash-caption">dont hors budget (non compté) : {money(x.offBudget)}</div>}
          {x.rows.length === 0 && <div className="dash-empty">Aucune dépense variable</div>}
          {x.rows.map(r => (
            <div key={r.key} className="dash-row has-tip" data-tip={`Budget ${money(r.budget)} · dépensé ${money(r.actual ?? 0)} (${percent(r.consumed)}) · restant ${money(r.remaining)}`}>
              <span className="dash-row-name">{r.name}</span>
              <div className="progress dash-bar" style={{ background: t.soft }}>
                <div style={{ width: `${r.consumed}%`, background: r.remaining <= 0 ? 'oklch(0.62 0.18 25)' : 'oklch(0.72 0.12 35)' }} />
              </div>
              <b className="dash-row-val" style={{ color: r.remaining > 0 ? GOOD : BAD }}>{money(r.remaining)}</b>
              {canAdd ? (
                <PlusButton month={month} name={r.name} hue={SALMON} record={input => update(d => void addLineEntry(d, month, r.key, { id: newId('t'), ...input }))} />
              ) : (
                <span className="dash-plus-wrap" />
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="dash-body"><div className="dash-empty">{DASH}</div></div>
      )}
    </div>
  );
}

function EnvelopesCard({ v, month, canAdd, onOpen }: { v: DashboardView; month: MonthKey; canAdd: boolean; onOpen: (t: DashboardTarget) => void }) {
  const { update } = useStore();
  const x = v.envelopes;
  const totalCash = x ? x.rows.reduce((a, r) => a + r.cash, 0) : 0;
  return (
    <div className="panel block" style={toneVars(HUE.epa)}>
      <div className="block-head">
        <div className="block-title">Enveloppes</div>
        <div style={{ flex: 1 }} />
        <DetailLink to="env" onOpen={onOpen} />
      </div>
      {x ? (
        <div className="dash-body">
          <div className="dash-big">
            <b style={{ color: 'var(--violet-ink)' }}>{money(x.total)}</b>
          </div>
          <div className="dash-caption">solde cumulé, dont {money(totalCash)} en espèces · {money(x.allocated)} alloués ce mois</div>
          {x.rows.length === 0 && <div className="dash-empty">Aucune enveloppe</div>}
          {x.rows.map(r => {
            const t = tone(r.hue);
            return (
              <div key={r.id} className="dash-row dash-row-env has-tip" data-tip={`Virtuel ${money(r.virtual)} · espèces ${money(r.cash)} · dépensé ${money(r.spent)} (${percent(r.consumed)}) · reste ${money(r.remaining)}`}>
                <span className="dash-row-name">
                  <i className="dot" style={{ background: t.base }} />
                  {r.name}
                </span>
                <div className="progress dash-bar" style={{ background: t.soft }}>
                  <div style={{ width: `${r.consumed}%`, background: r.remaining < 0 ? 'oklch(0.62 0.18 25)' : t.base }} />
                </div>
                <b className="dash-row-val" style={{ color: r.balance < 0 ? BAD : undefined }}>{money(r.balance)} <span style={{ fontWeight: 400, opacity: 0.7 }}>({money(r.cash)})</span></b>
                {canAdd ? (
                  <PlusButton month={month} name={r.name} hue={r.hue} record={input => update(d => void addEnvelopeEntry(d, month, r.id, { id: newId('t'), ...input }))} />
                ) : (
                  <span className="dash-plus-wrap" />
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="dash-body"><div className="dash-empty">{DASH}</div></div>
      )}
    </div>
  );
}

/** Month labels of the bars (spec 0027, RG9): three letters or more, no dot, all different. */
const MONTH_TICKS = ['jan', 'fév', 'mar', 'avr', 'mai', 'juin', 'juil', 'aoû', 'sep', 'oct', 'nov', 'déc'];
const EVOLUTION_INTRO = 'Solde de fin de mois de vos comptes d’épargne et de placement : le relevé saisi (réel) quand il existe, sinon le solde calculé à partir des opérations du mois (calculé).';

/** Per-account lines « name : from → to (change) » between two month ends, with a total. */
function evolutionText(from: WealthAccountRow[] | null, to: WealthAccountRow[], fromLabel: string, toLabel: string): string {
  const start = new Map((from ?? []).map(r => [r.name, r]));
  const lines = to.map(r => {
    const b = start.get(r.name);
    const tag = (x: WealthAccountRow) => (x.real ? 'réel' : 'calculé');
    return `${r.name} : ${b ? `${money(b.balance)} (${tag(b)})` : DASH} → ${money(r.balance)} (${tag(r)}) · ${signed(r.balance - (b?.balance ?? 0))}`;
  });
  const total = (rows: WealthAccountRow[]) => rows.reduce((t, r) => t + r.balance, 0);
  return `${EVOLUTION_INTRO}\n\nDe ${fromLabel} à ${toLabel} :\n${lines.join('\n')}\n\nTotal : ${money(total(from ?? []))} → ${money(total(to))} · ${signed(total(to) - total(from ?? []))}`;
}

function WealthEvolutionCard({ e, onOpen }: { e: DashboardWealthEvolution | null; onOpen: (t: DashboardTarget) => void }) {
  const biggest = Math.max(0, ...(e?.series.map(p => p.total) ?? []));
  const [info, setInfo] = useState<{ title: string; text: string; rect: DOMRect } | null>(null);
  const monthName = (m: MonthKey) => MONTH_NAMES[parseMonth(m).month];
  const versus = e?.previous ? ` vs ${MONTH_NAMES[parseMonth(e.previous).month]}` : '';
  const row = (label: string, hue: string, balance: number, delta: number | undefined) => (
    <div className="wealth-row">
      <i style={{ background: hue }} />
      <span>{label}</span>
      <b>{money(balance)}</b>
      <b className="dash-delta" style={{ color: delta === undefined ? undefined : changeColor(delta) }}>{delta === undefined ? DASH : signed(delta)}</b>
    </div>
  );
  return (
    <div className="panel dash-card dash-evolution">
      <div className="dash-card-head">
        <div className="dash-card-title">Évolution du patrimoine</div>
        <div style={{ flex: 1 }} />
        <DetailLink to="goals" onOpen={onOpen} />
      </div>
      {e ? (
        <>
          <div className="dash-evolution-main">
            <b
              className="dash-evolution-delta"
              style={{ color: e.change ? changeColor(e.change.total) : undefined, cursor: e.rows.previous ? 'pointer' : undefined }}
              title={e.rows.previous ? 'Cliquer pour voir le détail' : undefined}
              onClick={ev => e.rows.previous && e.previous && setInfo({ title: `Évolution vs ${monthName(e.previous)}`, text: evolutionText(e.rows.previous, e.rows.now, `fin ${monthName(e.previous)}`, `fin ${monthName(e.month)}`), rect: ev.currentTarget.getBoundingClientRect() })}
            >{e.change ? signed(e.change.total) : DASH}</b>
            <span className="dash-caption">
              {e.pct !== null ? `${e.pct > 0 ? '+' : ''}${percent(e.pct)}` : DASH}
              {versus}
            </span>
          </div>
          {e.sinceStart && (
            <div className="dash-caption dash-evolution-since">
              <span
                style={{ color: changeColor(e.sinceStart.change), cursor: 'pointer' }}
                title="Cliquer pour voir le détail"
                onClick={ev => e.rows.base && e.rows.baseMonth && setInfo({ title: e.sinceStart!.from === 'budget' ? 'Évolution depuis le début du budget' : 'Évolution depuis janvier', text: evolutionText(e.rows.base, e.rows.now, `fin ${monthName(e.rows.baseMonth)}`, `fin ${monthName(e.month)}`), rect: ev.currentTarget.getBoundingClientRect() })}
              >
                {signed(e.sinceStart.change)}
              </span>
              {e.sinceStart.pct !== null ? ` (${e.sinceStart.pct > 0 ? '+' : ''}${percent(e.sinceStart.pct)})` : ''} {e.sinceStart.from === 'budget' ? 'depuis le début du budget' : 'depuis janvier'}
            </div>
          )}
          <div className="dash-wealth">
            {row('Épargnes', 'oklch(0.7 0.12 300)', e.savings, e.change?.savings)}
            {row('Investissements', 'oklch(0.7 0.13 250)', e.invest, e.change?.invest)}
          </div>
          <div className="dash-spark" aria-label="Patrimoine des 6 derniers mois">
            {e.series.map(p => (
              <div key={p.month} className={`bar has-tip${p.month === e.month ? ' is-selected' : ''}`} data-tip={`${MONTH_NAMES[parseMonth(p.month).month]} · ${money(p.total)}`}>
                <div className="bar-col">
                  <div className="bar-fill" style={{ height: `${biggest > 0 ? Math.max(4, (p.total / biggest) * 100) : 4}%` }} />
                </div>
                <span className="bar-month">{MONTH_TICKS[parseMonth(p.month).month]}</span>
              </div>
            ))}
          </div>
          {info && <DetailsBubble title={info.title} text={info.text} rect={info.rect} onClose={() => setInfo(null)} />}
        </>
      ) : (
        <div className="dash-empty">{DASH}</div>
      )}
    </div>
  );
}

function TaskRow({ kind, onClick, title, sub, tip }: { kind: 'alert' | 'transfer' | 'balance'; onClick: () => void; title: string; sub: string; tip?: string }) {
  return (
    <button type="button" className={`dash-task is-${kind}${tip ? ' has-tip' : ''}`} data-tip={tip} onClick={onClick}>
      <i className="dash-task-dot" />
      <span className="dash-task-text">
        <b>{title}</b>
        <span>{sub}</span>
      </span>
      <Icon name="chevronRight" size={15} />
    </button>
  );
}

function TodoCard({ v, onOpen }: { v: DashboardView; onOpen: (t: DashboardTarget) => void }) {
  const t = v.todo;
  const n = (c: number, one: string, many: string) => `${c} ${c > 1 ? many : one}`;
  const nothing = !!t && t.alerts.length === 0 && t.transfers.length === 0 && t.balancesToEnter.length === 0;
  return (
    <div className="panel dash-card">
      <div className="dash-card-head">
        <div className="dash-card-title">À faire ce mois-ci</div>
      </div>
      <div className="dash-tasks">
        {!t && <div className="dash-empty">{DASH}</div>}
        {t?.alerts.map(a => (
          a.kind === 'envelope' ? (
            <TaskRow key={a.id} kind="alert" onClick={() => onOpen('env')} title={`${a.label} ${money(a.planned)} prévu, il manque ~${money(a.missing)}`} sub={`Enveloppe ${a.sourceName} · prévu au budget annuel`} />
          ) : (
            // A savings line is read on the Budget screen (spec 0062, RG6).
            <TaskRow key={a.id} kind="alert" onClick={() => onOpen('budget')} title={`${a.sourceName} : il manquera ~${money(a.missing)}`} sub={`Épargne moyen terme · ${money(a.planned)} prévu au budget annuel`} />
          )
        ))}
        {t && t.transfers.length > 0 && (
          <TaskRow kind="transfer" onClick={() => onOpen('budget')} title={n(t.transfers.length, 'virement à effectuer', 'virements à effectuer')} sub={`${money(t.transfersTotal)} · ${t.transfersDone} / ${t.transfersAll} faits`} tip={t.transfers.map(x => `${x.name} · ${money(x.amount)}${x.day !== undefined ? ` · le ${x.day}` : ''}${x.late ? ' · en retard' : ''}`).join('\n')} />
        )}
        {t && t.balancesToEnter.length > 0 && (
          <TaskRow kind="balance" onClick={() => onOpen('releve')} title={n(t.balancesToEnter.length, 'relevé de compte à saisir', 'relevés de compte à saisir')} sub={t.balancesToEnter.slice(0, 4).join(', ') + (t.balancesToEnter.length > 4 ? '…' : '')} />
        )}
        {nothing && <div className="dash-empty">Rien à faire ce mois-ci</div>}
      </div>
    </div>
  );
}

/** « Fonds de secours » of the year of the chosen month (spec 0063): same states as the card of the Budget. */
function EmergencyInset({ state, onOpen }: { state: EmergencyState; onOpen: (t: DashboardTarget) => void }) {
  const { data } = useStore();
  const [creating, setCreating] = useState(false);
  const view = state.kind === 'goal' ? state.view : null;
  return (
    <div className="dash-emergency">
      <div className="wealth-row">
        <span>{view ? view.name : `Fonds de secours ${state.year}`}</span>
        <b>{view ? (view.defined ? percent(view.pct) : 'À définir') : '—'}</b>
      </div>
      {view?.defined && (
        <>
          <div className="progress is-obj" style={{ background: 'oklch(0.97 0.02 190)' }}>
            <div style={{ width: `${view.pct}%`, background: 'oklch(0.72 0.12 190)' }} />
          </div>
          <div className="dash-caption">
            {money(view.current)} sur {money(view.target)} · il reste {money(view.left)}
          </div>
        </>
      )}
      {view && !view.defined && (
        <button type="button" className="btn-quiet is-discreet emergency-action" onClick={() => onOpen('goals')}>
          Choisir les comptes
        </button>
      )}
      {state.kind === 'missing' && (
        <>
          <div className="dash-caption">Aucun objectif</div>
          <button type="button" className="btn-quiet is-discreet emergency-action" onClick={() => setCreating(true)}>
            <Icon name="plus" size={12} />
            Créer l’objectif
          </button>
        </>
      )}
      {creating && state.kind === 'missing' && <NewGoalDrawer year={state.year} emergencyDraft={emergencyDraft(data, state.year)} onClose={() => setCreating(false)} />}
    </div>
  );
}

function WealthCard({ w, emergency, onOpen }: { w: DashboardWealth | null; emergency: EmergencyState; onOpen: (t: DashboardTarget) => void }) {
  return (
    <div className="panel dash-card">
      <div className="dash-card-head">
        <div className="dash-card-title">Patrimoine</div>
        <div style={{ flex: 1 }} />
        <b className="dash-wealth-total">{w ? money(w.total) : DASH}</b>
      </div>
      <div className="dash-wealth">
        <div className="wealth-bar">
          {w && w.total > 0 && (
            <>
              <div style={{ width: `${w.savingsShare * 100}%`, background: 'oklch(0.7 0.12 300)' }} />
              <div style={{ width: `${(1 - w.savingsShare) * 100}%`, background: 'oklch(0.7 0.13 250)' }} />
            </>
          )}
        </div>
        <div className="wealth-row">
          <i style={{ background: 'oklch(0.7 0.12 300)' }} />
          <span>Épargnes</span>
          <b>{w ? money(w.savings) : DASH}</b>
        </div>
        <div className="wealth-row">
          <i style={{ background: 'oklch(0.7 0.13 250)' }} />
          <span>Investissements</span>
          <b>{w ? money(w.invest) : DASH}</b>
        </div>
        <EmergencyInset state={emergency} onOpen={onOpen} />
      </div>
    </div>
  );
}

const changeColor = (n: number) => (n > 0 ? GOOD : n < 0 ? BAD : MUTED);

/** Received / spent of a savings row, and what is assigned to it outside its balance. */
function SavingsFlows({ received, spent, assigned, accountId, name, onOpenOperations }: { received: number; spent: number; assigned?: { received: number; spent: number }; accountId?: string; name?: string; onOpenOperations?: (f: OperationsFocus) => void }) {
  // The real amounts of an account open the Opérations tab filtered on that account.
  const amount = (value: number) =>
    accountId && onOpenOperations ? (
      <button type="button" className="amount-link" title="Voir les opérations du compte" onClick={() => onOpenOperations({ accountId, label: name ?? '' })}>
        <b>{money(value)}</b>
      </button>
    ) : (
      <b>{money(value)}</b>
    );
  return (
    <>
      <div className="savings-flows">
        <span>Reçu {amount(received)}</span>
        <span>Dépensé {amount(spent)}</span>
      </div>
      {assigned && (
        <div className="savings-assigned">
          <span>Affecté hors solde</span>
          <span>reçu {money(assigned.received)} · dépensé {money(assigned.spent)}</span>
        </div>
      )}
    </>
  );
}

function SavingsRow({ r, onOpenOperations }: { r: SavingsAccountRow; onOpenOperations: (f: OperationsFocus) => void }) {
  return (
    <div className="savings-row">
      <div className="savings-line">
        <i className="dot is-10" style={{ background: tone(r.hue).base }} />
        <span className="savings-name">{r.name}</span>
        <b style={{ color: changeColor(r.change) }}>{signed(r.change)}</b>
      </div>
      <SavingsFlows received={r.received} spent={r.spent} assigned={r.assigned} accountId={r.id} name={r.name} onOpenOperations={onOpenOperations} />
    </div>
  );
}

/** « Épargne » (spec 0029): month movements of the savings and investment accounts, read only. */
function SavingsCard({ v, onOpenOperations }: { v: DashboardView; onOpenOperations: (f: OperationsFocus) => void }) {
  const s = v.savingsAccounts;
  const [onlyMoved, setOnlyMoved] = useState(true);
  if (v.initialized && !s) return null;
  // Hidden accounts have no movement and nothing assigned, so the total is the same with or without them.
  const shown = (s?.rows ?? []).filter(r => !onlyMoved || hasMovement(r));
  const invest = shown.filter(r => r.kind === 'invest');
  const savings = shown.filter(r => r.kind === 'epargne');
  return (
    <div className="panel dash-card">
      <div className="dash-card-head">
        <div className="dash-card-title">Épargne</div>
        <div style={{ flex: 1 }} />
        {s && (
          <label className="savings-filter" title="Masquer les comptes sans mouvement ce mois-ci">
            <input type="checkbox" checked={onlyMoved} onChange={e => setOnlyMoved(e.target.checked)} />
            Avec évolution
          </label>
        )}
      </div>
      {s ? (
        <div className="savings-list">
          {shown.length === 0 && <div className="dash-empty">Aucun compte n’a évolué ce mois-ci</div>}
          {savings.map(r => <SavingsRow key={r.id} r={r} onOpenOperations={onOpenOperations} />)}
          {invest.length > 0 && <div className="savings-sep">Investissements</div>}
          {invest.map(r => <SavingsRow key={r.id} r={r} onOpenOperations={onOpenOperations} />)}
          <div className="savings-row savings-total">
            <div className="savings-line">
              <span className="savings-name has-tip" data-tip="Les virements entre ces comptes sont comptés des deux côtés">Total</span>
              <b style={{ color: changeColor(s.total.change) }}>{signed(s.total.change)}</b>
            </div>
            <SavingsFlows received={s.total.received} spent={s.total.spent} assigned={s.total.assigned} />
          </div>
        </div>
      ) : (
        <div className="dash-empty">{DASH}</div>
      )}
    </div>
  );
}

/** « Objectifs annuels » (spec 0032, RG16): the first 3 goals of the year of the chosen month (spec 0063, RG7), same calculation as the Objectifs screen. */
function GoalsCard({ v, onOpen }: { v: DashboardView; onOpen: (t: DashboardTarget) => void }) {
  const { data } = useStore();
  return (
    <div className="panel dash-card dash-goals" role="link" tabIndex={0} onClick={() => onOpen('goals')} onKeyDown={e => e.key === 'Enter' && onOpen('goals')}>
      <div className="dash-card-head">
        <div className="dash-card-title">Objectifs annuels</div>
        <div style={{ flex: 1 }} />
        <span className="btn-quiet dash-detail">Voir les objectifs</span>
      </div>
      <div className="dash-goal-list">
        {v.goals.length === 0 && <div className="dash-empty">Aucun objectif {v.goalsYear}</div>}
        {v.goals.map(view => {
          const bad = view.status === 'Dépassé';
          return (
            <div key={view.id} className="dash-goal">
              <div className="wealth-row">
                <span>{view.name}</span>
                <b style={{ color: bad ? BAD : undefined }}>{view.defined ? percent(view.pct) : 'À définir'}</b>
              </div>
              {view.defined && (
                <div className="progress dash-goal-bar">
                  <div style={{ width: `${view.pct}%`, background: bad ? BAD : view.kind === 'rate' ? 'oklch(0.82 0.13 90)' : tone(goalHue(data, view.goal)).base }} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Accueil (spec 0027): what to know and to do for a month. Its only writes are the quick entries of the « + » and the notes. */
export function DashboardScreen({ month, onOpen, onOpenOperations }: { month: MonthKey; onOpen: (t: DashboardTarget) => void; onOpenOperations: (f: OperationsFocus) => void }) {
  const { data, ledger } = useStore();
  const v = dashboardView(data, ledger, month, isoDate());
  const canAdd = v.initialized && !isMonthLocked(data, month);
  const gate = (node: ReactNode) => (v.initialized ? node : <div className="is-preview">{node}</div>);
  return (
    <>
      {!v.initialized && (
        <div className="banner">
          <div className="banner-icon">
            <Icon name="calendar" size={18} />
          </div>
          <div style={{ flex: 1 }}>
            <div className="banner-title">{monthLabel(month)} n’est pas encore initialisé</div>
          </div>
          <button type="button" className="btn-dark" onClick={() => onOpen('budget')}>
            Voir le Budget
          </button>
        </div>
      )}
      <div className="dash-grid">
        <div className="dash-left">
          <div className="panel dash-top">
            {gate(<Kpis v={v} month={month} />)}
            {gate(<DonutCard v={v} />)}
          </div>
          <div className="dash-pair">
            <VariablesCard v={v} month={month} canAdd={canAdd} onOpen={onOpen} />
            <EnvelopesCard v={v} month={month} canAdd={canAdd} onOpen={onOpen} />
          </div>
          <div className="dash-bottom">
            <div className="dash-stack">
              <GoalsCard v={v} onOpen={onOpen} />
              <MonthNotes month={month} notes={v.notes} />
            </div>
            <WealthEvolutionCard e={v.wealthEvolution} onOpen={onOpen} />
          </div>
        </div>
        <div className="dash-right">
          <TodoCard v={v} onOpen={onOpen} />
          <WealthCard w={v.wealth} emergency={v.emergency} onOpen={onOpen} />
          <SavingsCard v={v} onOpenOperations={onOpenOperations} />
        </div>
      </div>
    </>
  );
}

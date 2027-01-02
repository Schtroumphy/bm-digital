import { activeEnvelopes, isEnvelopeActive, plannedEnvelopeId } from '../../domain/envelopeArchive';
import { EditableAmount, EditableText } from '../components/Editable';
import { Icon } from '../components/Icon';
import { HUE, tone } from '../components/tone';
import { setPlannedSource } from '../../application/planned';
import { envelopeAlerts } from '../../domain/budget';
import { savingsAlerts, savingsSources, type SavingsSource } from '../../domain/savingsPlan';
import { currentMonthKey, money, monthKey, monthName, MONTH_NAMES } from '../../domain/format';
import type { PlannedItem } from '../../domain/types';
import { newId, useStore } from '../state/store';
import { useUi } from '../state/ui';
import { envelopeLabel } from '../../domain/envelopeLabel';

export function PlanningScreen({ year }: { year: number }) {
  const { data, ledger, update } = useStore();
  const { openMenu, setEditing } = useUi();
  const items = data.planned.filter(p => p.year === year);
  const total = items.reduce((a, p) => a + p.amount, 0);
  const today = currentMonthKey();
  const patch = (id: string, fn: (p: PlannedItem) => void) => update(d => fn(d.planned.find(p => p.id === id)!));
  const savings = savingsSources(data);
  // Colour of the dedicated account of the line, else the colour of the savings block (RG15, RG17).
  const savingTone = (s?: SavingsSource) => tone(s?.hue ?? HUE.epa);
  // Group headings only when there is something to tell apart: without a medium-term savings line, the menu lists the envelopes as before.
  const sourceItems = (p: PlannedItem) => [
    ...activeEnvelopes(data, monthKey(p.year, p.month)).map(e => ({
      label: envelopeLabel(e),
      group: savings.length ? 'Enveloppes' : undefined,
      active: plannedEnvelopeId(data, p) === e.id,
      onSelect: () => update(d => setPlannedSource(d, p.id, { envelopeId: e.id })),
    })),
    ...savings.map(s => ({
      label: envelopeLabel(s),
      group: 'Épargne moyen terme',
      active: p.savingsKey === s.key,
      onSelect: () => update(d => setPlannedSource(d, p.id, { savingsKey: s.key })),
    })),
  ];

  return (
    <>
      <div className="plan-top">
        <div className="panel kpi-box is-hero">
          <div className="kpi-label">Total annuel prévu</div>
          <div className="kpi-box-value">{money(total)}</div>
        </div>
        <div className="panel kpi-box">
          <div className="kpi-label">Moyenne mensuelle</div>
          <div className="kpi-box-value is-plain">{money(total / 12)}</div>
        </div>
        <div style={{ flex: 1 }} />
        <div className="legend">
          {data.envelopes.filter(e => isEnvelopeActive(data, e.id, monthKey(year, 0))).map(e => (
            <span key={e.id}>
              <span className="dot is-10" style={{ background: tone(e.hue).base }} />
              {envelopeLabel(e)}
            </span>
          ))}
          {savings.map(s => (
            <span key={s.key}>
              <span className="dot is-10 is-square" style={{ background: savingTone(s).base }} />
              {envelopeLabel(s)}
            </span>
          ))}
        </div>
      </div>
      <div className="plan-grid">
        {MONTH_NAMES.map((_, m) => {
          const its = items.filter(p => p.month === m);
          const current = monthKey(year, m) === today;
          const envelopeName = (id: string) => { const env = data.envelopes.find(e => e.id === id); return env ? envelopeLabel(env) : 'Enveloppe supprimée'; };
          // One line per source that cannot pay the month's planned expenses.
          const alerts = [
            ...envelopeAlerts(data, ledger, year, m).map(a => ({ name: envelopeName(a.envelopeId), missing: a.missing })),
            ...savingsAlerts(data, ledger, year, m),
          ];
          const alertText = alerts.map(a => `${a.name} : il manquera ~${money(a.missing)}`).join('\n');
          return (
            <div key={m} className={`panel plan-month${current ? ' is-current' : ''}`}>
              <div className="plan-month-head">
                <span className="plan-month-name">{monthName(m)}</span>
                {current && <span className="pill is-current">En cours</span>}
                {alerts.length > 0 && (
                  <span className="alert-pill is-small" title={alertText}>
                    <Icon name="alert" size={11} stroke={3} />
                    Alerte
                  </span>
                )}
                <div style={{ flex: 1 }} />
                <span className="plan-month-total">{money(its.reduce((a, p) => a + p.amount, 0))}</span>
              </div>
              <div className="plan-items">
                {its.map(p => {
                  const env = data.envelopes.find(e => e.id === plannedEnvelopeId(data, p));
                  const saving = savings.find(x => x.key === p.savingsKey);
                  const t = p.savingsKey ? savingTone(saving) : tone(env?.hue ?? 0);
                  const sourceName = p.savingsKey ? (saving ? envelopeLabel(saving) : 'Épargne supprimée') : env ? envelopeLabel(env) : 'Aucune enveloppe';
                  return (
                    <div
                      key={p.id}
                      className="plan-item"
                      style={{ '--t-base': t.base, '--t-line': t.line } as React.CSSProperties}
                      onContextMenu={e => openMenu(e, p.label, [{ label: 'Supprimer la dépense prévue', danger: true, onSelect: () => update(d => void (d.planned = d.planned.filter(x => x.id !== p.id))) }])}
                    >
                      <span
                        className={`plan-dot${p.savingsKey ? ' is-savings' : ''}`}
                        title={`${sourceName} · cliquer pour changer`}
                        style={{ background: env || saving ? t.base : 'rgba(32,30,29,.2)' }}
                        onClick={e => openMenu(e, 'Source liée', sourceItems(p))}
                      />
                      <EditableText id={`pl:${p.id}`} value={p.label} onCommit={v => patch(p.id, q => void (q.label = v))} className="plan-label" inputClassName="cell-input is-text">
                        {p.label}
                      </EditableText>
                      {p.savingsKey && !saving && <span className="plan-missing">Épargne supprimée</span>}
                      <div className="plan-amount">
                        <EditableAmount id={`pa:${p.id}`} value={p.amount} onCommit={v => patch(p.id, q => void (q.amount = v ?? 0))} className="cell is-strong" inputClassName="cell-input">
                          {money(p.amount)}
                        </EditableAmount>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div
                className="add-btn is-neutral"
                onClick={() => {
                  const id = newId('p');
                  update(d => void d.planned.push({ id, year, month: m, label: 'Nouvelle dépense', amount: 0, envelopeId: activeEnvelopes(d, monthKey(year, m))[0]?.id ?? '' }));
                  setEditing(`pl:${id}`);
                }}
              >
                <span className="add-icon">
                  <Icon name="plus" size={13} stroke={3} />
                </span>
                Ajouter
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

import { useState } from 'react';
import { createGoal, GOAL_NAME_MAX, validateGoalDraft, type GoalDraft, type GoalErrors } from '../../application/goals';
import { expenseLines } from '../../domain/goals';
import { accounts } from '../../domain/ledger';
import type { GoalKind, GoalScope } from '../../domain/types';
import { newId, useStore } from '../state/store';
import { Icon } from './Icon';
import { HUE, toneVars } from './tone';

const KIND_LABEL: Record<GoalKind, string> = { amount: 'Montant sur comptes', rate: 'Taux d’épargne', cap: 'Plafond de dépenses', saved: 'Épargné dans l’année' };
const KINDS: GoalKind[] = ['amount', 'rate', 'cap', 'saved'];

/**
 * Creation panel (spec 0032, RG10): 1. type, 2. name, 3. target, 4. parameters of the kind, 5. due date (amount). Errors appear under their field and
 * the panel stays open. With `emergencyDraft` (« Créer » of the Budget and the Accueil, spec 0062), the fields are prefilled and the goal is
 * necessarily an amount marked « fonds de secours » (RG14).
 */
export function NewGoalDrawer({ year, emergencyDraft, onClose }: { year: number; emergencyDraft?: GoalDraft; onClose: () => void }) {
  const { data, update } = useStore();
  const all = accounts(data);
  const lines = expenseLines(data);
  const [kind, setKind] = useState<GoalKind>('amount');
  const [name, setName] = useState(emergencyDraft?.name ?? '');
  const [target, setTarget] = useState(emergencyDraft?.target ?? '');
  const [ticked, setTicked] = useState<string[]>(emergencyDraft?.accounts ?? []);
  const [due, setDue] = useState(emergencyDraft?.due ?? '');
  const [emergency, setEmergency] = useState(emergencyDraft !== undefined);
  const [scopeKind, setScopeKind] = useState<GoalScope['kind']>('line');
  const [block, setBlock] = useState<'cre' | 'fix' | 'var'>('var');
  const [section, setSection] = useState('');
  const [lineKey, setLineKey] = useState('');
  const [errors, setErrors] = useState<GoalErrors>({});

  const sections = [...new Set(lines.filter(l => l.block === block && l.section).map(l => l.section))];
  const scope: GoalScope | null = scopeKind === 'block' ? { kind: 'block', block } : scopeKind === 'section' ? (section ? { kind: 'section', block, section } : null) : lineKey ? { kind: 'line', key: lineKey } : null;
  const pickKind = (k: GoalKind) => {
    setKind(k);
    // « Épargné dans l'année » counts every savings / investment line by default (RG6).
    setTicked(k === 'saved' ? all.map(a => a.key) : []);
    setErrors({});
  };
  const toggle = (key: string) => setTicked(t => (t.includes(key) ? t.filter(k => k !== key) : [...t, key]));
  const draft: GoalDraft = { kind, name, target, accounts: ticked, scope, due, emergency };
  const submit = () => {
    const found = validateGoalDraft(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    update(d => void createGoal(d, year, draft, newId('goal')));
    onClose();
  };
  const err = (f: keyof GoalErrors) => errors[f] && <div className="goal-card-error">{errors[f]}</div>;
  const hue = kind === 'rate' ? HUE.cash : kind === 'cap' ? HUE.dep : kind === 'saved' ? HUE.epa : HUE.obj;
  return (
    <>
      <div className="drawer-backdrop is-fixed" onClick={onClose} />
      <aside className="drawer is-fixed" style={toneVars(hue)} role="dialog" aria-label="Nouvel objectif">
        <div className="drawer-head">
          <div className="drawer-title-row">
            <div className="drawer-name">Nouvel objectif {year}</div>
            <div style={{ flex: 1 }} />
            <button type="button" className="btn-quiet" onClick={onClose} aria-label="Fermer">
              <Icon name="close" size={14} />
            </button>
          </div>
        </div>
        <div className="drawer-body goal-form">
          <div>
            <span className="field-label">1. Type</span>
            <div className="chips is-wrap">
              {(emergencyDraft ? (['amount'] as const) : KINDS).map(k => (
                <button key={k} type="button" className={`chip${k === kind ? ' is-on' : ''}`} onClick={() => pickKind(k)}>
                  {KIND_LABEL[k]}
                </button>
              ))}
            </div>
          </div>
          <label className="field-w">
            <span className="field-label">2. Nom</span>
            <input className="text-input" value={name} maxLength={GOAL_NAME_MAX + 20} onChange={e => setName(e.target.value)} aria-label="Nom" />
            {err('name')}
          </label>
          <label className="field-w">
            <span className="field-label">3. Cible {kind === 'rate' ? '(en %)' : kind === 'cap' ? '(plafond en €)' : '(en €)'}</span>
            <input className="text-input is-amount" inputMode="decimal" value={target} onChange={e => setTarget(e.target.value)} aria-label="Cible" />
            {err('target')}
          </label>
          {(kind === 'amount' || kind === 'saved') && (
            <div>
              <span className="field-label">4. {kind === 'amount' ? 'Comptes pris en compte' : 'Lignes prises en compte'}</span>
              <div className="goal-card-chips">
                {all.map(a => (
                  <button key={a.key} type="button" className={`goal-chip${ticked.includes(a.key) ? ' is-on' : ''}`} aria-pressed={ticked.includes(a.key)} onClick={() => toggle(a.key)}>
                    {ticked.includes(a.key) && <Icon name="check" size={11} stroke={3.4} />}
                    <span>{a.name}</span>
                  </button>
                ))}
              </div>
              {err('params')}
            </div>
          )}
          {kind === 'cap' && (
            <div>
              <span className="field-label">4. Périmètre surveillé</span>
              <div className="chips">
                {(['block', 'section', 'line'] as const).map(k => (
                  <button key={k} type="button" className={`chip${k === scopeKind ? ' is-on' : ''}`} onClick={() => setScopeKind(k)}>
                    {k === 'block' ? 'Un bloc' : k === 'section' ? 'Une section' : 'Une ligne'}
                  </button>
                ))}
              </div>
              {scopeKind !== 'line' && (
                <select className="text-input goal-select" aria-label="Bloc" value={block} onChange={e => { setBlock(e.target.value as 'cre' | 'fix' | 'var'); setSection(''); }}>
                  <option value="cre">Crédits</option>
                  <option value="fix">Dépenses fixes</option>
                  <option value="var">Dépenses variables</option>
                </select>
              )}
              {scopeKind === 'section' && (
                <select className="text-input goal-select" aria-label="Section" value={section} onChange={e => setSection(e.target.value)}>
                  <option value="">Choisir une section…</option>
                  {sections.map(sec => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
              )}
              {scopeKind === 'line' && (
                <select className="text-input goal-select" aria-label="Ligne" value={lineKey} onChange={e => setLineKey(e.target.value)}>
                  <option value="">Choisir une ligne…</option>
                  {lines.map(l => (
                    <option key={l.key} value={l.key}>
                      {l.name}
                    </option>
                  ))}
                </select>
              )}
              {err('params')}
            </div>
          )}
          {kind === 'amount' && (
            <label className="field-w">
              <span className="field-label">
                5. Échéance <span className="field-optional">facultative</span>
              </span>
              <input className="text-input" type="date" value={due} onChange={e => setDue(e.target.value)} aria-label="Échéance" />
              {err('due')}
            </label>
          )}
          {kind === 'amount' && (
            <label className="goal-form-check">
              <input type="checkbox" checked={emergency} disabled={emergencyDraft !== undefined} onChange={e => setEmergency(e.target.checked)} />
              C’est mon fonds de secours
            </label>
          )}
          <div className="goal-form-actions">
            <button type="button" className="btn-outline" onClick={onClose}>
              Annuler
            </button>
            <button type="button" className="btn-dark" onClick={submit}>
              Créer
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}

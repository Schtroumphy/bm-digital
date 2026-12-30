import { useState, type FormEvent } from 'react';
import { addYearExtra, deleteYearExtra, updateYearExtra } from '../../application/yearExtras';
import { money } from '../../domain/format';
import type { PayMode } from '../../domain/types';
import { parseExtraAmount, type YearExtrasView } from '../../domain/yearExtras';
import { newId, useStore } from '../state/store';
import { ConfirmModal } from './ConfirmModal';
import { EditableAmount, EditableText } from './Editable';
import { Icon } from './Icon';
import { toneVars } from './tone';

/** The label of each type; its keys, in this order, are the choices of the form. */
const MODE_NAME: Record<PayMode, string> = { virtuel: 'Virtuel', especes: 'Espèces' };
const MODES = Object.keys(MODE_NAME) as PayMode[];
/** Green, apart from the four groups of the closing. */
const HUE = 150;

/** Section « Ajouts hors budget » of the year closing (spec 0065). `locked` = closed year: everything is read only. */
export function YearExtrasSection({ year, view, locked }: { year: number; view: YearExtrasView; locked: boolean }) {
  const { update } = useStore();
  const [label, setLabel] = useState('');
  const [amountText, setAmountText] = useState('');
  // No type is preselected (RG5).
  const [payMode, setPayMode] = useState<PayMode | null>(null);
  /** Id of the addition waiting for the delete confirmation. */
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const amount = parseExtraAmount(amountText);
  const ready = label.trim() !== '' && amount !== null && payMode !== null;
  const deleting = view.rows.find(r => r.id === deletingId);

  const submit = (e: FormEvent) => {
    e.preventDefault(); // a form reloads the page by default
    if (!ready) return;
    update(d => void addYearExtra(d, year, { label, amount, payMode }, newId('x')));
    setLabel('');
    setAmountText('');
    setPayMode(null);
  };

  return (
    <div className="panel-lg" style={toneVars(HUE)}>
      <div className="group-head is-icon">
        <div className="block-icon is-24">
          <Icon name="plus" size={15} />
        </div>
        Ajouts hors budget
      </div>

      {view.rows.length === 0 ? (
        <div className="extra-empty">Aucun ajout hors budget pour {year}.</div>
      ) : (
        <>
          <div className="close-grid extra-grid close-cols">
            <span>Libellé</span>
            <span>Type</span>
            <span className="num pad8">Montant</span>
          </div>
          {view.rows.map(r => (
            <div key={r.id} className="close-grid extra-grid close-row">
              <div className="rel">
                <EditableText
                  id={`xl:${r.id}`}
                  value={r.label}
                  disabled={locked}
                  onCommit={v => update(d => void updateYearExtra(d, r.id, { label: v }))}
                  className="extra-label ellipsis"
                  title={r.label}
                  inputClassName="cell-input is-text is-close"
                >
                  {r.label}
                </EditableText>
              </div>
              <div>
                {/* Only two values: clicking the chip switches to the other one. */}
                <button
                  type="button"
                  className="chip is-small"
                  disabled={locked}
                  title={locked ? undefined : `Passer en ${MODE_NAME[r.payMode === 'virtuel' ? 'especes' : 'virtuel']}`}
                  onClick={() => update(d => void updateYearExtra(d, r.id, { payMode: r.payMode === 'virtuel' ? 'especes' : 'virtuel' }))}
                >
                  {MODE_NAME[r.payMode]}
                </button>
              </div>
              <div className="rel">
                <EditableAmount
                  id={`xa:${r.id}`}
                  value={r.amount}
                  // Same strict reading as the entry form: « 12abc » or « 1.378 » leave the old amount.
                  parse={parseExtraAmount}
                  disabled={locked}
                  onCommit={v => update(d => void updateYearExtra(d, r.id, { amount: v }))}
                  className="stmt-cell"
                  inputClassName="cell-input is-close"
                >
                  {money(r.amount)}
                </EditableAmount>
              </div>
              <div>
                {!locked && (
                  <button type="button" className="icon-btn extra-del" aria-label={`Supprimer « ${r.label} »`} title="Supprimer" onClick={() => setDeletingId(r.id)}>
                    <Icon name="trash" size={14} />
                  </button>
                )}
              </div>
            </div>
          ))}
          <div className="extra-line close-total">
            <span className="muted">
              Virtuel {money(view.virtual)} · Espèces {money(view.cash)}
            </span>
            <span>Total {money(view.total)}</span>
          </div>
        </>
      )}

      {view.carried !== 0 && (
        <div className="extra-line">
          <span className="muted">Reporté des années précédentes</span>
          <b>{money(view.carried)}</b>
        </div>
      )}

      {!locked && (
        <form className="extra-form" onSubmit={submit}>
          <input className="text-input" aria-label="Libellé de l’ajout" placeholder="Libellé" value={label} onChange={e => setLabel(e.target.value)} />
          <div className="chips" role="group" aria-label="Type de l’ajout">
            {MODES.map(mode => (
              <button type="button" key={mode} className={`chip${payMode === mode ? ' is-on' : ''}`} aria-pressed={payMode === mode} onClick={() => setPayMode(mode)}>
                {MODE_NAME[mode]}
              </button>
            ))}
          </div>
          <input className="text-input is-amount extra-amount" aria-label="Montant de l’ajout" placeholder="Montant" inputMode="decimal" value={amountText} onChange={e => setAmountText(e.target.value)} />
          <button type="submit" className={`btn-dark${ready ? '' : ' is-disabled'}`} disabled={!ready}>
            Ajouter
          </button>
        </form>
      )}

      {deleting && (
        <ConfirmModal
          title="Supprimer l’ajout"
          message={`Supprimer « ${deleting.label} » (${money(deleting.amount)}) ? Cette action est définitive.`}
          onConfirm={() => update(d => void deleteYearExtra(d, deleting.id))}
          onClose={() => setDeletingId(null)}
        />
      )}
    </div>
  );
}

import { useState } from 'react';
import { applyBudgetToFollowingMonths, NOTHING_TO_APPLY, spreadConfirmLines, spreadDoneMessage } from '../../application/categories';
import { planBudgetSpread } from '../../domain/categoryBudgets';
import type { Category, MonthKey } from '../../domain/types';
import { useStore } from '../state/store';
import { ConfirmModal } from './ConfirmModal';

interface Props {
  category: Category;
  month: MonthKey;
  /** The budget field is open: its text may not be saved yet. */
  editing: boolean;
  /** Saves the text of the open field and says what it left. */
  saveDraft: () => SavedDraft;
}

/** « budget » : an amount was saved; « none » : the field was empty, so the month has no budget; « invalid » : nothing saved, the field shows why. */
export type SavedDraft = 'budget' | 'none' | 'invalid';

/** « Appliquer aux mois suivants » of a category card (spec 0067): the link, the confirmation, then the result under the link. */
export function ApplyBudgetAction({ category, month, editing, saveDraft }: Props) {
  const { data, update } = useStore();
  const [asking, setAsking] = useState(false);
  // Result of the last click, shown on the card ('' = none).
  const [message, setMessage] = useState('');
  const plan = planBudgetSpread(data, category.id, month);
  const december = plan.following.length === 0;
  // While the field is open the link stays active: the text being typed may be the first budget of the month.
  const noBudget = plan.amount === null && !editing;
  const reason = december ? `Aucun mois suivant en ${month.slice(0, 4)}` : noBudget ? 'Saisissez d’abord un budget' : undefined;

  const start = () => {
    setMessage('');
    if (editing) {
      const saved = saveDraft();
      // No budget any more: no confirmation must stay pending, or it would pop up at the next amount typed.
      if (saved === 'none') setAsking(false);
      if (saved !== 'budget') return;
    }
    // Which months are free does not depend on the amount of this month, so the plan shown is still right just after saving the field.
    const free = plan.following.length - plan.kept - plan.closed;
    if (free === 0) setMessage(NOTHING_TO_APPLY);
    else setAsking(true);
  };
  const confirm = () => {
    setMessage(spreadDoneMessage(category.name, plan));
    update(d => void applyBudgetToFollowingMonths(d, category.id, month));
  };

  return (
    <>
      {/* The title is on the wrapper: some browsers show no tooltip on a disabled button. */}
      <span className="cat-apply" title={reason}>
        <button type="button" className="link-btn" aria-label={`Appliquer aux mois suivants : ${category.name}`} disabled={reason !== undefined} onClick={start}>
          Appliquer aux mois suivants
        </button>
      </span>
      {message && (
        <span className="cat-apply-message" role="status">
          {message}
        </span>
      )}
      {/* `amount` is null if the budget was removed meanwhile: nothing to confirm then. */}
      {asking && plan.amount !== null && (
        <ConfirmModal
          title={`Appliquer le budget de « ${category.name} »`}
          message={spreadConfirmLines(plan).map(line => <div key={line}>{line}</div>)}
          confirmLabel="Appliquer"
          onConfirm={confirm}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  );
}

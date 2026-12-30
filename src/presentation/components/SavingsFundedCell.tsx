import { useState } from 'react';
import { money } from '../../domain/format';
import { savingsFundedDetail } from '../../domain/savingsFunded';
import type { MonthKey } from '../../domain/types';
import { useStore } from '../state/store';
import { DetailsBubble } from './DetailsBubble';
import { SavingsFundedList } from './SavingsFundedList';

/** Cell « Dépenses payées par l’épargne » of the Opérations header: when its amount is not zero, a click shows what it is made of (spec 0064). */
export function SavingsFundedCell({ label, value, month }: { label: string; value: number; month: MonthKey }) {
  const { data } = useStore();
  // Position of the cell while the bubble is open, `null` when it is closed.
  const [rect, setRect] = useState<DOMRect | null>(null);

  if (value === 0)
    return (
      <div className="flow-cell">
        <div className="flow-label">{label}</div>
        <div className="flow-value">{money(value)}</div>
      </div>
    );

  return (
    <>
      <button type="button" className="flow-cell" title="Voir le détail" aria-haspopup="dialog" onClick={e => setRect(e.currentTarget.getBoundingClientRect())}>
        <span className="flow-label">{label} <span aria-hidden="true">ⓘ</span></span>
        <span className="flow-value">{money(value)}</span>
      </button>
      {/* Outside the button: React events bubble up through portals, a click in the bubble would open it again. */}
      {rect && (
        <DetailsBubble title="Dépenses payées par l’épargne" rect={rect} onClose={() => setRect(null)}>
          <SavingsFundedList detail={savingsFundedDetail(data, month)} />
        </DetailsBubble>
      )}
    </>
  );
}

import { money } from '../../domain/format';
import type { SavingsFundedDetail } from '../../domain/savingsFunded';

/** `2027-09-12` → `12/09`. */
const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
/** The amounts are expenses: shown as negative, in red. */
const spent = (amount: number) => <b className="is-debit">{money(-amount, true)}</b>;

/** Read-only list of the expenses paid by savings, one section per savings line, then the total (spec 0064). */
export function SavingsFundedList({ detail }: { detail: SavingsFundedDetail }) {
  return (
    <>
      {detail.groups.map(group => (
        <div key={group.key} className="details-section">
          <div className="details-row is-group">
            <span>{group.lineName} · {group.accountName}</span>
            {spent(group.total)}
          </div>
          {group.expenses.map(e => (
            <div key={e.id} className="details-row is-entry">
              <span>{dayMonth(e.date)} {e.label}</span>
              {spent(e.amount)}
            </div>
          ))}
        </div>
      ))}
      <div className="details-section">
        <div className="details-row is-total">
          <span>Total</span>
          {spent(detail.total)}
        </div>
      </div>
    </>
  );
}

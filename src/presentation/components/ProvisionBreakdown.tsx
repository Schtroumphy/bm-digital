import { useState } from 'react';
import { money } from '../../domain/format';
import type { MonthKey } from '../../domain/types';
import { provisionDetail, type ProvisionSide } from '../../domain/provisionDetail';
import { useStore } from '../state/store';

function Side({ title, side }: { title: string; side: ProvisionSide }) {
  return (
    <dl aria-label={title}>
      <div className="is-title">{title}</div>
      {side.lines.map(l => (
        <div key={l.label}>
          <dt>{l.label}</dt>
          <dd className="num">{money(l.amount)}</dd>
        </div>
      ))}
      <div className="is-total">
        <dt>Solde de fin de mois</dt>
        <dd className="num">{money(side.end)}</dd>
      </div>
    </dl>
  );
}

/** « Détail » of an envelope card (spec 0070, RG26): closed by default; its clicks do not open the drawer of the card. */
export function ProvisionBreakdown({ envelopeId, month }: { envelopeId: string; month: MonthKey }) {
  const { data, ledger } = useStore();
  const [open, setOpen] = useState(false);
  const detail = open ? provisionDetail(data, ledger, envelopeId, month) : null;
  return (
    <div className="prov-detail" onClick={e => e.stopPropagation()}>
      <button type="button" className="btn-quiet" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        {open ? '▾' : '▸'} Détail
      </button>
      {detail && (
        <>
          <Side title="Virtuel" side={detail.virtual} />
          {detail.cash && <Side title="Espèces" side={detail.cash} />}
          <dl>
            <div className="is-total">
              <dt>Provision</dt>
              <dd className="num">{money(detail.total)}</dd>
            </div>
          </dl>
        </>
      )}
    </div>
  );
}

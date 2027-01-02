import { useEffect, useState } from 'react';
import { archiveEnvelope, archiveMonthChoices, archivePlan, defaultArchiveMonth } from '../../application/envelopeArchive';
import { money, monthLabel } from '../../domain/format';
import type { Envelope, MonthKey } from '../../domain/types';
import { useStore } from '../state/store';
import { Menu } from './Menu';

/** Window « Archiver » of an envelope (spec 0070, RG1 to RG6): choose the month, read what will happen, confirm. Nothing changes before « Archiver ». */
export function ArchiveModal({ envelope, month, onClose }: { envelope: Envelope; month: MonthKey; onClose: () => void }) {
  const { data, ledger, update } = useStore();
  const [from, setFrom] = useState(() => defaultArchiveMonth(data, envelope.id));
  const plan = archivePlan(data, envelope.id, from);
  const provision = ledger.envMonth(envelope.id, month)?.balance ?? 0;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const confirm = () => {
    update(d => void archiveEnvelope(d, envelope.id, from));
    onClose();
  };
  return (
    <div className="annot-backdrop" onMouseDown={onClose} onContextMenu={e => e.stopPropagation()}>
      <div className="panel annot-modal" role="dialog" aria-modal="true" aria-label={`Archiver « ${envelope.name} »`} onMouseDown={e => e.stopPropagation()}>
        <div className="annot-title">Archiver « {envelope.name} »</div>
        <div className="archive-month">
          <div className="field-label">À partir de</div>
          <Menu
            ariaLabel="À partir de"
            options={archiveMonthChoices(data, envelope.id).map(m => [m, monthLabel(m)])}
            value={from}
            onPick={setFrom}
            render={(_id, name) => name}
          />
        </div>
        {plan.refusal ? (
          <div className="alert-box archive-note" role="alert">{plan.refusal}</div>
        ) : (
          <>
            {plan.allocations.length > 0 && (
              <div>
                Allocations retirées :{' '}
                {plan.allocations.map(a => `${monthLabel(a.month).toLowerCase()} (${money(a.alloc)}${a.cashPart ? `, dont ${money(a.cashPart)} en espèces` : ''})`).join(', ')}
              </div>
            )}
            {plan.planned.count > 0 && (
              <div className="alert-box archive-note">
                {plan.planned.count > 1 ? `${plan.planned.count} dépenses prévues resteront` : '1 dépense prévue restera'} sans enveloppe ({money(plan.planned.total)}).
              </div>
            )}
          </>
        )}
        <div>Provision actuelle : {money(provision)}{provision > 0 ? ' (à vider avant la clôture)' : ''}</div>
        <div className="annot-actions">
          <button type="button" className="btn-outline" onClick={onClose}>Annuler</button>
          <button type="button" className="btn-dark" autoFocus disabled={!!plan.refusal} onClick={confirm}>Archiver</button>
        </div>
      </div>
    </div>
  );
}

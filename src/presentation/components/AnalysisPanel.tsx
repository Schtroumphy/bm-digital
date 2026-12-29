import { analysisMessage } from '../../application/yearAnalysis';
import type { AnalysisStatus, YearAnalysis } from '../../domain/yearAnalysis';

export interface AnalysisPanelProps {
  /** Configured model; null = not configured (the button is not offered, RG10). */
  model: string | null;
  year: number;
  stored: YearAnalysis | null;
  status: AnalysisStatus;
  /** The stored analysis is being read. */
  reading: boolean;
  /** A generation is running, the automatic second try included (RG12, RG13). */
  generating: boolean;
  error: string | null;
  warning: string | null;
  onGenerate: () => void;
  /** Takes a suggestion to the goals screen (RG16); null = not offered. */
  onUse: ((text: string) => void) | null;
}

/** One titled bullet list of the analysis (RG21); the suggestions carry a button that takes the text to the goals screen (RG16). */
function AnalysisList({ title, items, onUse, useLabel }: { title: string; items: string[]; onUse?: ((text: string) => void) | null; useLabel?: string }) {
  return (
    <div className="bilan-analysis-block">
      <h3 className="bilan-subh">{title}</h3>
      <ul className="bilan-bullets">
        {items.map((item, i) => (
          <li key={i}>
            <span>{item}</span>
            {onUse && (
              <button type="button" className="btn-outline" onClick={() => onUse(item)}>
                {useLabel}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * What the « Analyse » section shows (spec 0058). Display only: the state lives in the screen, so this component can be rendered with any state.
 * While generating, the button is disabled and a status region says « Génération en cours »; the animation is decoration only (`aria-hidden`),
 * and stops under `prefers-reduced-motion` (RG12).
 */
export function AnalysisPanel({ model, year, stored, status, reading, generating, error, warning, onGenerate, onUse }: AnalysisPanelProps) {
  return (
    <div className="panel bilan-analysis">
      {model === null ? (
        <div className="muted">{analysisMessage('not-configured', null)}</div>
      ) : (
        <>
          <div className="muted">Générée en local (Ollama · {model}) : vos données restent sur cette machine.</div>
          <div className="bilan-analysis-bar">
            <button type="button" className="btn-dark" disabled={generating || reading} onClick={onGenerate}>
              {stored ? 'Régénérer' : 'Générer l’analyse'}
            </button>
            {generating && (
              <span className="bilan-busy" role="status" aria-live="polite">
                <span>Génération en cours</span>
                <span className="bilan-dots" aria-hidden="true"><i /><i /><i /></span>
              </span>
            )}
            {status === 'obsolete' && <span className="state-chip is-warn">Analyse obsolète</span>}
            {status === 'obsolete' && <span className="muted">Les chiffres ont changé depuis la génération : régénérez pour la mettre à jour.</span>}
          </div>
        </>
      )}
      {error && (
        <div className="banner is-error" role="alert">
          <div className="banner-text">{error}</div>
        </div>
      )}
      {warning && (
        <div className="banner" role="status">
          <div className="banner-text">{warning}</div>
        </div>
      )}
      {stored ? (
        <>
          <AnalysisList title="Constats" items={stored.sections.findings} />
          {stored.sections.warnings.length > 0 && <AnalysisList title="Points d’attention" items={stored.sections.warnings} />}
          <AnalysisList title={`Pistes pour ${year + 1}`} items={stored.suggestions} onUse={onUse} useLabel={`Utiliser dans la préparation de ${year + 1}`} />
        </>
      ) : (
        model !== null && !reading && !error && <div className="muted">Aucune analyse pour {year}. Seul le bilan agrégé (sans libellé bancaire ni nom de compte) est envoyé au modèle.</div>
      )}
    </div>
  );
}

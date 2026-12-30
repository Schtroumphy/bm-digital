import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { YearAnalysis } from '../../domain/yearAnalysis';
import { AnalysisPanel, type AnalysisPanelProps } from './AnalysisPanel';

const stored: YearAnalysis = {
  year: 2026,
  sections: { findings: ['Constat un', 'Constat deux'], warnings: ['Point d’attention un'] },
  suggestions: ['Piste un', 'Piste deux', 'Piste trois'],
  fingerprint: 'fp',
  generatedAt: '2026-12-09T10:00:00Z',
  model: 'm',
};
const props: AnalysisPanelProps = { model: 'mistral-test', year: 2026, stored: null, status: 'none', reading: false, generating: false, error: null, warning: null, onGenerate: () => undefined, onUse: () => undefined };
const html = (over: Partial<AnalysisPanelProps> = {}) => renderToStaticMarkup(<AnalysisPanel {...props} {...over} />);
const buttonOf = (markup: string, label: string) => new RegExp(`<button[^>]*>${label}</button>`).exec(markup)?.[0] ?? '';

describe('génération en cours (CA18 septies)', () => {
  it('bouton désactivé et région role="status" aria-live="polite" « Génération en cours »', () => {
    const m = html({ generating: true });
    expect(buttonOf(m, 'Générer l’analyse')).toContain('disabled');
    expect(m).toMatch(/<span class="bilan-busy" role="status" aria-live="polite">/);
    expect(m).toContain('Génération en cours');
    // The animation is decoration only.
    expect(m).toContain('aria-hidden="true"');
  });

  it('même chose pendant une régénération (nouvelle tentative comprise)', () => {
    const m = html({ generating: true, stored });
    expect(buttonOf(m, 'Régénérer')).toContain('disabled');
    expect(m).toContain('role="status"');
  });

  it('à la fin, la région disparaît et le bouton est actif (succès ou erreur)', () => {
    for (const over of [{ stored }, { error: 'Ollama est injoignable.' }]) {
      const m = html(over);
      expect(m).not.toContain('Génération en cours');
      expect(m).not.toContain('bilan-busy');
      expect(buttonOf(m, stored === over.stored ? 'Régénérer' : 'Générer l’analyse')).not.toContain('disabled');
    }
  });
});

describe('analyse affichée en trois blocs (CA18 duodecies)', () => {
  it('Constats, Points d’attention et Pistes pour N+1, en puces, sans texte libre', () => {
    const m = html({ stored });
    expect(m).toContain('>Constats</h3>');
    expect(m).toContain('>Points d’attention</h3>');
    expect(m).toContain('>Pistes pour 2027</h3>');
    expect(m.match(/<ul class="bilan-bullets">/g)).toHaveLength(3);
    expect(m).not.toContain('bilan-analysis-text');
  });

  it('Points d’attention masqué s’il est vide', () => {
    const m = html({ stored: { ...stored, sections: { findings: stored.sections.findings, warnings: [] } } });
    expect(m).not.toContain('Points d’attention');
    expect(m.match(/<ul class="bilan-bullets">/g)).toHaveLength(2);
  });

  it('chaque piste apparaît une seule fois, avec son bouton « Utiliser dans la préparation de 2027 »', () => {
    const m = html({ stored });
    for (const piste of stored.suggestions) expect(m.split(piste)).toHaveLength(2);
    expect(m.match(/Utiliser dans la préparation de 2027/g)).toHaveLength(3);
  });

  it('sans destination (année trop lointaine), pas de bouton', () => {
    expect(html({ stored, onUse: null })).not.toContain('Utiliser dans la préparation');
  });
});

describe('autres états', () => {
  it('modèle non configuré : pas de bouton, message sur VITE_OLLAMA_MODEL', () => {
    const m = html({ model: null });
    expect(m).not.toContain('<button');
    expect(m).toContain('VITE_OLLAMA_MODEL');
  });

  it('analyse obsolète : puce et invitation à régénérer, analyse toujours lisible', () => {
    const m = html({ stored, status: 'obsolete' });
    expect(m).toContain('Analyse obsolète');
    expect(m).toContain('Constat un');
  });

  it('mention « générée en local » avec le modèle', () => {
    expect(html()).toContain('Générée en local (Ollama · mistral-test)');
  });

  it('erreur : message en alerte, ancienne analyse conservée ; avertissement de cache : analyse affichée', () => {
    const e = html({ stored, error: 'Ollama est injoignable.' });
    expect(e).toContain('role="alert"');
    expect(e).toContain('Constat un');
    const w = html({ stored, warning: 'non enregistrée' });
    expect(w).toContain('non enregistrée');
    expect(w).toContain('Constat un');
  });
});

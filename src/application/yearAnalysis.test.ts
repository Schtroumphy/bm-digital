import { describe, expect, it, vi } from 'vitest';
import { defaultBankAccounts } from '../domain/bank';
import { emptyData } from '../domain/empty';
import { Ledger } from '../domain/ledger';
import { analysisPayload, fingerprintOf, type YearAnalysis } from '../domain/yearAnalysis';
import { yearReport } from '../domain/yearReport';
import { AnalysisError, type AnalysisCache, type AnalysisFailure, type AnalysisGenerator } from './ports';
import { analysisMessage, generateAnalysis, loadAnalysis } from './yearAnalysis';

const report = () => {
  const d = emptyData();
  d.firstMonth = '2026-01';
  d.accounts = defaultBankAccounts('2026-01');
  d.months['2026-01'] = { initialized: true, lines: [], alloc: {}, transfersDone: {} };
  return yearReport(d, new Ledger(d, '2026-03'), 2026, '2026-03-15');
};

const stored = (year = 2026): YearAnalysis => ({ year, sections: { findings: ['a', 'b'], warnings: [] }, suggestions: ['a', 'b', 'c'], fingerprint: 'fp', generatedAt: '2026-03-15T10:00:00Z', model: 'm' });
const NOW = '2026-03-15T12:00:00.000Z';

/** Simulated ports: the spies tell how often each method was called. */
function fakes(opts: { model?: string | null; generate?: AnalysisGenerator['generate']; load?: AnalysisCache['load']; save?: AnalysisCache['save'] } = {}) {
  const generate = vi.fn<AnalysisGenerator['generate']>(opts.generate ?? (async () => ({ findings: ['c1', 'c2'], warnings: ['a1'], suggestions: ['p1', 'p2', 'p3'] })));
  const load = vi.fn<AnalysisCache['load']>(opts.load ?? (async () => stored()));
  const save = vi.fn<AnalysisCache['save']>(opts.save ?? (async () => undefined));
  const generator: AnalysisGenerator = { model: opts.model === undefined ? 'modele-test' : opts.model, generate };
  const cache: AnalysisCache = { load, save };
  return { generator, cache, generate, load, save };
}

describe('cache (CA19)', () => {
  it('l’analyse en cache est lue sans aucun appel au modèle', async () => {
    const f = fakes();
    expect(await loadAnalysis(f.cache, 2026)).toEqual({ ok: true, analysis: stored() });
    expect(f.load).toHaveBeenCalledWith(2026);
    expect(f.generate).not.toHaveBeenCalled();
  });

  it('pas de cache : null', async () => {
    expect(await loadAnalysis(fakes({ load: async () => null }).cache, 2026)).toEqual({ ok: true, analysis: null });
  });

  it('cache illisible : message, sans exception', async () => {
    const r = await loadAnalysis(fakes({ load: async () => { throw new AnalysisError('cache-read'); } }).cache, 2026);
    expect(r).toEqual({ ok: false, message: analysisMessage('cache-read', null) });
  });
});

describe('génération (CA18, RG9, RG12)', () => {
  it('un clic = un appel au modèle avec la charge agrégée, puis l’écriture du cache', async () => {
    const f = fakes();
    const r = report();
    const out = await generateAnalysis(f.generator, f.cache, r, () => NOW);
    const payload = analysisPayload(r);
    const expected: YearAnalysis = { year: 2026, sections: { findings: ['c1', 'c2'], warnings: ['a1'] }, suggestions: ['p1', 'p2', 'p3'], fingerprint: fingerprintOf(payload), generatedAt: NOW, model: 'modele-test' };
    expect(out).toEqual({ ok: true, analysis: expected, warning: null });
    expect(f.generate).toHaveBeenCalledTimes(1);
    expect(f.generate).toHaveBeenCalledWith(payload);
    expect(f.save).toHaveBeenCalledWith(expected);
  });

  it('CA17 : sans modèle configuré, aucun appel, un message indique la variable', async () => {
    const f = fakes({ model: null });
    const out = await generateAnalysis(f.generator, f.cache, report());
    expect(out.ok).toBe(false);
    expect(out.ok === false && out.message).toContain('VITE_OLLAMA_MODEL');
    expect(f.generate).not.toHaveBeenCalled();
    expect(f.save).not.toHaveBeenCalled();
  });
});

describe('erreurs de génération (CA18 bis, CA23)', () => {
  it.each(['unreachable', 'model-missing', 'failed', 'invalid'] as AnalysisFailure[])('échec « %s » : message dédié, rien d’écrit', async code => {
    const f = fakes({ generate: async () => { throw new AnalysisError(code); } });
    expect(await generateAnalysis(f.generator, f.cache, report())).toEqual({ ok: false, message: analysisMessage(code, 'modele-test') });
    expect(f.save).not.toHaveBeenCalled();
  });

  it('Ollama injoignable : le message dit de lancer Ollama et de régler OLLAMA_ORIGINS', () => {
    const m = analysisMessage('unreachable', 'x');
    expect(m).toContain('Lancez Ollama');
    expect(m).toContain('OLLAMA_ORIGINS');
  });

  it('modèle absent : le message nomme le modèle', () => {
    expect(analysisMessage('model-missing', 'llama-test')).toContain('« llama-test »');
  });

  it('réponse non conforme : le message dit ce qui ne va pas, que rien n’est enregistré, et propose de réessayer ou de changer de modèle', async () => {
    const f = fakes({ generate: async () => { throw new AnalysisError('invalid', 'la rubrique « pistes » est absente'); } });
    const out = await generateAnalysis(f.generator, f.cache, report());
    const message = out.ok ? '' : out.message;
    expect(message).toContain('la rubrique « pistes » est absente');
    expect(message).toContain('Rien n’a été enregistré');
    expect(message).toContain('VITE_OLLAMA_MODEL');
    expect(f.save).not.toHaveBeenCalled();
  });

  it('une erreur inattendue devient un échec générique', async () => {
    const f = fakes({ generate: async () => { throw new TypeError('boom'); } });
    expect(await generateAnalysis(f.generator, f.cache, report())).toEqual({ ok: false, message: analysisMessage('failed', 'modele-test') });
  });
});

describe('écriture du cache en échec (CA24)', () => {
  it('l’analyse est quand même rendue, avec un avertissement', async () => {
    const f = fakes({ save: async () => { throw new AnalysisError('cache-write'); } });
    const out = await generateAnalysis(f.generator, f.cache, report(), () => NOW);
    expect(out.ok).toBe(true);
    expect(out.ok && out.analysis.sections.findings).toEqual(['c1', 'c2']);
    expect(out.ok && out.warning).toBe(analysisMessage('cache-write', 'modele-test'));
  });
});

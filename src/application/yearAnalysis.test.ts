import { describe, expect, it, vi } from 'vitest';
import { defaultBankAccounts } from '../domain/bank';
import { emptyData } from '../domain/empty';
import { Ledger } from '../domain/ledger';
import { analysisPayload, fingerprintOf, type AnalysisPayload, type YearAnalysis } from '../domain/yearAnalysis';
import { yearReport } from '../domain/yearReport';
import { AnalysisError, type AnalysisFailure, type AnalysisService } from './ports';
import { ANALYSIS_MESSAGES, generateAnalysis, loadAnalysis } from './yearAnalysis';

const report = () => {
  const d = emptyData();
  d.firstMonth = '2026-01';
  d.accounts = defaultBankAccounts('2026-01');
  d.months['2026-01'] = { initialized: true, lines: [], alloc: {}, transfersDone: {} };
  return yearReport(d, new Ledger(d, '2026-03'), 2026, '2026-03-15');
};

const analysis = (year = 2026): YearAnalysis => ({ year, text: 'Texte', suggestions: ['a', 'b', 'c'], fingerprint: 'fp', generatedAt: '2026-03-15T10:00:00Z', model: 'm' });

/** A simulated service: the spies tell how often each method was called. */
function fake(over: Partial<AnalysisService> = {}) {
  const load = vi.fn<AnalysisService['load']>(over.load ?? (async () => analysis()));
  const generate = vi.fn<AnalysisService['generate']>(over.generate ?? (async y => analysis(y)));
  return { load, generate };
}

describe('cache (CA19)', () => {
  it('l’analyse en cache est lue sans aucune génération', async () => {
    const s = fake();
    const r = await loadAnalysis(s, 2026);
    expect(r).toEqual({ ok: true, analysis: analysis() });
    expect(s.load).toHaveBeenCalledWith(2026);
    expect(s.generate).not.toHaveBeenCalled();
  });

  it('pas de cache : null', async () => {
    expect(await loadAnalysis(fake({ load: async () => null }), 2026)).toEqual({ ok: true, analysis: null });
  });
});

describe('génération (CA18, RG9, RG12)', () => {
  it('un clic = un appel, avec la charge agrégée et son empreinte', async () => {
    const s = fake();
    const r = report();
    const out = await generateAnalysis(s, r);
    expect(out.ok).toBe(true);
    expect(s.generate).toHaveBeenCalledTimes(1);
    const [year, payload, fp] = s.generate.mock.calls[0] as [number, AnalysisPayload, string];
    expect(year).toBe(2026);
    expect(payload).toEqual(analysisPayload(r));
    expect(fp).toBe(fingerprintOf(payload));
  });
});

describe('erreurs (CA17, CA23, RG17)', () => {
  it.each(['limit', 'auth', 'network', 'ai', 'storage'] as AnalysisFailure[])('échec « %s » : message clair, sans exception', async code => {
    const s = fake({ generate: async () => { throw new AnalysisError(code); } });
    expect(await generateAnalysis(s, report())).toEqual({ ok: false, message: ANALYSIS_MESSAGES[code] });
  });

  it('le message de limite commence par « Limite quotidienne atteinte »', () => {
    expect(ANALYSIS_MESSAGES.limit.startsWith('Limite quotidienne atteinte')).toBe(true);
  });

  it('une erreur inattendue (réseau coupé) devient un message réseau', async () => {
    const s = fake({ generate: async () => { throw new TypeError('Failed to fetch'); }, load: async () => { throw new TypeError('x'); } });
    expect(await generateAnalysis(s, report())).toEqual({ ok: false, message: ANALYSIS_MESSAGES.network });
    expect(await loadAnalysis(s, 2026)).toEqual({ ok: false, message: ANALYSIS_MESSAGES.network });
  });
});

import { AnalysisError, type AnalysisCache, type AnalysisFailure, type AnalysisGenerator } from './ports';
import { analysisPayload, fingerprintOf, type YearAnalysis } from '../domain/yearAnalysis';
import type { YearReport } from '../domain/yearReport';

/*
 * Use cases of the analysis (spec 0058, phase 2). Plain functions on top of the `AnalysisGenerator` and `AnalysisCache` ports: they never throw,
 * so the screen can keep the previous analysis and the report usable whatever happens (RG17).
 */

/** Message shown for each failure (RG10, RG17). `model` is the configured model, named when it is missing. */
export function analysisMessage(code: AnalysisFailure, model: string | null, detail?: string): string {
  switch (code) {
    case 'not-configured':
      return 'L’analyse n’est pas disponible : définissez VITE_OLLAMA_MODEL dans .env.local (nom d’un modèle Ollama), puis relancez l’application.';
    case 'unreachable':
      return 'Ollama est injoignable. Lancez Ollama et autorisez l’origine de l’application (OLLAMA_ORIGINS=http://localhost:5180), puis réessayez.';
    case 'model-missing':
      return `Le modèle « ${model ?? '?'} » n’est pas disponible dans Ollama. Téléchargez-le (ollama pull ${model ?? '<modèle>'}), puis réessayez.`;
    case 'failed':
      return 'Ollama n’a pas pu générer l’analyse. Réessayez dans un instant.';
    case 'invalid':
      return `La réponse du modèle n’est pas conforme${detail ? ` : ${detail}` : ''}. Rien n’a été enregistré. Réessayez, ou changez de modèle (VITE_OLLAMA_MODEL).`;
    case 'cache-read':
      return 'L’analyse enregistrée n’a pas pu être lue.';
    case 'cache-write':
      return 'L’analyse est affichée mais n’a pas pu être enregistrée : elle sera perdue en quittant le bilan.';
  }
}

export type LoadResult = { ok: true; analysis: YearAnalysis | null } | { ok: false; message: string };
export type GenerateResult = { ok: true; analysis: YearAnalysis; warning: string | null } | { ok: false; message: string };

/** The stored analysis of a year, read from the cache only: no call to the model (RG14). */
export async function loadAnalysis(cache: AnalysisCache, year: number): Promise<LoadResult> {
  try {
    return { ok: true, analysis: await cache.load(year) };
  } catch (e) {
    return { ok: false, message: analysisMessage(e instanceof AnalysisError ? e.code : 'cache-read', null) };
  }
}

/**
 * One generation (RG12): the aggregated payload goes to the model (RG9), the answer is validated by the generator, then stored. When only the
 * storage fails, the analysis is still returned with a warning (RG14, RG17); when the generation fails, nothing is stored.
 */
export async function generateAnalysis(
  generator: AnalysisGenerator,
  cache: AnalysisCache,
  report: YearReport,
  now: () => string = () => new Date().toISOString(),
): Promise<GenerateResult> {
  const model = generator.model;
  if (model === null) return { ok: false, message: analysisMessage('not-configured', null) };
  const payload = analysisPayload(report);
  let analysis: YearAnalysis;
  try {
    const generated = await generator.generate(payload);
    analysis = {
      year: report.year,
      sections: { findings: generated.findings, warnings: generated.warnings },
      suggestions: generated.suggestions,
      fingerprint: fingerprintOf(payload),
      generatedAt: now(),
      model,
    };
  } catch (e) {
    return { ok: false, message: e instanceof AnalysisError ? analysisMessage(e.code, model, e.detail) : analysisMessage('failed', model) };
  }
  try {
    await cache.save(analysis);
    return { ok: true, analysis, warning: null };
  } catch {
    return { ok: true, analysis, warning: analysisMessage('cache-write', model) };
  }
}

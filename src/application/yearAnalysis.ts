import { AnalysisError, type AnalysisFailure, type AnalysisService } from './ports';
import { analysisPayload, fingerprintOf, type YearAnalysis } from '../domain/yearAnalysis';
import type { YearReport } from '../domain/yearReport';

/*
 * Use cases of the AI analysis (spec 0058, phase 2). Plain functions on top of the `AnalysisService` port: they never throw, so the screen can
 * keep the previous analysis and the report usable whatever happens (RG17).
 */

/** Message shown for each failure (RG11, RG17). */
export const ANALYSIS_MESSAGES: Record<AnalysisFailure, string> = {
  limit: 'Limite quotidienne atteinte : 10 analyses par jour. Réessayez demain.',
  auth: 'Vous n’êtes plus connecté : reconnectez-vous pour générer l’analyse.',
  network: 'Impossible de joindre le service d’analyse. Vérifiez votre connexion.',
  ai: 'L’analyse n’a pas pu être générée. Réessayez dans un instant.',
  storage: 'L’analyse a été générée mais n’a pas pu être enregistrée. Réessayez.',
};

export type AnalysisResult = { ok: true; analysis: YearAnalysis | null } | { ok: false; message: string };

const failure = (e: unknown): { ok: false; message: string } => ({ ok: false, message: ANALYSIS_MESSAGES[e instanceof AnalysisError ? e.code : 'network'] });

/** The stored analysis of a year, read from the cache only: no AI call (RG14). */
export async function loadAnalysis(service: AnalysisService, year: number): Promise<AnalysisResult> {
  try {
    return { ok: true, analysis: await service.load(year) };
  } catch (e) {
    return failure(e);
  }
}

/** Generates a new analysis from the report: exactly one call to the service (RG12). The report is sent as its aggregated payload only (RG9). */
export async function generateAnalysis(service: AnalysisService, report: YearReport): Promise<AnalysisResult> {
  const payload = analysisPayload(report);
  try {
    return { ok: true, analysis: await service.generate(report.year, payload, fingerprintOf(payload)) };
  } catch (e) {
    return failure(e);
  }
}

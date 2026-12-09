import { FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js';
import { AnalysisError, type AnalysisFailure, type AnalysisService } from '../application/ports';
import type { YearAnalysis } from '../domain/yearAnalysis';

/** Name of the Edge Function (supabase/functions/generate-analysis). */
export const ANALYSIS_FUNCTION = 'generate-analysis';

/** Failure told by an HTTP status of the Edge Function: 401 not signed in, 429 daily limit, 500 storage, anything else = the AI side. */
export function failureOfStatus(status: number): AnalysisFailure {
  if (status === 401) return 'auth';
  if (status === 429) return 'limit';
  if (status === 500) return 'storage';
  return 'ai';
}

const isStringList = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === 'string');

/** Reads the analysis the function (or the table) gives; null when the shape is not the expected one. */
export function readAnalysis(row: unknown): YearAnalysis | null {
  if (typeof row !== 'object' || row === null) return null;
  const r = row as Record<string, unknown>;
  if (typeof r.year !== 'number' || typeof r.text !== 'string' || !isStringList(r.suggestions)) return null;
  if (typeof r.fingerprint !== 'string' || typeof r.generatedAt !== 'string' || typeof r.model !== 'string') return null;
  return { year: r.year, text: r.text, suggestions: r.suggestions, fingerprint: r.fingerprint, generatedAt: r.generatedAt, model: r.model };
}

/**
 * `AnalysisService` on Supabase: the cache is read from `yearly_analyses` (row level security: only the signed-in user's rows), and a generation
 * goes through the Edge Function, which holds the API key and the daily limit (spec 0058, RG10, RG11).
 */
export function createSupabaseAnalysis(client: SupabaseClient): AnalysisService {
  return {
    async load(year) {
      const { data, error } = await client.from('yearly_analyses').select('year, text, suggestions, fingerprint, generated_at, model').eq('year', year).maybeSingle();
      if (error) throw new AnalysisError('network');
      if (!data) return null;
      const analysis = readAnalysis({ ...data, generatedAt: data.generated_at });
      if (!analysis) throw new AnalysisError('storage');
      return analysis;
    },

    async generate(year, payload, fingerprint) {
      const { data, error } = await client.functions.invoke(ANALYSIS_FUNCTION, { body: { year, payload, fingerprint } });
      if (error) throw new AnalysisError(error instanceof FunctionsHttpError ? failureOfStatus((error.context as Response).status) : 'network');
      const analysis = readAnalysis((data as { analysis?: unknown } | null)?.analysis);
      if (!analysis) throw new AnalysisError('ai');
      return analysis;
    },
  };
}

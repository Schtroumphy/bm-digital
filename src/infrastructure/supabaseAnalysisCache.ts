import type { SupabaseClient } from '@supabase/supabase-js';
import { AnalysisError, type AnalysisCache } from '../application/ports';
import type { YearAnalysis } from '../domain/yearAnalysis';

const isStringList = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === 'string');

/** Reads a row of `yearly_analyses`; null when its shape is not the expected one. */
export function readAnalysis(row: unknown): YearAnalysis | null {
  if (typeof row !== 'object' || row === null) return null;
  const r = row as Record<string, unknown>;
  const sections = r.sections as { constats?: unknown; attention?: unknown } | null | undefined;
  if (typeof r.year !== 'number' || !isStringList(r.suggestions) || typeof sections !== 'object' || sections === null) return null;
  if (!isStringList(sections.constats) || !isStringList(sections.attention)) return null;
  if (typeof r.fingerprint !== 'string' || typeof r.generated_at !== 'string' || typeof r.model !== 'string') return null;
  return { year: r.year, sections: { findings: sections.constats, warnings: sections.attention }, suggestions: r.suggestions, fingerprint: r.fingerprint, generatedAt: r.generated_at, model: r.model };
}

/**
 * `AnalysisCache` on the `yearly_analyses` table (spec 0058, RG14). The browser reads and writes it directly; row level security limits every
 * request to the rows of the signed-in user (`user_id` is filled in by the database).
 */
export function createSupabaseAnalysisCache(client: SupabaseClient): AnalysisCache {
  return {
    async load(year) {
      const { data, error } = await client.from('yearly_analyses').select('year, sections, suggestions, fingerprint, generated_at, model').eq('year', year).maybeSingle();
      if (error) throw new AnalysisError('cache-read');
      if (!data) return null;
      const analysis = readAnalysis(data);
      if (!analysis) throw new AnalysisError('cache-read');
      return analysis;
    },

    async save(a) {
      const { error } = await client
        .from('yearly_analyses')
        .upsert({ year: a.year, sections: { constats: a.sections.findings, attention: a.sections.warnings }, suggestions: a.suggestions, fingerprint: a.fingerprint, generated_at: a.generatedAt, model: a.model });
      if (error) throw new AnalysisError('cache-write');
    },
  };
}

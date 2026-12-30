import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import type { YearAnalysis } from '../domain/yearAnalysis';
import { createSupabaseAnalysisCache, readAnalysis } from './supabaseAnalysisCache';

const analysis: YearAnalysis = { year: 2026, sections: { findings: ['c1', 'c2'], warnings: ['a1'] }, suggestions: ['a', 'b', 'c'], fingerprint: 'fp', generatedAt: '2026-03-15T10:00:00Z', model: 'm' };
const row = { year: 2026, sections: { constats: ['c1', 'c2'], attention: ['a1'] }, suggestions: ['a', 'b', 'c'], fingerprint: 'fp', generated_at: '2026-03-15T10:00:00Z', model: 'm' };

/** A simulated Supabase client: one read and one write on `yearly_analyses`. */
function client(opts: { read?: { data: unknown; error?: unknown }; write?: { error: unknown } } = {}) {
  const upsert = vi.fn(async () => ({ error: null, ...opts.write }));
  const eq = vi.fn(() => ({ maybeSingle: async () => ({ data: null, error: null, ...opts.read }) }));
  const from = vi.fn(() => ({ select: () => ({ eq }), upsert }));
  return { cache: createSupabaseAnalysisCache({ from } as unknown as SupabaseClient), from, eq, upsert };
}

describe('lecture d’une ligne', () => {
  it('forme valide', () => expect(readAnalysis(row)).toEqual(analysis));
  it.each([null, {}, { ...row, suggestions: 'x' }, { ...row, year: '2026' }, { ...row, sections: null }, { ...row, sections: { constats: ['c1'] } }, { ...row, sections: { constats: 'x', attention: [] } }])('forme invalide %j : null', r => expect(readAnalysis(r)).toBeNull());
});

describe('cache (RG14)', () => {
  it('lit la ligne de l’année', async () => {
    const c = client({ read: { data: row } });
    expect(await c.cache.load(2026)).toEqual(analysis);
    expect(c.from).toHaveBeenCalledWith('yearly_analyses');
    expect(c.eq).toHaveBeenCalledWith('year', 2026);
  });

  it('aucune ligne : null', async () => {
    expect(await client().cache.load(2026)).toBeNull();
  });

  it('erreur de lecture ou ligne malformée : cache-read', async () => {
    await expect(client({ read: { data: null, error: { message: 'x' } } }).cache.load(2026)).rejects.toMatchObject({ code: 'cache-read' });
    await expect(client({ read: { data: { year: 1 } } }).cache.load(2026)).rejects.toMatchObject({ code: 'cache-read' });
  });

  it('écrit (ou remplace) la ligne, sans user_id : la base le remplit', async () => {
    const c = client();
    await c.cache.save(analysis);
    expect(c.upsert).toHaveBeenCalledWith(row);
  });

  it('écriture refusée : cache-write', async () => {
    await expect(client({ write: { error: { message: 'rls' } } }).cache.save(analysis)).rejects.toMatchObject({ code: 'cache-write' });
  });
});

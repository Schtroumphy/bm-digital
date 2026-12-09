import { FunctionsFetchError, FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { AnalysisError } from '../application/ports';
import { createSupabaseAnalysis, failureOfStatus, readAnalysis } from './supabaseAnalysis';

const row = { year: 2026, text: 'Texte', suggestions: ['a', 'b', 'c'], fingerprint: 'fp', generatedAt: '2026-03-15T10:00:00Z', model: 'm' };
const payload = { year: 2026, provisional: false, months: [], totals: null, wealth: { start: null, end: null, change: null, changePct: null }, topCategories: [], envelopes: [], goals: [], highlights: { bestMonth: null, worstMonth: null, biggestExpense: null, drifts: [], overruns: [] } };

/** A simulated Supabase client: the table read and the function call. */
function client(opts: { table?: { data: unknown; error?: unknown }; invoke?: () => Promise<{ data: unknown; error: unknown }> }) {
  const invoke = vi.fn(opts.invoke ?? (async () => ({ data: { analysis: row }, error: null })));
  const c = {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null, ...opts.table }) }) }) }),
    functions: { invoke },
  };
  return { service: createSupabaseAnalysis(c as unknown as SupabaseClient), invoke };
}

describe('statut HTTP de la fonction', () => {
  it.each([[401, 'auth'], [429, 'limit'], [500, 'storage'], [502, 'ai'], [400, 'ai']] as const)('%i : %s', (status, code) => {
    expect(failureOfStatus(status)).toBe(code);
  });
});

describe('lecture d’une analyse', () => {
  it('forme valide', () => expect(readAnalysis(row)).toEqual(row));
  it.each([null, {}, { ...row, suggestions: 'x' }, { ...row, year: '2026' }])('forme invalide %j : null', r => expect(readAnalysis(r)).toBeNull());
});

describe('cache', () => {
  it('lit la ligne de la table, sans appeler la fonction', async () => {
    const { service, invoke } = client({ table: { data: { year: 2026, text: 'Texte', suggestions: ['a', 'b', 'c'], fingerprint: 'fp', generated_at: '2026-03-15T10:00:00Z', model: 'm' } } });
    expect(await service.load(2026)).toEqual(row);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('aucune ligne : null ; erreur de lecture : erreur réseau', async () => {
    expect(await client({}).service.load(2026)).toBeNull();
    await expect(client({ table: { data: null, error: { message: 'x' } } }).service.load(2026)).rejects.toMatchObject({ code: 'network' });
  });
});

describe('génération', () => {
  it('appelle la fonction avec l’année, la charge et l’empreinte', async () => {
    const { service, invoke } = client({});
    expect(await service.generate(2026, payload, 'fp')).toEqual(row);
    expect(invoke).toHaveBeenCalledWith('generate-analysis', { body: { year: 2026, payload, fingerprint: 'fp' } });
  });

  it('limite atteinte (429) : AnalysisError limit', async () => {
    const error = new FunctionsHttpError(new Response('{}', { status: 429 }));
    await expect(client({ invoke: async () => ({ data: null, error }) }).service.generate(2026, payload, 'fp')).rejects.toEqual(new AnalysisError('limit'));
  });

  it('réseau coupé : AnalysisError network', async () => {
    const error = new FunctionsFetchError(new TypeError('Failed to fetch'));
    await expect(client({ invoke: async () => ({ data: null, error }) }).service.generate(2026, payload, 'fp')).rejects.toMatchObject({ code: 'network' });
  });

  it('réponse mal formée : AnalysisError ai', async () => {
    await expect(client({ invoke: async () => ({ data: { analysis: { year: 1 } }, error: null }) }).service.generate(2026, payload, 'fp')).rejects.toMatchObject({ code: 'ai' });
  });
});

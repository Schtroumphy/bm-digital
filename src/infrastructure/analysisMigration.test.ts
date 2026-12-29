import { describe, expect, it } from 'vitest';
import type { Tables } from '../domain/database.types';

// The SQL files, read as text (Vite feature: no file-system access needed).
const files = import.meta.glob('../../supabase/migrations/20261209*.sql', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const sql = (name: string) => Object.entries(files).find(([path]) => path.endsWith(name))?.[1] ?? '';

describe('schéma de yearly_analyses (CA18 undecies)', () => {
  const original = sql('20261209120000_yearly_analyses.sql');
  const fix = sql('20261209130000_yearly_analyses_sections.sql');
  const code = (text: string) => text.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');

  it('la migration d’origine (appliquée le 2026-12-09) crée la table avec `text` et `suggestions`, et ne connaît pas `sections`', () => {
    expect(code(original)).toContain('create table yearly_analyses');
    expect(code(original)).toMatch(/\btext text not null/);
    expect(code(original)).toContain('suggestions jsonb not null');
    expect(code(original)).not.toContain('sections');
  });

  it('la migration corrective ajoute `sections` (jsonb objet, not null) et supprime `text`, sans toucher `suggestions`', () => {
    const c = code(fix);
    expect(c).toMatch(/add column sections jsonb not null check \(jsonb_typeof\(sections\) = 'object'\)/);
    expect(c).toMatch(/drop column text/);
    expect(c).not.toContain('suggestions');
    expect(c).not.toMatch(/drop table|delete from/);
  });

  it('les types de la base suivent : `sections` existe, `text` n’existe plus, `suggestions` reste', () => {
    const row: Tables<'yearly_analyses'> = { year: 2026, sections: { constats: [], attention: [] }, suggestions: [], fingerprint: 'f', generated_at: 'd', model: 'm', user_id: 'u' };
    expect(Object.keys(row).sort()).toEqual(['fingerprint', 'generated_at', 'model', 'sections', 'suggestions', 'user_id', 'year']);
    // @ts-expect-error `text` is no longer a column.
    const withText: Tables<'yearly_analyses'> = { ...row, text: 'x' };
    expect(withText).toBeDefined();
  });
});

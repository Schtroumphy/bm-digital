import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Ledger } from '../../domain/ledger';
import { seedData } from '../../domain/seed';
import type { BudgetData, YearExtra } from '../../domain/types';
import { ClosingScreen } from '../screens/Closing';

/*
 * What the closing screen shows about the additions outside the budget (spec 0065). Static render, no browser: the clicks are tested in
 * YearExtrasSection.interactions.test.tsx.
 */

// The screen only reads the store and the edited cell: fake ones are enough for a static render.
const store = vi.hoisted(() => ({ data: null as unknown, ledger: null as unknown, update: () => undefined }));
vi.mock('../state/store', () => ({ useStore: () => store, newId: () => 'new' }));
vi.mock('../state/ui', () => ({ useUi: () => ({ editing: null, setEditing: () => undefined, openMenu: () => undefined }) }));

const extra = (id: string, year: number, amount: number): YearExtra => ({ id, year, label: `ajout ${id}`, amount, payMode: 'especes' });

function html(extras: YearExtra[], { year = 2026, closed = false } = {}) {
  const data: BudgetData = { ...seedData(), yearExtras: extras };
  if (closed) data.closes[year] = { closed: true, overrides: {} };
  Object.assign(store, { data, ledger: new Ledger(data) });
  return renderToStaticMarkup(<ClosingScreen year={year} />);
}
const sidePanel = (markup: string) => markup.slice(markup.indexOf('close-side'));

describe('section « Ajouts hors budget » de la clôture (spec 0065)', () => {
  it('CA11 : décembre non créé, ni section ni totaux', () => {
    const m = html([extra('a', 2026, 100)], { year: 2027 });
    expect(m).toContain('n’est pas encore dans l’application');
    for (const text of ['Ajouts hors budget', 'Reporté', 'Total avec les ajouts']) expect(m).not.toContain(text);
  });

  it('RG5 : aucun type présélectionné, « Ajouter » inactif', () => {
    const m = html([]);
    expect(m.match(/aria-pressed="false"/g)).toHaveLength(2);
    expect(m).not.toContain('aria-pressed="true"');
    expect(m).not.toContain('chip is-on');
    expect(m).toMatch(/<button type="submit"[^>]*disabled=""[^>]*>Ajouter<\/button>/);
  });

  it('RG11 : sans ajout ni reporté, le panneau latéral n’en dit rien', () => {
    const side = sidePanel(html([]));
    for (const text of ['Ajouts hors budget', 'Reporté', 'Total avec les ajouts']) expect(side).not.toContain(text);
  });

  it('RG11 : « Reporté » absent quand il vaut 0, présent sinon', () => {
    const current = sidePanel(html([extra('a', 2026, 100)]));
    expect(current).toContain('Ajouts hors budget');
    expect(current).toContain('Total avec les ajouts');
    expect(current).not.toContain('Reporté');
    const carried = sidePanel(html([extra('old', 2025, 50)]));
    for (const text of ['Ajouts hors budget', 'Reporté', 'Total avec les ajouts']) expect(carried).toContain(text);
  });

  it('RG14 : année clôturée, liste en lecture seule, sans formulaire ni suppression', () => {
    const open = html([extra('a', 2026, 100)]);
    expect(open).toContain('<form');
    expect(open).toContain('aria-label="Supprimer « ajout a »"');
    const closed = html([extra('a', 2026, 100)], { closed: true });
    expect(closed).toContain('ajout a');
    expect(closed).not.toContain('<form');
    expect(closed).not.toContain('aria-label="Supprimer');
    // The label, the amount and the type chip cannot be clicked.
    expect(closed).toMatch(/<div class="extra-label ellipsis"[^>]*data-disabled="true"/);
    expect(closed).toMatch(/<button type="button" class="chip is-small" disabled=""/);
  });
});

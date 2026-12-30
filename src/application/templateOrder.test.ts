import { describe, expect, it } from 'vitest';
import { applyTemplate } from './actions';
import { moveTemplateLine, templateLineZone } from './template';
import { blockTotals, templateSummary } from '../domain/budget';
import { seedData } from '../domain/seed';
import type { BudgetData, TemplateLine } from '../domain/types';

const keys = (d: BudgetData, block: string) => d.template.lines.filter(l => l.block === block).map(l => l.key);
const zoneKeys = (d: BudgetData, key: string) => templateLineZone(d, key).map(l => l.key);
const byKey = (lines: TemplateLine[]) => [...lines].sort((a, b) => a.key.localeCompare(b.key));

/** Adds an account out of the budget and pays the given model lines from it. */
function putOffBudget(d: BudgetData, lineKeys: string[]) {
  d.accounts.push({ id: 'acc-off', name: 'Swile', hue: 200, isDefault: false, openingBalance: 0, openingMonth: '2026-10', inBudget: false, archived: false });
  for (const k of lineKeys) d.template.lines.find(l => l.key === k)!.accountId = 'acc-off';
}

/** Turns the given savings lines into transfers between accounts: paid by another account than the main one, towards an account. */
function makeTransfers(d: BudgetData, lineKeys: string[]) {
  putOffBudget(d, lineKeys);
  for (const k of lineKeys) d.template.lines.find(l => l.key === k)!.linkedAccountId = 'acc-main';
}

describe('réordonner les lignes du modèle (spec 0060)', () => {
  it('CA1 : place une ligne en première position, les autres blocs sont inchangés', () => {
    const d = seedData();
    const others = d.template.lines.filter(l => l.block !== 'fix');
    expect(moveTemplateLine(d, 'f-fb', 0)).toBe(true);
    expect(keys(d, 'fix')).toEqual(['f-fb', 'f-cj', 'f-nf', 'f-tan', 'f-sp', 'f-sa']);
    expect(d.template.lines.filter(l => l.block !== 'fix')).toEqual(others);
  });

  it('CA2 : refuse une position hors de la section de la ligne', () => {
    const d = seedData();
    const before = structuredClone(d);
    expect(zoneKeys(d, 'e-la')).toEqual(['e-la', 'e-ld']);
    expect(moveTemplateLine(d, 'e-la', 2)).toBe(false);
    expect(d).toEqual(before);
  });

  it('CA3 : dans « Hors budget », seul l’ordre des lignes de la même section change', () => {
    const d = seedData();
    makeTransfers(d, ['e-la', 'e-ld', 'e-vc', 'e-ly']);
    const before = keys(d, 'epa');
    expect(zoneKeys(d, 'e-ld')).toEqual(['e-la', 'e-ld']);
    expect(zoneKeys(d, 'e-ly')).toEqual(['e-ly', 'e-vc']);
    // La ligne restée dans le budget est seule dans sa zone.
    expect(zoneKeys(d, 'e-vm')).toEqual(['e-vm']);
    expect(moveTemplateLine(d, 'e-ld', 0)).toBe(true);
    expect(keys(d, 'epa')).toEqual(before.map(k => (k === 'e-la' ? 'e-ld' : k === 'e-ld' ? 'e-la' : k)));
    // Les deux lignes de la section ne sont pas voisines : la ligne du budget entre elles garde sa place.
    expect(moveTemplateLine(d, 'e-vc', 0)).toBe(true);
    expect(keys(d, 'epa')).toEqual(['e-ld', 'e-la', 'e-vc', 'e-vm', 'e-ly']);
  });

  it('CA3 : une ligne « Hors budget » ne se mélange pas avec les lignes variables du budget', () => {
    const d = seedData();
    putOffBudget(d, ['v-sn', 'v-sw']);
    expect(zoneKeys(d, 'v-sn')).toEqual(['v-sn', 'v-sw']);
    expect(moveTemplateLine(d, 'v-sw', 0)).toBe(true);
    expect(keys(d, 'var')).toEqual(['v-ali', 'v-loi', 'v-sw', 'v-de', 'v-ca', 'v-sn']);
    expect(moveTemplateLine(d, 'v-ali', 4)).toBe(false);
  });

  it('CA3 : hors des variables, épargnes et investissements, un compte hors budget ne sépare pas la zone', () => {
    const d = seedData();
    putOffBudget(d, ['f-fb']);
    expect(zoneKeys(d, 'f-fb')).toEqual(keys(d, 'fix'));
  });

  it('CA4 : un transfert entre comptes se déplace parmi les lignes « Hors budget » de sa section', () => {
    const d = seedData();
    makeTransfers(d, ['e-la', 'e-ld']);
    expect(zoneKeys(d, 'e-ld')).toEqual(['e-la', 'e-ld']);
    expect(moveTemplateLine(d, 'e-ld', 0)).toBe(true);
    expect(keys(d, 'epa').slice(0, 2)).toEqual(['e-ld', 'e-la']);
  });

  it('CA5 : les mois déjà créés sont inchangés', () => {
    const d = seedData();
    const months = structuredClone(d.months);
    expect(moveTemplateLine(d, 'f-fb', 0)).toBe(true);
    expect(d.months).toEqual(months);
  });

  it('CA6 : un mois créé avec le modèle suit son ordre', () => {
    const d = seedData();
    expect(moveTemplateLine(d, 'f-fb', 0)).toBe(true);
    expect(applyTemplate(d, '2027-01')).toBe(true);
    expect(d.months['2027-01'].lines.map(l => l.key)).toEqual(d.template.lines.map(l => l.key));
  });

  it('CA7 : seul l’ordre change, lignes, enveloppes et totaux sont identiques', () => {
    const d = seedData();
    const before = structuredClone(d.template);
    const summary = templateSummary(d);
    const total = (lines: TemplateLine[]) => blockTotals(lines.filter(l => l.block === 'fix').map(l => ({ ...l, actual: null })), 'fix');
    const fixTotal = total(d.template.lines);
    expect(moveTemplateLine(d, 'f-fb', 0)).toBe(true);
    expect(byKey(d.template.lines)).toEqual(byKey(before.lines));
    expect(d.template.envAlloc).toEqual(before.envAlloc);
    expect(templateSummary(d)).toEqual(summary);
    expect(total(d.template.lines)).toEqual(fixTotal);
  });

  it('CA8 : ligne inconnue ou position hors limites : refus sans effet', () => {
    const d = seedData();
    const before = structuredClone(d);
    expect(templateLineZone(d, 'nope')).toEqual([]);
    expect(moveTemplateLine(d, 'nope', 0)).toBe(false);
    expect(moveTemplateLine(d, 'f-fb', 6)).toBe(false);
    expect(moveTemplateLine(d, 'f-fb', -1)).toBe(false);
    expect(moveTemplateLine(d, 'f-cj', 0)).toBe(false);
    expect(d).toEqual(before);
  });

  it('RG11 : le déplacement reste possible quand des mois et des années sont clôturés', () => {
    const d = seedData();
    d.months['2026-12'].closed = true;
    d.closes[2026] = { closed: true, overrides: {} };
    expect(moveTemplateLine(d, 'f-fb', 0)).toBe(true);
  });
});

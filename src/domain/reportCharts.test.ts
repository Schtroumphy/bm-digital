import { describe, expect, it } from 'vitest';
import { defaultBankAccounts, newEnvelopeAccount } from './bank';
import { emptyData } from './empty';
import { money } from './format';
import { Ledger } from './ledger';
import { overrunCalendar, wealthChart } from './reportCharts';
import type { BlockKey, BudgetData, Line } from './types';
import { yearReport } from './yearReport';

const TODAY = '2026-03-15';
const ln = (key: string, block: BlockKey, budget: number, extra: Partial<Line> = {}): Line => ({ key, block, section: 'Général', name: key, budget, actual: null, ...extra });

/** Budget started in 2025-01; 2025 and January to March 2026 initialized (March = current month). */
function base(months: string[] = [...Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, '0')}`), '2026-01', '2026-02', '2026-03']): BudgetData {
  const d = emptyData();
  d.firstMonth = '2025-01';
  d.accounts = defaultBankAccounts('2025-01');
  d.envelopes = [{ id: 'san', name: 'Santé', hue: 90, openingCash: 0, accountId: 'acc-san' }];
  d.accounts.push(newEnvelopeAccount('acc-san', 'san', 'Santé', 90, 0, '2025-01'));
  for (const m of months) {
    d.months[m] = { initialized: true, lines: [ln('sal', 'rev', 3000, { actual: 3000 }), ln('cou', 'var', 300, { actual: 200 }), ln('lt', 'epa', 100, { name: 'Épargne' })], alloc: { san: 100 }, transfersDone: {} };
  }
  return d;
}
const report = (d: BudgetData, year = 2026, today = TODAY) => yearReport(d, new Ledger(d, today.slice(0, 7)), year, today);
const line = (d: BudgetData, month: string, key: string) => d.months[month].lines.find(l => l.key === key)!;

describe('courbe du patrimoine (G1, G2)', () => {
  it('G1 : du 1er janvier à la dernière date connue, départ et arrivée étiquetés', () => {
    const d = base();
    d.statements['2025-12'] = { lt: 40000 };
    d.statements['2026-03'] = { lt: 45000 };
    const c = wealthChart(report(d));
    expect(c.state).toBe('line');
    expect(c.points[0]).toEqual({ date: '2026-01-01', amount: 40000, dateLabel: '01 janv.' });
    expect(c.points[c.points.length - 1]).toEqual({ date: TODAY, amount: 45000, dateLabel: '15 mars' });
    // January 1st, then the end of January, February and the current month.
    expect(c.points.map(p => p.date)).toEqual(['2026-01-01', '2026-01-31', '2026-02-28', TODAY]);
    expect(c.startNotice).toBeNull();
    expect(c.summary).toBe(`Patrimoine de ${money(40000)} au 1er janvier à ${money(45000)} au 15 mars.`);
    expect(c.range!.min).toBeLessThan(40000);
    expect(c.range!.max).toBeGreaterThan(45000);
  });

  it('les points du graphique sont ceux des chiffres du patrimoine (départ, arrivée)', () => {
    const d = base();
    d.statements['2025-12'] = { lt: 40000 };
    d.statements['2026-03'] = { lt: 45000 };
    const r = report(d);
    expect(r.wealth.points[0].amount).toBe(r.wealth.start);
    expect(r.wealth.points[r.wealth.points.length - 1].amount).toBe(r.wealth.end);
  });

  it('une année passée finit au dernier jour de son dernier mois connu', () => {
    const c = wealthChart(report(base(), 2025));
    expect(c.points[c.points.length - 1].date).toBe('2025-12-31');
  });

  it('G2 : 1er janvier inconnu, la courbe démarre au premier point connu et l’indique', () => {
    const d = base();
    d.statements['2025-01'] = { lt: 500 };
    d.statements['2025-02'] = { lt: 900 };
    const c = wealthChart(report(d, 2025));
    expect(c.state).toBe('line');
    expect(c.points[0].date).toBe('2025-01-31');
    expect(c.startNotice).toBe('Départ au 31 janv. : 1er janvier non disponible');
    expect(c.summary).toContain(c.startNotice!);
  });

  it('G2 : un seul point connu, un repère sans ligne', () => {
    const c = wealthChart(report(base(['2025-03']), 2025, '2025-03-20'));
    expect(c.state).toBe('single');
    expect(c.points).toHaveLength(1);
    expect(c.summary).toContain('un seul point connu');
  });

  it('G2 : aucun point, état vide', () => {
    const c = wealthChart(report(base([]), 2026));
    expect(c).toMatchObject({ state: 'empty', points: [], range: null, startNotice: null, summary: 'Évolution du patrimoine non disponible.' });
  });

  it('un patrimoine qui ne bouge pas se dessine quand même (étendue non nulle)', () => {
    const c = wealthChart(report(base(), 2026));
    expect(c.range!.max).toBeGreaterThan(c.range!.min);
  });
});

describe('calendrier des dépassements (G3, G4)', () => {
  /** January: overrun; February: within; March: best month, within. */
  function calendarData() {
    const d = base();
    line(d, '2026-01', 'cou').actual = 450; // spending above the 300 budget, balance 2 550
    line(d, '2026-02', 'cou').actual = 250; // balance 2 750
    line(d, '2026-03', 'cou').actual = 100; // balance 2 900
    return d;
  }

  it('G3 : 12 pastilles, états corrects, meilleur et pire mois repérés', () => {
    const cal = overrunCalendar(report(calendarData()));
    expect(cal.cells).toHaveLength(12);
    const [jan, feb, mar, apr] = cal.cells;
    expect([jan.state, feb.state, mar.state, apr.state]).toEqual(['over', 'within', 'within', 'none']);
    expect([jan.symbol, feb.symbol, mar.symbol, apr.symbol]).toEqual(['!', '✓', '✓', '–']);
    expect([jan.worst, jan.best, mar.best, mar.worst, feb.best, feb.worst]).toEqual([true, false, true, false, false, false]);
    expect(cal.overCount).toBe(1);
    expect(cal.withinCount).toBe(2);
    expect(jan.text).toBe('dépassement du budget, pire mois');
    expect(mar.text).toBe('dans le budget, meilleur mois');
    expect(apr.text).toBe('sans données');
  });

  it('un marqueur se cumule avec un dépassement', () => {
    const d = calendarData();
    line(d, '2026-03', 'cou').actual = 600; // March now over budget AND the worst month
    line(d, '2026-01', 'cou').actual = 100; // January best
    const [jan, , mar] = overrunCalendar(report(d)).cells;
    expect(mar).toMatchObject({ state: 'over', worst: true, symbol: '!' });
    expect(jan).toMatchObject({ state: 'within', best: true });
  });

  it('G4 : une année partielle laisse les mois non renseignés grisés, jamais en dépassement', () => {
    const d = base(['2026-01', '2026-02', '2026-03']);
    const cal = overrunCalendar(report(d));
    expect(cal.cells.slice(3).every(c => c.state === 'none' && c.symbol === '–')).toBe(true);
    expect(cal.cells.map(c => c.state).filter(s => s === 'over')).toEqual([]);
  });

  it('un mois futur déjà initialisé reste sans données', () => {
    const d = base();
    d.months['2026-04'] = { initialized: true, lines: [ln('cou', 'var', 100, { actual: 900 })], alloc: {}, transfersDone: {} };
    expect(overrunCalendar(report(d)).cells[3].state).toBe('none');
  });

  it('aucun mois renseigné : résumé dédié', () => {
    const cal = overrunCalendar(report(base([])));
    expect(cal.cells.every(c => c.state === 'none')).toBe(true);
    expect(cal.summary).toBe('Calendrier des dépassements : aucun mois renseigné.');
  });

  it('le résumé et les libellés des 12 mois sont en français', () => {
    const cal = overrunCalendar(report(calendarData()));
    expect(cal.summary).toBe('Calendrier des dépassements : 1 mois en dépassement, 2 dans le budget, 9 sans données.');
    expect(cal.cells.map(c => c.label).slice(0, 3)).toEqual(['janv.', 'févr.', 'mars']);
    expect(cal.cells[7].name).toBe('août');
  });
});

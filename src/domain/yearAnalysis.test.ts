import { describe, expect, it } from 'vitest';
import { defaultBankAccounts } from './bank';
import { emptyData } from './empty';
import { Ledger } from './ledger';
import type { BudgetData, Line } from './types';
import { analysisPayload, analysisStatus, fingerprintOf, type YearAnalysis } from './yearAnalysis';
import { yearReport } from './yearReport';

const TODAY = '2026-03-15';
const ln = (key: string, block: Line['block'], budget: number, extra: Partial<Line> = {}): Line => ({ key, block, section: 'Général', name: key, budget, actual: null, ...extra });

/** Three months of 2026 with a named account, a bank label, a category, an envelope and a goal: everything the AI must not (or may) see. */
function data(): BudgetData {
  const d = emptyData();
  d.firstMonth = '2026-01';
  d.accounts = defaultBankAccounts('2026-01');
  d.accounts[0].name = 'Compte Joint Dupont';
  d.categories = [{ id: 'c-sante', name: 'Santé', hue: 10 }];
  d.envelopes = [{ id: 'vac', name: 'Vacances', hue: 40, openingCash: 0, accountId: 'acc-vac', emoji: '🏖️' }];
  for (const m of ['2026-01', '2026-02', '2026-03']) {
    d.months[m] = { initialized: true, lines: [ln('sal', 'rev', 3000, { actual: 2800 }), ln('cou', 'var', 300, { actual: 2450 })], alloc: { vac: 100 }, transfersDone: {} };
  }
  d.transactions = [{ id: 't-secret-42', month: '2026-02', day: 12, label: 'CB CLINIQUE DU PARC 4521', amount: 1200, type: 'var', target: 'cou', categoryId: 'c-sante' }];
  d.goals = [{ id: 'g-secret', year: 2026, kind: 'rate', name: 'Taux d’épargne', target: 10, position: 0 }];
  return d;
}
const payload = (d: BudgetData, today = TODAY) => analysisPayload(yearReport(d, new Ledger(d, today.slice(0, 7)), 2026, today));

describe('charge envoyée à l’IA (CA15)', () => {
  it('ni écriture brute, ni libellé bancaire, ni nom de compte, ni identifiant', () => {
    const text = JSON.stringify(payload(data()));
    for (const secret of ['CLINIQUE', '4521', 'Compte Joint', 'Dupont', 't-secret-42', 'g-secret', 'c-sante', 'acc-vac', 'transactions']) expect(text).not.toContain(secret);
  });

  it('mais les intitulés de catégories et d’enveloppes et les montants exacts', () => {
    const p = payload(data());
    expect(p.highlights.biggestExpense).toEqual({ amount: 1200, category: 'Santé', date: '2026-02-12' });
    expect(p.topCategories[0]).toMatchObject({ name: 'Santé', actual: 1200 });
    expect(p.envelopes[0].name).toBe('🏖️ Vacances');
    expect(p.months[0]).toEqual({ month: '2026-01', income: 2800, expenses: 2450, balance: 350, savingsRate: 12.5 });
    expect(p.goals[0].name).toBe('Taux d’épargne');
  });

  it('seuls les mois chiffrés sont envoyés', () => {
    expect(payload(data()).months.map(m => m.month)).toEqual(['2026-01', '2026-02', '2026-03']);
  });
});

describe('empreinte et analyse obsolète (CA20)', () => {
  const stored = (fingerprint: string): YearAnalysis => ({ year: 2026, text: 't', suggestions: ['a', 'b', 'c'], fingerprint, generatedAt: '2026-03-15T10:00:00Z', model: 'm' });

  it('données inchangées : même empreinte, analyse à jour', () => {
    const fp = fingerprintOf(payload(data()));
    expect(fingerprintOf(payload(data()))).toBe(fp);
    expect(analysisStatus(stored(fp), fp)).toBe('fresh');
  });

  it('le passage des jours ne rend pas l’analyse obsolète', () => {
    expect(fingerprintOf(payload(data(), '2026-03-16'))).toBe(fingerprintOf(payload(data(), '2026-03-15')));
  });

  it('une donnée modifiée change l’empreinte : analyse obsolète', () => {
    const fp = fingerprintOf(payload(data()));
    const d = data();
    d.months['2026-02'].lines[0].actual = 2801;
    const now = fingerprintOf(payload(d));
    expect(now).not.toBe(fp);
    expect(analysisStatus(stored(fp), now)).toBe('obsolete');
  });

  it('sans analyse : absente', () => {
    expect(analysisStatus(null, 'x')).toBe('none');
  });
});

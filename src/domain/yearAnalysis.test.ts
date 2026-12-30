import { describe, expect, it } from 'vitest';
import { defaultBankAccounts } from './bank';
import { emptyData } from './empty';
import { Ledger } from './ledger';
import type { BudgetData, Line } from './types';
import { analysisPayload, analysisStatus, fingerprintOf, parseAnalysisReply, type AnalysisPayload, type YearAnalysis } from './yearAnalysis';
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
  const stored = (fingerprint: string): YearAnalysis => ({ year: 2026, sections: { findings: ['a', 'b'], warnings: [] }, suggestions: ['a', 'b', 'c'], fingerprint, generatedAt: '2026-03-15T10:00:00Z', model: 'm' });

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

describe('couverture des données (RG19, CA18 nonies, CA18 decies)', () => {
  /** 2026 with only September to December filled in, read on 8 December. */
  function partial(): BudgetData {
    const d = data();
    d.firstMonth = '2026-09';
    d.months = {};
    for (const m of ['2026-09', '2026-10', '2026-11', '2026-12']) d.months[m] = { initialized: true, lines: [ln('sal', 'rev', 3000, { actual: 2800 })], alloc: {}, transfersDone: {} };
    return d;
  }
  const partialPayload = () => payload(partial(), '2026-12-08');

  it('année partielle : mois renseignés, premier et dernier mois, nombre, provisoire, aucune année précédente', () => {
    expect(partialPayload().coverage).toEqual({
      months: ['2026-09', '2026-10', '2026-11', '2026-12'],
      firstMonth: '2026-09',
      lastMonth: '2026-12',
      count: 4,
      partialYear: true,
      provisional: true,
      noPreviousYear: true,
    });
  });

  it('une année complète n’est pas partielle', () => {
    const d = partial();
    for (let i = 1; i <= 8; i++) d.months[`2026-0${i}`] = { initialized: true, lines: [], alloc: {}, transfersDone: {} };
    expect(payload(d, '2026-12-08').coverage).toMatchObject({ count: 12, partialYear: false, firstMonth: '2026-01' });
  });

  it('une année précédente qui a des données : noPreviousYear faux', () => {
    const d = partial();
    d.months['2025-12'] = { initialized: true, lines: [], alloc: {}, transfersDone: {} };
    expect(payload(d, '2026-12-08').coverage.noPreviousYear).toBe(false);
  });

  it('aucun mois renseigné : couverture vide', () => {
    expect(payload(data(), '2026-03-15').coverage.firstMonth).toBe('2026-01');
    const d = data();
    d.months = {};
    expect(payload(d).coverage).toMatchObject({ months: [], firstMonth: null, lastMonth: null, count: 0, partialYear: true });
  });

  it('deux bilans qui ne diffèrent que par la couverture ont des empreintes différentes', () => {
    const p = partialPayload();
    const variants: AnalysisPayload[] = [
      { ...p, coverage: { ...p.coverage, partialYear: false } },
      { ...p, coverage: { ...p.coverage, noPreviousYear: false } },
      { ...p, coverage: { ...p.coverage, provisional: false } },
      { ...p, coverage: { ...p.coverage, firstMonth: '2026-08' } },
    ];
    for (const v of variants) expect(fingerprintOf(v)).not.toBe(fingerprintOf(p));
  });
});

describe('lecture de la réponse du modèle (RG13, RG21, CA18 bis)', () => {
  const good = { constats: ['c1', 'c2'], attention: ['a1'], pistes: ['p1', 'p2', 'p3'] };
  const parse = (o: unknown) => parseAnalysisReply(JSON.stringify(o));
  const problem = (o: unknown) => {
    const r = parse(o);
    return r.ok ? null : r.problem;
  };

  it('réponse conforme : trois rubriques', () => {
    expect(parse(good)).toEqual({ ok: true, content: { findings: ['c1', 'c2'], warnings: ['a1'], suggestions: ['p1', 'p2', 'p3'] } });
  });

  it('3 et 5 pistes acceptées, 7 pistes tronquées aux 5 premières', () => {
    expect(parse({ ...good, pistes: ['1', '2', '3', '4', '5'] })).toMatchObject({ ok: true });
    const r = parse({ ...good, pistes: ['1', '2', '3', '4', '5', '6', '7'] });
    expect(r.ok && r.content.suggestions).toEqual(['1', '2', '3', '4', '5']);
  });

  it('trop de constats ou de points d’attention : tronqués', () => {
    const r = parse({ constats: ['1', '2', '3', '4', '5', '6'], attention: ['1', '2', '3', '4', '5'], pistes: ['p1', 'p2', 'p3'] });
    expect(r.ok && [r.content.findings.length, r.content.warnings.length]).toEqual([5, 4]);
  });

  it('puces sous forme d’objet à un seul champ : texte extrait', () => {
    const r = parse({ constats: [{ texte: 'c1' }, 'c2'], attention: [], pistes: [{ texte: ' p1 ' }, { piste: 'p2' }, 'p3'] });
    expect(r.ok && r.content.suggestions).toEqual(['p1', 'p2', 'p3']);
    expect(r.ok && r.content.findings[0]).toBe('c1');
  });

  it('attention absente : acceptée et vide ; clés supplémentaires ignorées ; espaces supprimés', () => {
    const r = parse({ constats: [' c1 ', 'c2'], pistes: ['p1', 'p2', 'p3'], autre: 1 });
    expect(r).toEqual({ ok: true, content: { findings: ['c1', 'c2'], warnings: [], suggestions: ['p1', 'p2', 'p3'] } });
  });

  it.each([
    ['JSON illisible', 'pas du json', 'JSON'],
    ['pas un objet', '[1]', 'objet'],
    ['pistes absente', { constats: ['c1', 'c2'] }, 'pistes'],
    ['constats absente', { pistes: ['p1', 'p2', 'p3'] }, 'constats'],
    ['2 pistes', { ...good, pistes: ['p1', 'p2'] }, 'pistes'],
    ['1 constat', { ...good, constats: ['c1'] }, 'constats'],
    ['puce vide', { ...good, constats: ['c1', '  '] }, 'vide'],
    ['puce non textuelle', { ...good, constats: ['c1', 3] }, 'pas du texte'],
    ['puce objet à plusieurs champs', { ...good, constats: ['c1', { a: 'x', b: 'y' }] }, 'plusieurs champs'],
    ['puce de plus de 200 caractères', { ...good, attention: ['x'.repeat(201)] }, '200'],
    ['puce avec retour à la ligne', { ...good, constats: ['c1', 'a\nb'] }, 'retour à la ligne'],
    ['rubrique qui n’est pas une liste', { ...good, attention: 'x' }, 'attention'],
    ['piste reprise dans les constats', { ...good, constats: ['c1', ' P1 '] }, 'piste'],
  ])('%s : refusée avec la raison', (_label, input, word) => {
    const r = typeof input === 'string' ? parseAnalysisReply(input) : parse(input);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.problem).toContain(word);
  });

  it('une puce de 200 caractères est acceptée, jamais coupée', () => {
    const long = 'x'.repeat(200);
    const r = parse({ ...good, constats: [long, 'c2'] });
    expect(r.ok && r.content.findings[0]).toBe(long);
    expect(problem({ ...good, constats: [long + 'y', 'c2'] })).not.toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { defaultBankAccounts } from '../domain/bank';
import { dashboardView } from '../domain/dashboard';
import { emptyData } from '../domain/empty';
import { parseMonth } from '../domain/format';
import { emergencyState, goalView, summaryGoals, type EmergencyState } from '../domain/goals';
import { Ledger } from '../domain/ledger';
import { markEmergencyGoal, MIGRATED_GOAL_IDS } from '../domain/migrate';
import type { BlockKey, BudgetData, Goal, Line } from '../domain/types';
import { createGoal, deleteGoal, emergencyDraft, setEmergencyGoal } from './goals';
import { loadBudget } from './loadBudget';
import type { BudgetRepository } from './ports';

/* Spec 0062 : objectif « Fonds de secours » et indicateur du Budget. Date du jour : 30/12/2026. */

const TODAY = '2026-12';

const ln = (key: string, block: BlockKey, budget: number): Line => ({ key, block, section: '', name: key, budget, actual: budget });
const amount = (g: Partial<Goal> & Pick<Goal, 'id' | 'year'>): Goal => ({ kind: 'amount', name: g.id, target: 20000, accounts: ['livret', 'ldd'], position: 0, ...g });

/** Novembre et décembre 2026 commencés, aucun mois 2027. Deux comptes d'épargne qui totalisent 12 400 € fin décembre. */
function data(): BudgetData {
  const d = emptyData();
  d.firstMonth = '2026-11';
  d.accounts = defaultBankAccounts('2026-11');
  const lines = [ln('sal', 'rev', 30000), ln('livret', 'epa', 4000), ln('ldd', 'epa', 2200)];
  for (const m of ['2026-11', '2026-12']) d.months[m] = { initialized: true, lines: lines.map(l => ({ ...l })), alloc: {}, transfersDone: {} };
  d.template.lines = lines.map(({ actual: _a, ...l }) => l);
  d.goals = [
    amount({ id: 'voyage-26', year: 2026, position: 0, target: 3000 }),
    amount({ id: 'secours-26', year: 2026, position: 1, name: 'Matelas', emergency: true, due: '2026-12-31' }),
    { id: 'taux-26', year: 2026, kind: 'rate', name: 'Taux 2026', target: 10, position: 2 },
  ];
  return d;
}

const ledger = (d: BudgetData) => new Ledger(d, TODAY);
const state = (d: BudgetData, year: number) => emergencyState(d, ledger(d), year, TODAY);
const found = (s: EmergencyState) => {
  if (s.kind !== 'goal') throw new Error('fonds de secours attendu');
  return s.view;
};
const marked = (d: BudgetData) => (d.goals ?? []).filter(g => g.emergency === true).map(g => g.id);
const add2027 = (d: BudgetData) => {
  d.goals!.push(
    amount({ id: 'autre-27', year: 2027, position: 3 }),
    amount({ id: 'secours-27', year: 2027, position: 4, target: 25000, emergency: true }),
    { id: 'taux-27', year: 2027, kind: 'rate', name: 'Taux 2027', target: 25, position: 5 },
  );
  return d;
};

describe('indicateur (RG5)', () => {
  it('CA1 : montre le fonds de secours, même placé après un autre objectif « Montant sur comptes »', () => {
    expect(found(state(data(), 2026)).id).toBe('secours-26');
  });

  it('CA2 : sans objectif marqué, aucun autre ne le remplace', () => {
    const d = data();
    delete d.goals![1].emergency;
    expect(state(d, 2026).kind).toBe('missing');
  });
});

describe('marque (RG1, RG3)', () => {
  it('CA3 : la marque se déplace dans la même année seulement, sans autre changement', () => {
    const d = add2027(data());
    const before = { ...d.goals!.find(g => g.id === 'secours-27')! };
    expect(setEmergencyGoal(d, 'autre-27', TODAY)).toBe(true);
    expect(marked(d)).toEqual(['secours-26', 'autre-27']);
    expect(d.goals!.find(g => g.id === 'secours-27')).toEqual({ ...before, emergency: false });
  });

  it('CA4 : refusé sur une année passée ou un autre type d’objectif', () => {
    const d = data();
    d.goals!.push(amount({ id: 'vieux', year: 2025, position: 9 }));
    const before = structuredClone(d);
    expect(setEmergencyGoal(d, 'vieux', TODAY)).toBe(false);
    expect(setEmergencyGoal(d, 'taux-26', TODAY)).toBe(false);
    expect(setEmergencyGoal(d, 'inconnu', TODAY)).toBe(false);
    expect(d).toEqual(before);
  });

  it('la case du formulaire crée un objectif marqué et retire la marque au précédent (RG3, RG14)', () => {
    const d = add2027(data());
    const draft = { ...emergencyDraft(d, 2027), name: 'Nouveau', target: '1000', accounts: ['livret'] };
    expect(createGoal(d, 2027, draft, 'neuf', TODAY)).toBeNull();
    expect(marked(d)).toEqual(['secours-26', 'neuf']);
  });

  it('la marque est ignorée pour un autre type', () => {
    const d = data();
    expect(createGoal(d, 2026, { kind: 'rate', name: 'Taux', target: '10', accounts: [], scope: null, due: '', emergency: true }, 'r', TODAY)).toBeNull();
    expect(marked(d)).toEqual(['secours-26']);
  });
});

describe('objectif migré (RG4)', () => {
  const migrated = () => {
    const d = data();
    d.goals = [amount({ id: MIGRATED_GOAL_IDS.emergency, year: 2026 }), amount({ id: 'autre', year: 2026, position: 1 })];
    d.settings.goalsMigrated = true;
    return d;
  };
  const memory = (initial: BudgetData) => {
    let stored = structuredClone(initial);
    const repository: BudgetRepository = { load: async () => structuredClone(stored), save: async d => void (stored = structuredClone(d)) };
    return { repository, get: () => stored, set: (d: BudgetData) => (stored = d) };
  };

  it('CA5 : marqué au chargement et enregistré ; la marque déplacée n’est pas remise', async () => {
    const m = memory(migrated());
    const first = await loadBudget(m.repository, emptyData);
    expect(marked(first.data)).toEqual([MIGRATED_GOAL_IDS.emergency]);
    expect(marked(m.get())).toEqual([MIGRATED_GOAL_IDS.emergency]);
    const moved = structuredClone(m.get());
    setEmergencyGoal(moved, 'autre', TODAY);
    m.set(moved);
    expect(marked((await loadBudget(m.repository, emptyData)).data)).toEqual(['autre']);
  });

  it('CA5 : l’objectif supprimé n’est pas recréé', async () => {
    const d = markEmergencyGoal(migrated());
    deleteGoal(d, MIGRATED_GOAL_IDS.emergency, TODAY);
    const loaded = await loadBudget(memory(d).repository, emptyData);
    expect(loaded.data.goals!.map(g => g.id)).toEqual(['autre']);
    expect(marked(loaded.data)).toEqual([]);
  });

  it('ne prend pas la marque à un autre objectif de la même année, et ne modifie pas l’entrée', () => {
    const d = migrated();
    d.goals![1].emergency = true;
    expect(markEmergencyGoal(d)).toBe(d);
    const fresh = migrated();
    markEmergencyGoal(fresh);
    expect(marked(fresh)).toEqual([]);
  });
});

describe('année du mois affiché (RG6, RG7)', () => {
  it('CA6 : janvier 2027 montre les objectifs 2027, décembre 2026 ceux de 2026', () => {
    const d = add2027(data());
    for (const [month, fund, goals] of [['2027-01', 'secours-27', ['autre-27', 'secours-27', 'taux-27']], ['2026-12', 'secours-26', ['voyage-26', 'secours-26', 'taux-26']]] as const) {
      const year = parseMonth(month).year;
      expect(found(state(d, year)).id).toBe(fund);
      expect(summaryGoals(d, ledger(d), year, TODAY).map(v => v.id)).toEqual(goals);
    }
  });

  it('CA7 : tableau de bord en janvier 2027 : encart, objectifs et cible d’épargne de 2027, patrimoine inchangé', () => {
    const d = add2027(data());
    d.months['2027-01'] = { ...structuredClone(d.months['2026-12']) };
    const view = (month: string) => dashboardView(d, ledger(d), month, '2026-12-30');
    const next = view('2027-01');
    const now = view('2026-12');
    expect(found(next.emergency).id).toBe('secours-27');
    expect(next.goalsYear).toBe(2027);
    expect(next.goals.map(g => g.id)).toEqual(['autre-27', 'secours-27', 'taux-27']);
    expect(next.kpis!.savingsRateTarget).toBe(25);
    expect(now.kpis!.savingsRateTarget).toBe(10);
    expect(next.wealth).toEqual(now.wealth);
  });
});

describe('année suivante sans mois commencé (RG8)', () => {
  it('CA8 : le fonds de secours 2027 montre le solde actuel, 12 400 €', () => {
    const d = add2027(data());
    const v = found(state(d, 2027));
    expect(v.current).toBe(12400);
    expect(v.accounts.map(a => a.balance)).toEqual([8000, 4400]);
    expect(v.pct).toBeCloseTo(49.6);
    expect(v.series.every(x => x === null)).toBe(true);
  });

  it('vaut pour tout objectif « Montant sur comptes » de l’année suivante, pas au-delà', () => {
    const d = add2027(data());
    d.goals!.push(amount({ id: 'loin', year: 2028 }));
    const value = (id: string) => goalView(d, ledger(d), d.goals!.find(g => g.id === id)!, TODAY).current;
    expect([value('autre-27'), value('loin')]).toEqual([12400, 0]);
  });

  it('un mois préparé d’avance n’est pas « commencé »', () => {
    const d = add2027(data());
    d.months['2027-01'] = { ...structuredClone(d.months['2026-12']) };
    expect(found(state(d, 2027)).current).toBe(12400);
  });
});

describe('création et suppression (RG9, RG12, RG15, RG16)', () => {
  it('CA9 : au-delà de l’année suivante, ni objectif ni création', () => {
    expect(state(data(), 2028).kind).toBe('none');
  });

  it('CA12 : sans fonds de secours 2027, la création est proposée et rien n’est écrit', () => {
    const d = data();
    const before = structuredClone(d);
    expect(state(d, 2027).kind).toBe('missing');
    emergencyDraft(d, 2027);
    expect(d).toEqual(before);
  });

  it('CA16 : supprimé, il est à nouveau proposé', () => {
    const d = add2027(data());
    expect(deleteGoal(d, 'secours-27', TODAY)).toBe(true);
    expect(state(d, 2027).kind).toBe('missing');
  });

  it('CA17 : année passée sans fonds de secours : ni proposé ni accepté', () => {
    const d = data();
    expect(state(d, 2025).kind).toBe('none');
    const draft = { ...emergencyDraft(d, 2025), target: '1000', accounts: ['livret'] };
    expect(createGoal(d, 2025, draft, 'x', TODAY)).not.toBeNull();
    expect(d.goals).toHaveLength(3);
  });

  it('RG16 : année passée avec fonds de secours : affiché', () => {
    const d = data();
    d.goals!.push(amount({ id: 'secours-25', year: 2025, emergency: true }));
    expect(found(state(d, 2025)).id).toBe('secours-25');
  });
});

describe('préremplissage (RG13)', () => {
  it('CA13 : nom, cible, comptes repris, échéance décalée d’un an', () => {
    expect(emergencyDraft(data(), 2027)).toEqual({ kind: 'amount', scope: null, emergency: true, name: 'Matelas', target: '20000', accounts: ['livret', 'ldd'], due: '2027-12-31' });
  });

  it('CA13 : une échéance postérieure à N-1 est inchangée, une échéance absente reste vide', () => {
    const d = data();
    d.goals![1].due = '2028-06-30';
    expect(emergencyDraft(d, 2027).due).toBe('2028-06-30');
    delete d.goals![1].due;
    expect(emergencyDraft(d, 2027).due).toBe('');
  });

  it('le 29 février devient le 28 ; un compte disparu n’est pas repris', () => {
    const d = data();
    d.goals![1] = { ...d.goals![1], year: 2028, due: '2028-02-29', accounts: ['livret', 'disparu'] };
    expect(emergencyDraft(d, 2029)).toMatchObject({ due: '2029-02-28', accounts: ['livret'] });
  });

  it('CA14 : sans fonds de secours l’année précédente, seul le nom est rempli', () => {
    expect(emergencyDraft(data(), 2028)).toEqual({ kind: 'amount', scope: null, emergency: true, name: 'Fonds de secours', target: '', accounts: [], due: '' });
  });
});

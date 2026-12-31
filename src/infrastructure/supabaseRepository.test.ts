import { describe, expect, it } from 'vitest';
import { completeData } from '../application/budgetRepository.contract';
import { emptyData } from '../domain/empty';
import { migrateLineStatements } from '../domain/migrate';
import { createMemoryRemote } from './memoryRemote';
import { createSupabaseRepository } from './supabaseRepository';
import { fromRows, toRows } from './supabaseRows';
import { emptyRows, TABLE_ORDER } from './supabaseSchema';

const writes = (calls: string[]) => calls.filter(c => !c.startsWith('select:'));

describe('conversion domaine ↔ lignes', () => {
  it('redonne le même BudgetData (CA7)', () => {
    const data = completeData();
    expect(fromRows(withUser(toRows(data)))).toEqual(data);
  });

  it('spec 0028 : l’affectation d’une opération se convertit dans les deux sens (colonne assigned_account_id)', () => {
    const data = completeData();
    data.transactions[0] = { ...data.transactions[0], assignedAccountId: 'acc-sav' };
    const rows = toRows(data);
    expect(rows.transactions[0].assigned_account_id).toBe('acc-sav');
    expect(rows.transactions[1].assigned_account_id).toBeNull();
    const back = fromRows(withUser(rows))!;
    expect(back.transactions[0].assignedAccountId).toBe('acc-sav');
    expect(back.transactions[1]).not.toHaveProperty('assignedAccountId');
  });

  it('spec 0031 : le marquage « hors budget » se convertit dans les deux sens (colonne off_budget)', () => {
    const data = completeData();
    data.transactions[0] = { ...data.transactions[0], offBudget: true };
    const rows = toRows(data);
    expect(rows.transactions[0].off_budget).toBe(true);
    expect(rows.transactions[1].off_budget).toBeNull();
    const back = fromRows(withUser(rows))!;
    expect(back.transactions[0].offBudget).toBe(true);
    expect(back.transactions[1]).not.toHaveProperty('offBudget');
  });

  it('spec 0037 : la part en espèces d’une enveloppe vit dans sa ligne d’allocation (colonne cash_part), et une part sans allocation garde une ligne à 0', () => {
    const data = completeData();
    const env = data.envelopes[0].id;
    const dec = data.months['2026-12'];
    dec.alloc[env] = 100;
    dec.cashPart = { [env]: 40 };
    const rows = toRows(data);
    expect(rows.envelope_allocations.find(r => r.month === '2026-12' && r.envelope_id === env)).toMatchObject({ amount: 100, cash_part: 40 });
    expect(fromRows(withUser(rows))).toEqual(data);
    dec.alloc[env] = 0;
    expect(fromRows(withUser(toRows(data)))).toEqual(data);
    delete dec.cashPart;
    expect(toRows(data).envelope_allocations.find(r => r.month === '2026-12' && r.envelope_id === env)!.cash_part).toBeNull();
  });

  it('conserve firstMonth: null (CA8)', () => {
    expect(fromRows(withUser(toRows(emptyData())))?.firstMonth).toBeNull();
  });

  it('renvoie null sans ligne settings (CA9)', () => {
    expect(fromRows(withUser(emptyRows()))).toBeNull();
  });

  it('ne produit aucune clé absente du schéma : chaque ligne porte sa clé primaire', () => {
    const rows = toRows(completeData());
    expect(rows.settings).toHaveLength(1);
    expect(rows.budget_lines.every(r => r.month && r.key)).toBe(true);
    expect(rows.line_checks.length).toBeGreaterThan(0);
    expect(rows.adjustments).toHaveLength(2);
  });

  it('notes du mois : une ligne par note avec sa position, restituées dans l’ordre, absentes sans note (spec 0027, CA10)', () => {
    const d = completeData();
    const rows = toRows(d);
    expect(rows.month_notes.map(r => [r.month, r.id, r.position])).toEqual([['2026-12', 'n1', 0], ['2026-12', 'n2', 1], ['2027-03', 'n3', 0]]);
    const back = fromRows(withUser(rows))!;
    expect(back.months['2026-12'].notes).toEqual(d.months['2026-12'].notes);
    expect(back.months['2027-03'].notes).toEqual([{ id: 'n3', text: 'Préparer le mois', done: false }]);
    expect('notes' in back.months['2026-11']).toBe(false);
  });

  it('simulations : une ligne par simulation et par ligne, avec leur position, restituées dans l’ordre (spec 0034, CA10)', () => {
    const d = completeData();
    const rows = toRows(d);
    expect(rows.simulations.map(r => [r.id, r.position])).toEqual([['sim2', 0], ['sim1', 1]]);
    expect(rows.simulation_rows.map(r => [r.simulation_id, r.id, r.position])).toEqual([['sim2', 'sr1', 0], ['sim2', 'sr2', 1], ['sim2', 'sr3', 2]]);
    expect(fromRows(withUser(rows))!.simulations).toEqual(d.simulations);
  });
});

function withUser(rows: ReturnType<typeof toRows>) {
  return Object.fromEntries(TABLE_ORDER.map(t => [t, rows[t].map(r => ({ user_id: 'u1', ...r }))])) as unknown as Parameters<typeof fromRows>[0];
}

describe('spec 0041 : relevés de ligne convertis (account_statements / account_balances)', () => {
  it('la conversion déplace le relevé vers account_balances et supprime la ligne account_statements : rien n’est relu en double', async () => {
    const remote = createMemoryRemote();
    const repo = createSupabaseRepository(remote);
    const month = '2026-12';
    const data = completeData();
    data.firstMonth = month;
    data.statements = { [month]: { livret: 800 } };
    delete data.months[month].accountBalances;
    await repo.save(data);
    expect(toRows(data).account_statements).toHaveLength(1);
    const converted = migrateLineStatements({ ...data, months: { ...data.months, [month]: { ...data.months[month], initialized: true, lines: [{ key: 'livret', block: 'epa', section: '', name: 'Livret', budget: 0, actual: null, linkedAccountId: data.accounts[0].id }] } } }, '2027-01-10').data;
    expect(converted.statements[month]).toBeUndefined();
    remote.calls.length = 0;
    await repo.save(converted);
    expect(remote.calls).toContain('remove:account_statements');
    const reloaded = (await createSupabaseRepository(remote).load())!;
    expect(reloaded.statements[month]).toBeUndefined();
    expect(reloaded.months[month].accountBalances).toEqual({ [data.accounts[0].id]: { amount: 800, on: '2026-12-31' } });
    expect(reloaded).toEqual(converted);
  });
});

describe('SupabaseRepository : écriture par diff', () => {
  async function synced() {
    const remote = createMemoryRemote();
    const repo = createSupabaseRepository(remote);
    const data = completeData();
    await repo.save(data);
    remote.calls.length = 0;
    return { remote, repo, data };
  }

  it('un rang libéré puis repris dans la même sauvegarde passe (suppressions avant upserts)', async () => {
    const { remote, repo, data } = await synced();
    const old = data.transactions.find(t => t.id === 't-imp')!;
    data.transactions = data.transactions.filter(t => t.id !== 't-imp');
    data.transactions.push({ ...old, id: 't-imp2' });
    await repo.save(data);
    const reloaded = await createSupabaseRepository(remote).load();
    expect(reloaded!.transactions.filter(t => t.fingerprint === old.fingerprint).map(t => t.id)).toEqual(['t-imp2']);
  });

  it('un conflit réel sur (compte d’import, empreinte, rang) fait échouer la sauvegarde', async () => {
    const { repo, data } = await synced();
    const old = data.transactions.find(t => t.id === 't-imp')!;
    data.transactions.push({ ...old, id: 't-copy' });
    await expect(repo.save(data)).rejects.toThrow(/unique/);
  });

  it('load renvoie null pour un compte sans donnée (CA9)', async () => {
    expect(await createSupabaseRepository(createMemoryRemote()).load()).toBeNull();
  });

  it('n’envoie rien quand rien n’a changé (CA10)', async () => {
    const { remote, repo, data } = await synced();
    await repo.save(structuredClone(data));
    expect(writes(remote.calls)).toEqual([]);
  });

  it('après un rechargement, n’envoie rien non plus', async () => {
    const { remote, data } = await synced();
    const repo = createSupabaseRepository(remote);
    await repo.load();
    remote.calls.length = 0;
    await repo.save(structuredClone(data));
    expect(writes(remote.calls)).toEqual([]);
  });

  it('n’envoie que la table de la ligne modifiée (CA10)', async () => {
    const { remote, repo, data } = await synced();
    const next = structuredClone(data);
    next.months['2026-12'].lines[0].budget += 1;
    await repo.save(next);
    expect(writes(remote.calls)).toEqual(['upsert:budget_lines']);
  });

  it('supprime en base une ligne, une enveloppe et une transaction supprimées (CA11)', async () => {
    const { remote, repo, data } = await synced();
    const lines = remote.count('budget_lines');
    const txs = remote.count('transactions');
    const envs = remote.count('envelopes');
    const next = structuredClone(data);
    next.months['2026-12'].lines.pop();
    next.transactions.pop();
    delete next.template.envAlloc[next.envelopes.pop()!.id];
    await repo.save(next);
    expect(remote.count('budget_lines')).toBe(lines - 1);
    expect(remote.count('transactions')).toBe(txs - 1);
    expect(remote.count('envelopes')).toBe(envs - 1);
    expect(await repo.load()).toEqual(next);
  });

  it('supprime avant d’écrire, les enfants avant les parents', async () => {
    const { remote, repo, data } = await synced();
    const next = structuredClone(data);
    delete next.months['2026-11'];
    await repo.save(next);
    const removes = writes(remote.calls).filter(c => c.startsWith('remove:'));
    expect(removes.indexOf('remove:budget_lines')).toBeLessThan(removes.indexOf('remove:months'));
    expect(writes(remote.calls).findIndex(c => c.startsWith('upsert:'))).toBe(-1);
  });

  it('un échec rejette, puis une nouvelle sauvegarde envoie tout ce qui manque (CA12)', async () => {
    const { remote, repo, data } = await synced();
    const next = structuredClone(data);
    next.months['2026-12'].lines[0].budget += 1;
    next.transactions.pop();
    remote.failing = true;
    await expect(repo.save(next)).rejects.toThrow();
    remote.failing = false;
    remote.calls.length = 0;
    await repo.save(next);
    expect(writes(remote.calls)).toEqual(['remove:transactions', 'upsert:budget_lines']);
    expect(await createSupabaseRepository(remote).load()).toEqual(next);
  });

  it('un échec de lecture rejette au lieu de renvoyer null (RG7)', async () => {
    const remote = createMemoryRemote();
    remote.failing = true;
    await expect(createSupabaseRepository(remote).load()).rejects.toThrow();
  });

  it('une sauvegarde avant tout chargement part de l’état réel de la base', async () => {
    const { remote, data } = await synced();
    const fresh = createSupabaseRepository(remote);
    await fresh.save(structuredClone(data));
    expect(writes(remote.calls)).toEqual([]);
  });
});

describe('emoji d’une enveloppe (spec 0056)', () => {
  it('CA6 : l’emoji se convertit dans les deux sens, et son absence reste absente', () => {
    const data = completeData();
    data.envelopes[0] = { ...data.envelopes[0], emoji: '🛒' };
    const rows = toRows(data);
    expect(rows.envelopes[0].emoji).toBe('🛒');
    expect(rows.envelopes[1].emoji).toBeNull();
    const back = fromRows(withUser(rows))!;
    expect(back.envelopes[0].emoji).toBe('🛒');
    expect(back.envelopes[1]).not.toHaveProperty('emoji');
  });

  it('CA7 : des données sans emoji restent identiques après conversion', () => {
    const data = completeData();
    expect(data.envelopes.some(e => 'emoji' in e)).toBe(false);
    expect(fromRows(withUser(toRows(data)))).toEqual(data);
  });
});

describe('catégories de dépenses (spec 0046)', () => {
  it('la liste, la catégorie d’une dépense et celle d’une règle se convertissent dans les deux sens', () => {
    const data = completeData();
    const rows = toRows(data);
    expect(rows.categories).toEqual([{ id: 'cat-ali', name: 'Alimentation', hue: 28, emoji: null, parent_id: null, position: 0 }, { id: 'cat-log', name: 'Logement', hue: 165, emoji: null, parent_id: null, position: 1 }]);
    expect(rows.settings[0].categories_initialized).toBe(true);
    expect(rows.transactions.find(t => t.id === 't-cat')!.category_id).toBe('cat-ali');
    expect(rows.transactions[0].category_id).toBeNull();
    expect(rows.import_rules[0].category_id).toBe('cat-ali');
    const back = fromRows(withUser(rows))!;
    expect(back.categories).toEqual(data.categories);
    expect(back.transactions.find(t => t.id === 't-cat')!.categoryId).toBe('cat-ali');
    expect(back.transactions[0]).not.toHaveProperty('categoryId');
    expect(back.importRules![1]).not.toHaveProperty('categoryId');
  });

  it('spec 0068, CA8 : le rattachement est enregistré et rechargé, puis retiré', async () => {
    const remote = createMemoryRemote();
    const repo = createSupabaseRepository(remote);
    const data = completeData();
    data.categories![1] = { ...data.categories![1], parentId: 'cat-ali' };
    await repo.save(data);
    expect((await createSupabaseRepository(remote).load())?.categories).toEqual(data.categories);
    const detached = structuredClone(data);
    delete detached.categories![1].parentId;
    await repo.save(detached);
    expect((await createSupabaseRepository(remote).load())?.categories![1]).not.toHaveProperty('parentId');
  });

  it('CA1 : une liste vidée (initialisée, sans ligne) revient vide ; une liste jamais créée reste absente', () => {
    const emptied = { ...completeData(), categories: [] };
    expect(fromRows(withUser(toRows(emptied)))!.categories).toEqual([]);
    const never = completeData();
    delete never.categories;
    expect(fromRows(withUser(toRows(never)))).not.toHaveProperty('categories');
  });

  it('le dépôt enregistre les catégories (diff) et les recharge', async () => {
    const remote = createMemoryRemote();
    const repo = createSupabaseRepository(remote);
    const data = completeData();
    await repo.save(data);
    const changed = structuredClone(data);
    changed.categories = [changed.categories![0]];
    await repo.save({ ...changed, transactions: changed.transactions.filter(t => t.id !== 't-cat') });
    const loaded = await createSupabaseRepository(remote).load();
    expect(loaded?.categories).toEqual([data.categories![0]]);
  });
});

describe('budgets par catégorie (spec 0054)', () => {
  it('se convertissent dans les deux sens ; un budget de 0 est conservé', () => {
    const data = completeData();
    const rows = toRows(data);
    expect(rows.category_budgets).toEqual([
      { category_id: 'cat-ali', month: '2026-12', amount: 400 },
      { category_id: 'cat-log', month: '2026-12', amount: 0 },
    ]);
    expect(fromRows(withUser(rows))!.categoryBudgets).toEqual(data.categoryBudgets);
  });

  it('CA8 : des données sans le champ se chargent, sans budget', () => {
    const data = completeData();
    delete data.categoryBudgets;
    expect(toRows(data).category_budgets).toEqual([]);
    expect(fromRows(withUser(toRows(data)))).not.toHaveProperty('categoryBudgets');
  });

  it('le dépôt enregistre, modifie et supprime un budget (diff)', async () => {
    const remote = createMemoryRemote();
    const repo = createSupabaseRepository(remote);
    const data = completeData();
    await repo.save(data);
    const changed = structuredClone(data);
    changed.categoryBudgets = [{ categoryId: 'cat-ali', month: '2026-12', amount: 450 }];
    await repo.save(changed);
    expect((await createSupabaseRepository(remote).load())?.categoryBudgets).toEqual(changed.categoryBudgets);
    delete changed.categoryBudgets;
    await repo.save(changed);
    expect(await createSupabaseRepository(remote).load()).not.toHaveProperty('categoryBudgets');
  });
});

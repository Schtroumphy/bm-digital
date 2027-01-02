import { beforeEach, describe, expect, it } from 'vitest';
import { defaultBankAccounts } from '../domain/bank';
import { emptyData } from '../domain/empty';
import { seedData } from '../domain/seed';
import { moveLine } from './lineOrder';
import { moveTemplateLine, templateLineZone } from './template';
import type { BudgetData } from '../domain/types';
import type { BudgetRepository } from './ports';

/**
 * A budget that uses every part of the model: accounts of each kind, envelopes, a closed month, checks, statements,
 * adjustments (one cancelled), transfers to a bank account and to a saving line, a planning, year closes.
 */
export function completeData(): BudgetData {
  const d = seedData();
  d.accounts = [
    ...d.accounts,
    { id: 'acc-sav', name: 'Livret A', hue: 142.5, isDefault: false, openingBalance: 1200.5, openingMonth: '2026-10', inBudget: true, archived: false, kind: 'epargne', openingConfirmed: true },
    { id: 'acc-inv', name: 'PEA', hue: 30, isDefault: false, openingBalance: 0, openingMonth: '2026-10', inBudget: false, archived: true, kind: 'invest' },
    { id: 'acc-swile', name: 'Swile', hue: 200, isDefault: false, openingBalance: 20, openingMonth: '2026-10', inBudget: false, archived: false },
    { id: 'acc-old', name: 'Ancien compte', hue: 10, isDefault: false, openingBalance: 5, openingMonth: '2026-10', inBudget: true, archived: false },
  ];
  d.months['2026-11'].closed = true;
  // Spec 0025 : lignes d'« Investir » choisies et échéances des objectifs.
  d.settings = { ...d.settings, investAccounts: ['l-ep'], emergencyDue: '2027-12-31', investDue: '2028-06-30' };
  // Spec 0032 : un objectif de chaque type, le marqueur de migration posé.
  d.settings.goalsMigrated = true;
  // Spec 0039 : début du budget et fin de période d'un mois (dates fixes).
  d.settings.startDate = '2026-09-29';
  d.months['2026-11'].endDate = '2026-11-28';
  d.goals = [
    { id: 'g1', year: 2026, kind: 'amount', name: 'Fonds de secours', target: 22950.5, accounts: ['e-la', 'e-ld'], due: '2027-12-31', emergency: true, position: 0 },
    { id: 'g2', year: 2026, kind: 'rate', name: 'Taux d’épargne', target: 60, position: 1 },
    { id: 'g3', year: 2027, kind: 'cap', name: 'Restaurants', target: 1200, scope: { kind: 'line', key: 'resto' }, position: 2 },
    { id: 'g4', year: 2027, kind: 'cap', name: 'Sorties', target: 900, scope: { kind: 'section', block: 'var', section: 'Sorties' }, position: 3 },
    { id: 'g5', year: 2027, kind: 'saved', name: 'Épargné 2027', target: 8000, accounts: ['l-ep'], position: 4 },
    // Spec 0063 : marque passée à un autre objectif (false), à distinguer de « jamais marqué » (absent).
    { id: 'g6', year: 2027, kind: 'amount', name: 'Ancien matelas', target: 5000, accounts: ['l-ep'], emergency: false, position: 5 },
  ];
  const dec = d.months['2026-12'];
  dec.lines[0] = { ...dec.lines[0], accountId: 'acc-sav', payMode: 'especes', linkedAccountId: 'acc-inv', dueDay: 5, execMode: 'prelevement' };
  d.template.lines[0] = { ...d.template.lines[0], accountId: 'acc-sav', payMode: 'virtuel', linkedAccountId: 'acc-inv', dueDay: 28, execMode: 'informatif' };
  dec.checks = { [dec.lines[0].key]: { doneOn: '2026-12-03' }, 'env:sante': { doneOn: '2026-12-01', accountId: 'acc-main' } };
  // Spec 0027 : notes du mois (une faite), et une note sur un mois non initialisé.
  dec.notes = [{ id: 'n1', text: 'Appeler la banque', done: false }, { id: 'n2', text: 'Relire le contrat', done: true }];
  d.months['2027-03'] = { initialized: false, lines: [], alloc: {}, transfersDone: {}, notes: [{ id: 'n3', text: 'Préparer le mois', done: false }] };
  dec.accountBalances = { 'acc-main': { amount: 2345.67, on: '2026-12-15' } };
  dec.transfersDone = { bou: true, ce: false };
  d.transactions[0] = { ...d.transactions[0], accountId: 'acc-sav' };
  d.transfers = [
    { id: 't-bank', name: 'Vers livret', amount: 50, fromAccountId: 'acc-main', to: { kind: 'bank', id: 'acc-sav' } },
    { id: 't-save', name: 'Vers ligne', amount: 20, fromAccountId: 'acc-main', to: { kind: 'saving', key: 'line-key' } },
    { id: 't-none', name: 'Informatif', amount: 0, fromAccountId: 'acc-cash' },
  ];
  d.adjustments = [
    { id: 'adj1', accountId: 'acc-main', date: '2026-12-15', amount: -12.34, label: 'écart constaté', createdOn: '2026-12-15' },
    { id: 'adj2', accountId: 'acc-main', date: '2026-11-30', amount: 5, label: 'écart constaté', createdOn: '2026-11-30', cancelledOn: '2026-12-02' },
  ];
  // Spec 0013 : transaction importée, mouvement entre comptes et règle mémorisée.
  d.transactions.push({ id: 't-imp', month: '2026-12', day: 3, label: 'Paiement par carte CARREFOUR', amount: 12.5, type: 'var', target: 'inconnu', accountId: 'acc-main', importAccountId: 'acc-main', fingerprint: '2026-12-03|12.50|paiement par carte carrefour', rank: 1, category: 'Alimentation', annotation: 'Réel = +50 €\nvirements compensés' });
  // Spec 0026 : dépense d'enveloppe payée en espèces, et espèces d'ouverture de l'enveloppe.
  d.transactions.push({ id: 't-esp', month: '2026-12', day: 6, label: 'Marché', amount: 8, type: 'env', target: d.envelopes[0].id, accountId: d.envelopes[0].accountId, payMode: 'especes' });
  d.envelopes[0].openingCash = 5;
  // Spec 0014 : dépense sur une ligne fixe et règle vers une ligne fixe.
  const fixLine = dec.lines.find(l => l.block === 'fix')!;
  d.transactions.push({ id: 't-fix', month: '2026-12', day: 5, label: 'Prélèvement', amount: 62, type: 'fix', target: fixLine.key, accountId: fixLine.accountId ?? 'acc-main' });
  // Spec 0015 : entrée sur une ligne de revenu, avec une date bancaire différente du mois de rattachement.
  const revLine = dec.lines.find(l => l.block === 'rev')!;
  d.transactions.push({ id: 't-rev', month: '2026-12', day: 1, label: 'Salaire', amount: 2480, type: 'rev', target: revLine.key, accountId: revLine.accountId ?? 'acc-main', bankDate: '2026-11-28' });
  // Entrée d'argent sur une enveloppe (spec 0036, CA13): sauvegardée puis rechargée à l'identique.
  d.transactions.push({ id: 't-envin', month: '2026-12', day: 9, label: 'Remboursement', amount: 40, type: 'envin', target: d.envelopes[0].id, accountId: d.envelopes[0].accountId, source: 'Garage', bankDate: '2026-12-09' });
  // Entrée d'argent sur un compte hors budget (spec 0042, CA12): sauvegardée puis rechargée à l'identique.
  d.transactions.push({ id: 't-accin', month: '2026-12', day: 10, label: 'Titres-restaurant', amount: 150, type: 'accin', target: 'acc-swile', accountId: 'acc-swile', source: 'Employeur', bankDate: '2026-12-10' });
  // Spec 0035 : dépense financée par l'épargne (payeur = compte d'épargne, cible = clé de la ligne epa) et règle mémorisée vers une ligne d'épargne.
  d.transactions.push({ id: 't-epd', month: '2026-12', day: 9, label: 'Billets avion', amount: 30, type: 'epd', target: 'line-key', accountId: 'acc-sav', importAccountId: 'acc-sav', fingerprint: '2026-12-09|30.00|billets avion', rank: 1, bankDate: '2026-12-09' });
  d.accountMovements = [{ id: 'm1', month: '2026-12', day: 8, label: 'Retrait au distributeur', amount: 40, fromAccountId: 'acc-main', toAccountId: 'acc-cash', importAccountId: 'acc-main', fingerprint: '2026-12-08|40.00|retrait', rank: 1, category: 'Retrait', annotation: 'Retrait pour le marché', bankDate: '2026-12-08', targets: [{ kind: 'env', id: 'e-vc' }] }];
  d.importAccountLinks = [
    { id: 'l1', accountName: 'Compte Courant (x1111)', connectionName: 'Banque Test', accountId: 'acc-main' },
    { id: 'l2', accountName: 'Livret A (x1234)', connectionName: 'Banque Test', accountId: null },
  ];
  d.importRules = [
    { id: 'r1', pattern: 'carrefour', nature: 'depense', target: { kind: 'var', key: 'courses' } },
    { id: 'r2', pattern: 'retrait', nature: 'retrait', target: { kind: 'account', id: 'acc-cash' } },
    { id: 'r-fix', pattern: 'edf', nature: 'depense', target: { kind: 'line', key: fixLine.key } },
    { id: 'r-sav', pattern: 'billets', nature: 'depense', target: { kind: 'savings', key: 'line-key' } },
    { id: 'r-rev', pattern: 'acme', nature: 'revenu', target: { kind: 'line', key: revLine.key } },
  ];
  // Spec 0046 : catégories (liste initialisée), une dépense catégorisée et une règle qui retient la catégorie.
  d.categories = [{ id: 'cat-ali', name: 'Alimentation', hue: 28 }, { id: 'cat-log', name: 'Logement', hue: 165 }];
  // Spec 0054 : budgets par catégorie (un mois, dont un budget de 0).
  d.categoryBudgets = [{ categoryId: 'cat-ali', month: '2026-12', amount: 400 }, { categoryId: 'cat-log', month: '2026-12', amount: 0 }];
  d.transactions.push({ id: 't-cat', month: '2026-12', day: 4, label: 'Courses', amount: 30, type: 'var', target: 'inconnu', accountId: 'acc-main', categoryId: 'cat-ali' });
  d.importRules[0] = { ...d.importRules[0], categoryId: 'cat-ali' };
  // Spec 0034 : deux simulations, la plus récente en tête, avec notes et lignes dans l'ordre (dont une ligne sans nom ni montant).
  d.simulations = [
    { id: 'sim2', name: 'Passage à 80 %', notes: 'Hypothèses :\n- loyer en hausse', rows: [
      { id: 'sr1', block: 'rev', name: 'Salaire', amount: '2 100,5' },
      { id: 'sr2', block: 'env', name: 'Vacances', amount: '150' },
      { id: 'sr3', block: 'fix', name: '', amount: '' },
    ] },
    { id: 'sim1', name: 'Vide', notes: '', rows: [] },
  ];
  return d;
}

/**
 * Contract every `BudgetRepository` must keep (Liskov): the application works the same with any of them.
 * `create` returns a new repository over the same storage each time it is called, like reopening the app.
 */
export function describeBudgetRepositoryContract(name: string, makeStorage: () => () => BudgetRepository) {
  describe(`contrat BudgetRepository : ${name}`, () => {
    let open: () => BudgetRepository;
    beforeEach(() => {
      open = makeStorage();
    });

    it('load renvoie null quand rien n’est enregistré', async () => {
      expect(await open().load()).toBeNull();
    });

    it('sauvegarder puis recharger redonne les mêmes données (modèle complet)', async () => {
      const data = completeData();
      await open().save(data);
      expect(await open().load()).toEqual(data);
    });

    it('conserve firstMonth: null', async () => {
      const data = emptyData();
      await open().save(data);
      const loaded = await open().load();
      expect(loaded).toEqual(data);
      expect(loaded?.firstMonth).toBeNull();
    });

    it('enregistre les modifications et les suppressions', async () => {
      const repo = open();
      const data = completeData();
      await repo.save(data);
      const changed = structuredClone(data);
      changed.months['2026-12'].lines.splice(1, 1);
      changed.months['2026-12'].lines[0].budget += 10;
      changed.transactions.pop();
      delete changed.template.envAlloc[changed.envelopes.pop()!.id];
      delete changed.months['2026-12'].checks;
      changed.accounts = defaultBankAccounts('2026-10');
      await repo.save(changed);
      expect(await repo.load()).toEqual(changed);
      expect(await open().load()).toEqual(changed);
    });

    it('spec 0055 : un simple changement d’ordre (mois, modèle, lignes de simulation) est enregistré puis restitué', async () => {
      const repo = open();
      const data = completeData();
      await repo.save(data);
      const swapped = structuredClone(data);
      const fix = swapped.months['2026-12'].lines.filter(l => l.block === 'fix');
      moveLine(swapped, '2026-12', fix[fix.length - 1].key, 0);
      swapped.template.lines.reverse();
      swapped.simulations![0].rows.reverse();
      expect(swapped.months['2026-12'].lines.map(l => l.key)).not.toEqual(data.months['2026-12'].lines.map(l => l.key));
      await repo.save(swapped);
      expect(await open().load()).toEqual(swapped);
    });

    it('spec 0061 : un modèle réordonné est enregistré puis restitué dans le même ordre', async () => {
      const repo = open();
      const data = completeData();
      await repo.save(data);
      const moved = structuredClone(data);
      const [first, second] = moved.template.lines;
      const zone = templateLineZone(moved, second.key);
      expect(zone.map(l => l.key)).toContain(first.key);
      expect(moveTemplateLine(moved, second.key, 0)).toBe(true);
      await repo.save(moved);
      expect((await open().load())?.template.lines).toEqual(moved.template.lines);
    });

    it('spec 0047 : l’annotation d’une transaction et d’un mouvement est conservée à l’identique (retours à la ligne compris), puis retirée', async () => {
      const repo = open();
      await repo.save(completeData());
      const loaded = (await repo.load())!;
      expect(loaded.transactions.find(t => t.id === 't-imp')!.annotation).toBe('Réel = +50 €\nvirements compensés');
      expect(loaded.accountMovements![0].annotation).toBe('Retrait pour le marché');
      // Spec 0051 : le détail des opérations n'existe plus, ni dans le modèle ni en base.
      expect([...loaded.transactions, ...loaded.accountMovements!].every(o => !('detail' in o))).toBe(true);
      // Les autres opérations n'ont pas d'annotation : elles n'en ont toujours pas.
      expect(loaded.transactions.filter(t => t.id !== 't-imp').every(t => !('annotation' in t))).toBe(true);
      const cleared = structuredClone(loaded);
      delete cleared.transactions.find(t => t.id === 't-imp')!.annotation;
      delete cleared.accountMovements![0].annotation;
      await repo.save(cleared);
      expect(await open().load()).toEqual(cleared);
    });

    it('spec 0028 : l’affectation d’une opération à un compte d’épargne est conservée, puis retirée', async () => {
      const repo = open();
      const data = completeData();
      data.transactions.find(t => t.id === 't-imp')!.assignedAccountId = 'acc-sav';
      await repo.save(data);
      const loaded = (await repo.load())!;
      expect(loaded.transactions.find(t => t.id === 't-imp')!.assignedAccountId).toBe('acc-sav');
      // Les autres opérations n'ont pas d'affectation : elles n'en ont toujours pas.
      expect(loaded.transactions.filter(t => t.id !== 't-imp').every(t => !('assignedAccountId' in t))).toBe(true);
      const cleared = structuredClone(loaded);
      delete cleared.transactions.find(t => t.id === 't-imp')!.assignedAccountId;
      await repo.save(cleared);
      expect(await open().load()).toEqual(cleared);
    });

    it('spec 0050 : l’association d’une opération à une ligne de transfert est conservée, puis retirée', async () => {
      const repo = open();
      const data = completeData();
      Object.assign(data.transactions.find(t => t.id === 't-imp')!, { assignedAccountId: 'acc-sav', transferLineKey: 'l-transfert' });
      await repo.save(data);
      const loaded = (await repo.load())!;
      expect(loaded.transactions.find(t => t.id === 't-imp')!.transferLineKey).toBe('l-transfert');
      expect(loaded.transactions.filter(t => t.id !== 't-imp').every(t => !('transferLineKey' in t))).toBe(true);
      const cleared = structuredClone(loaded);
      delete cleared.transactions.find(t => t.id === 't-imp')!.transferLineKey;
      await repo.save(cleared);
      expect(await open().load()).toEqual(cleared);
    });

    it('spec 0031 : le marquage « hors budget » d’une opération est conservé, puis retiré', async () => {
      const repo = open();
      const data = completeData();
      data.transactions.find(t => t.id === 't-imp')!.offBudget = true;
      await repo.save(data);
      const loaded = (await repo.load())!;
      expect(loaded.transactions.find(t => t.id === 't-imp')!.offBudget).toBe(true);
      expect(loaded.transactions.filter(t => t.id !== 't-imp').every(t => !('offBudget' in t))).toBe(true);
      const cleared = structuredClone(loaded);
      delete cleared.transactions.find(t => t.id === 't-imp')!.offBudget;
      await repo.save(cleared);
      expect(await open().load()).toEqual(cleared);
    });

    it('spec 0016 : un virement lié (deux traces), un crédit seul, un débit « vers enveloppes » et la source d’un revenu sont conservés', async () => {
      const repo = open();
      const data = completeData();
      data.accountMovements!.push(
        { id: 'm-lie', month: '2026-12', day: 28, label: 'Virement livret', amount: 300, fromAccountId: 'acc-main', toAccountId: 'acc-sav', importAccountId: 'acc-main', fingerprint: '2026-12-28|300.00|virement', rank: 1, bankDate: '2026-12-28', creditTrace: { importAccountId: 'acc-sav', fingerprint: '+2026-12-29|300.00|virement', rank: 1, bankDate: '2026-12-29' } },
        { id: 'm-credit', month: '2026-12', day: 22, label: 'Cagnotte', amount: 50, fromAccountId: 'enveloppes', toAccountId: 'acc-sav', bankDate: '2026-12-22', creditTrace: { importAccountId: 'acc-sav', fingerprint: '+2026-12-22|50.00|cagnotte', rank: 1, bankDate: '2026-12-22' } },
        { id: 'm-pool', month: '2026-12', day: 2, label: 'Lydia', amount: 300, fromAccountId: 'acc-main', toAccountId: 'enveloppes', importAccountId: 'acc-main', fingerprint: '2026-12-02|300.00|lydia', rank: 1, bankDate: '2026-12-02' },
      );
      data.transactions.push({ id: 't-src', month: '2026-12', day: 1, label: 'Salaire', amount: 2480, type: 'rev', target: 'r-sal', source: 'ACME' });
      await repo.save(data);
      const loaded = (await repo.load())!;
      expect(loaded.accountMovements!.find(m => m.id === 'm-lie')!.creditTrace).toEqual({ importAccountId: 'acc-sav', fingerprint: '+2026-12-29|300.00|virement', rank: 1, bankDate: '2026-12-29' });
      expect(loaded.accountMovements!.find(m => m.id === 'm-credit')).not.toHaveProperty('fingerprint');
      expect(loaded.accountMovements!.find(m => m.id === 'm-pool')!.toAccountId).toBe('enveloppes');
      expect(loaded.accountMovements!.find(m => m.id === 'm1')).not.toHaveProperty('creditTrace');
      expect(loaded.transactions.find(t => t.id === 't-src')!.source).toBe('ACME');
      expect(loaded).toEqual(data);
    });

    it('spec 0037 : la part en espèces d’une enveloppe et un retrait vers « Espèces » sont conservés (CA13)', async () => {
      const repo = open();
      const data = completeData();
      const dec = data.months['2026-12'];
      const env = data.envelopes[0].id;
      dec.alloc[env] = 100;
      dec.cashPart = { [env]: 40 };
      data.accountMovements!.push({ id: 'm-ret', month: '2026-12', day: 6, label: 'Retrait du mois', amount: 200, fromAccountId: 'acc-main', toAccountId: 'especes' });
      await repo.save(data);
      const loaded = (await repo.load())!;
      expect(loaded.months['2026-12'].cashPart).toEqual({ [env]: 40 });
      expect(loaded.accountMovements!.find(m => m.id === 'm-ret')).toMatchObject({ toAccountId: 'especes', amount: 200 });
      expect(loaded).toEqual(data);
      // Taking the part away leaves no trace.
      delete dec.cashPart;
      await repo.save(data);
      expect((await open().load())!.months['2026-12']).not.toHaveProperty('cashPart');
    });

    it('spec 0062 : la source d’une dépense prévue (enveloppe ou épargne) est conservée à l’identique (CA2, CA11)', async () => {
      const repo = open();
      const data = completeData();
      data.planned.push({ id: 'p-sav', year: 2027, month: 7, label: 'Vacances', amount: 1400, envelopeId: '', savingsKey: 'e-vm' });
      await repo.save(data);
      const loaded = (await open().load())!;
      expect(loaded.planned).toEqual(data.planned);
      // Going back to an envelope leaves no trace of the line.
      const item = data.planned.find(p => p.id === 'p-sav')!;
      item.envelopeId = data.envelopes[0].id;
      delete item.savingsKey;
      await repo.save(data);
      expect((await open().load())!.planned).toEqual(data.planned);
    });

    it('spec 0070 : le mois d’archive d’une enveloppe et les montants à rétablir sont retrouvés, puis retirés (CA17)', async () => {
      const repo = open();
      const data = completeData();
      const envelope = data.envelopes[0];
      envelope.archive = { from: '2027-01', removed: { template: 50, months: { '2027-01': { alloc: 50, cashPart: 10 } } } };
      await repo.save(data);
      expect((await open().load())!.envelopes).toEqual(data.envelopes);
      delete envelope.archive;
      await repo.save(data);
      expect((await open().load())!.envelopes).toEqual(data.envelopes);
    });

    it('spec 0062 : l’emoji d’un compte est conservé, puis retiré (CA13)', async () => {
      const repo = open();
      const data = completeData();
      const account = data.accounts[0];
      account.emoji = '🌴';
      await repo.save(data);
      expect((await open().load())!.accounts).toEqual(data.accounts);
      delete account.emoji;
      await repo.save(data);
      expect((await open().load())!.accounts).toEqual(data.accounts);
    });

    it('spec 0026 : les ajustements du solde espèces d’une enveloppe sont conservés dans l’ordre, sans trace une fois supprimés (CA32)', async () => {
      const repo = open();
      const data = completeData();
      const env = data.envelopes[0].id;
      data.cashAdjustments = [
        { id: 'ca1', envelopeId: env, date: '2026-12-05', amount: -15.5 },
        { id: 'ca2', envelopeId: env, date: '2026-12-05', amount: 30 },
      ];
      await repo.save(data);
      const loaded = (await repo.load())!;
      expect(loaded.cashAdjustments).toEqual(data.cashAdjustments);
      expect(loaded).toEqual(data);
      // Deleting them all leaves no trace; data saved without any adjustment is loaded as it is.
      delete data.cashAdjustments;
      await repo.save(data);
      expect(await open().load()).not.toHaveProperty('cashAdjustments');
    });

    it('spec 0065 : les ajouts hors budget suivent leur ajout, leur modification et leur suppression (CA8)', async () => {
      const repo = open();
      const data = completeData();
      data.yearExtras = [
        { id: 'x1', year: 2026, label: 'Défi 52 semaines', amount: 1378, payMode: 'especes' },
        { id: 'x2', year: 2026, label: 'Cagnotte', amount: 200.55, payMode: 'virtuel' },
      ];
      await repo.save(data);
      expect((await open().load())!).toEqual(data);
      data.yearExtras[0] = { ...data.yearExtras[0], label: 'Défi', amount: 500, payMode: 'virtuel' };
      await repo.save(data);
      expect((await open().load())!.yearExtras).toEqual(data.yearExtras);
      data.yearExtras = [data.yearExtras[1]];
      await repo.save(data);
      expect((await open().load())!.yearExtras).toEqual(data.yearExtras);
      delete data.yearExtras;
      await repo.save(data);
      expect(await open().load()).not.toHaveProperty('yearExtras');
    });

    it('spec 0019 : la cible d’un transfert est conservée, les transferts sans cible restent sans cible', async () => {
      const repo = open();
      const data = completeData();
      data.accountMovements!.push({ id: 'm2', month: '2026-12', day: 9, label: 'Virement libre', amount: 10, fromAccountId: 'acc-main', toAccountId: 'acc-cash' });
      data.accountMovements!.push({ id: 'm3', month: '2026-12', day: 10, label: 'Versement', amount: 20, fromAccountId: 'acc-main', toAccountId: 'acc-inv', targets: [{ kind: 'line', key: 'l-ep' }] });
      await repo.save(data);
      const loaded = (await repo.load())!;
      expect(loaded.accountMovements!.find(m => m.id === 'm1')!.targets).toEqual([{ kind: 'env', id: 'e-vc' }]);
      expect(loaded.accountMovements!.find(m => m.id === 'm2')).not.toHaveProperty('targets');
      expect(loaded.accountMovements!.find(m => m.id === 'm3')!.targets).toEqual([{ kind: 'line', key: 'l-ep' }]);
      expect(loaded).toEqual(data);
    });

    it('spec 0045 : un virement associé à plusieurs lignes retrouve ses cibles dans l’ordre', async () => {
      const repo = open();
      const data = completeData();
      data.accountMovements!.push({ id: 'm4', month: '2026-12', day: 11, label: 'Virement Boursorama', amount: 360, fromAccountId: 'acc-main', toAccountId: 'acc-inv', targets: [{ kind: 'line', key: 'l-a' }, { kind: 'line', key: 'l-b' }, { kind: 'line', key: 'l-c' }] });
      await repo.save(data);
      const loaded = (await repo.load())!;
      expect(loaded.accountMovements!.find(m => m.id === 'm4')!.targets).toEqual([{ kind: 'line', key: 'l-a' }, { kind: 'line', key: 'l-b' }, { kind: 'line', key: 'l-c' }]);
      expect(loaded).toEqual(data);
    });

    it('spec 0025 : investAccounts et les échéances sont restitués ; absents, ils restent absents', async () => {
      const repo = open();
      const data = completeData();
      await repo.save(data);
      const loaded = (await repo.load())!;
      expect(loaded.settings.investAccounts).toEqual(['l-ep']);
      expect(loaded.settings.emergencyDue).toBe('2027-12-31');
      expect(loaded.settings.investDue).toBe('2028-06-30');
      const old = structuredClone(data);
      delete old.settings.investAccounts;
      delete old.settings.emergencyDue;
      delete old.settings.investDue;
      await repo.save(old);
      const reloaded = (await repo.load())!;
      expect(reloaded.settings).not.toHaveProperty('investAccounts');
      expect(reloaded.settings).not.toHaveProperty('emergencyDue');
      expect(reloaded.settings).not.toHaveProperty('investDue');
      expect(reloaded).toEqual(old);
    });

    it('spec 0032 : les objectifs sont restitués à l’identique et dans l’ordre ; absents, aucun plantage', async () => {
      const repo = open();
      const data = completeData();
      await repo.save(data);
      const loaded = (await repo.load())!;
      expect(loaded.goals).toEqual(data.goals);
      expect(loaded.settings.goalsMigrated).toBe(true);
      const old = structuredClone(data);
      delete old.goals;
      delete old.settings.goalsMigrated;
      await repo.save(old);
      const reloaded = (await repo.load())!;
      expect(reloaded).not.toHaveProperty('goals');
      expect(reloaded.settings).not.toHaveProperty('goalsMigrated');
      expect(reloaded).toEqual(old);
    });

    it('spec 0032 : supprimer un objectif le supprime aussi de la base', async () => {
      const repo = open();
      const data = completeData();
      await repo.save(data);
      data.goals = data.goals!.filter(g => g.id !== 'g3');
      await repo.save(data);
      expect((await repo.load())!.goals!.map(g => g.id)).toEqual(['g1', 'g2', 'g4', 'g5', 'g6']);
    });

    it('spec 0034 : les simulations sont restituées (noms, notes, lignes dans l’ordre) ; supprimer une simulation supprime ses lignes', async () => {
      const repo = open();
      const data = completeData();
      await repo.save(data);
      const loaded = (await repo.load())!;
      expect(loaded.simulations).toEqual(data.simulations);
      expect(loaded.simulations![0].rows.map(r => r.id)).toEqual(['sr1', 'sr2', 'sr3']);
      const fewer = structuredClone(loaded);
      fewer.simulations!.shift();
      await repo.save(fewer);
      expect((await open().load())!.simulations).toEqual([{ id: 'sim1', name: 'Vide', notes: '', rows: [] }]);
      const none = structuredClone(fewer);
      delete none.simulations;
      await repo.save(none);
      const reloaded = (await open().load())!;
      expect(reloaded).not.toHaveProperty('simulations');
      expect(reloaded).toEqual(none);
    });

    it('des sauvegardes rapprochées s’appliquent dans l’ordre : la dernière gagne', async () => {
      const repo = open();
      const a = completeData();
      const b = structuredClone(a);
      b.settings.emergencyTarget = 1;
      const c = structuredClone(a);
      c.settings.emergencyTarget = 2;
      c.transactions = [];
      await Promise.all([repo.save(a), repo.save(b), repo.save(c)]);
      expect(await open().load()).toEqual(c);
    });
  });
}

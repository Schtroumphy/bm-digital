import { envelopeConsumption, isEmptiedArchivedAccount } from '../domain/envelopeCash';
import { releveRows } from '../domain/releve';
import { describe, expect, it } from 'vitest';
import { activeEnvelopes, isEnvelopeActive, plannedEnvelopeId, provisionMoves } from '../domain/envelopeArchive';
import { archiveBlockers } from '../domain/archiveClosing';
import { MAIN_ACCOUNT_ID, defaultBankAccounts, newEnvelopeAccount } from '../domain/bank';
import { closingView } from '../domain/closing';
import { dashboardView } from '../domain/dashboard';
import { emptyData } from '../domain/empty';
import { Ledger } from '../domain/ledger';
import { creationDefaultItem, transferItems } from '../domain/transfers';
import type { BudgetData, MonthKey } from '../domain/types';
import { yearView } from '../domain/yearView';
import { addTransfer, updateAccountMovement } from './accountMovements';
import { addTransaction, applyTemplate, deleteTransaction, duplicatePrevious, setEnvelopeAllocation } from './actions';
import { archiveEnvelope, archiveMonthChoices, archivePlan, defaultArchiveMonth, unarchiveEnvelope } from './envelopeArchive';
import { addEnvelope, deleteEnvelope, renameEnvelope } from './envelopes';
import { prepareImport, targetIsValid } from './statementImport';
import { setTemplateAllocation } from './template';
import { closeYear } from './yearClosing';

// Dates are fixed: no test depends on the day it runs.
const TODAY = '2026-12';
const SHOP = 'acc-env-shop';
const PERSO = 'acc-env-perso';
const MONTHS: MonthKey[] = ['2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03'];

/** October 2026 to March 2027 open; « Shopping » is allocated 80 € in December and 50 € in January; « Perso » 100 € in December. */
function budget(): BudgetData {
  const d = emptyData();
  d.firstMonth = '2026-10';
  d.accounts = [...defaultBankAccounts('2026-10'), newEnvelopeAccount(SHOP, 'shop', 'Shopping', 20, 0, '2026-10'), newEnvelopeAccount(PERSO, 'perso', 'Perso', 60, 0, '2026-10')];
  d.envelopes = [
    { id: 'shop', name: 'Shopping', hue: 20, openingCash: 0, accountId: SHOP },
    { id: 'perso', name: 'Perso', hue: 60, openingCash: 0, accountId: PERSO },
  ];
  for (const m of MONTHS) d.months[m] = { initialized: true, lines: [], alloc: {}, transfersDone: {} };
  d.months['2026-12'].alloc = { shop: 80, perso: 100 };
  d.months['2027-01'].alloc = { shop: 50 };
  d.template.envAlloc = { shop: 50, perso: 100 };
  return d;
}

const provision = (d: BudgetData, id: string, m: MonthKey) => new Ledger(d, TODAY).envMonth(id, m)?.balance;
const blockers = (d: BudgetData, year = 2026) => archiveBlockers(d, new Ledger(d, TODAY), year).map(b => [b.envelope.name, b.amount]);
const archive = (d: BudgetData, from: MonthKey = '2027-01') => archiveEnvelope(d, 'shop', from, TODAY);
const transfer = (d: BudgetData, month: MonthKey, amount: number, from = SHOP, to = PERSO) =>
  addTransfer(d, { id: `m-${month}-${amount}-${from}`, month, day: 10, label: 'Fusion', amount, fromAccountId: from, toAccountId: to });
const expense = (d: BudgetData, month: MonthKey, type: 'env' | 'envin' = 'env') =>
  addTransaction(d, { id: `t-${month}-${type}`, month, day: 5, label: 'Achat', amount: 10, type, target: 'shop' });

describe('archiver une enveloppe (spec 0070)', () => {
  it('CA1, CA2: elle est là avant le mois d’archive, et absente à partir de ce mois', () => {
    const d = budget();
    expect(archive(d)).toBeNull();
    expect(activeEnvelopes(d, '2026-12').map(e => e.id)).toEqual(['shop', 'perso']);
    expect(provision(d, 'shop', '2026-12')).toBe(80);
    expect(expense(d, '2026-12')).toBe(true);
    for (const m of ['2027-01', '2027-03'] as const) {
      expect(activeEnvelopes(d, m).map(e => e.id)).toEqual(['perso']);
      expect(transferItems(d, m).some(i => i.target.kind === 'env' && i.target.id === 'shop')).toBe(false);
      expect(setEnvelopeAllocation(d, m, 'shop', 30)).toBe(false);
      expect(expense(d, m)).toBe(false);
      expect(expense(d, m, 'envin')).toBe(false);
      expect(d.months[m].alloc.shop).toBeUndefined();
      expect(dashboardView(d, new Ledger(d, TODAY), m, `${m}-15`).envelopes!.rows.map(r => r.id)).toEqual(['perso']);
    }
  });

  it('RG11: le modèle et les mois créés ou copiés ensuite ne lui donnent rien', () => {
    const d = budget();
    archive(d);
    expect(d.template.envAlloc).toEqual({ perso: 100 });
    expect(setTemplateAllocation(d, 'shop', 30)).toBe(false);
    d.months['2027-02'].initialized = false;
    expect(applyTemplate(d, '2027-02')).toBe(true);
    expect(d.months['2027-02'].alloc).toEqual({ perso: 100 });
    expect(duplicatePrevious(d, '2027-01')).toBe(true);
    expect(d.months['2027-01'].alloc).toEqual({ perso: 100 });
    // A month before the archive month can still be allocated, without bringing the envelope back into the model.
    expect(setEnvelopeAllocation(d, '2026-11', 'shop', 20)).toBe(true);
    expect(d.template.envAlloc.shop).toBeUndefined();
  });

  it('CA3: refusé quand une dépense ou une entrée existe à partir du mois d’archive', () => {
    for (const type of ['env', 'envin'] as const) {
      const d = budget();
      expense(d, '2027-01', type);
      const before = structuredClone(d);
      expect(archive(d)).toContain('des dépenses ou des entrées d’argent à partir de janvier 2027');
      expect(d).toEqual(before);
      deleteTransaction(d, `t-2027-01-${type}`);
      expect(archive(d)).toBeNull();
    }
  });

  it('CA4: le mois d’archive suit toujours les mois clôturés', () => {
    const d = budget();
    d.months['2026-11'].closed = true;
    expect(archive(d, '2026-11')).not.toBeNull();
    expect(archive(d, '2026-10')).not.toBeNull();
    expect(archiveMonthChoices(d, 'shop', TODAY)[0]).toBe('2026-12');
    expect(archive(d, '2026-12')).toBeNull();
  });

  it('CA4: une année clôturée repousse aussi le premier mois possible', () => {
    const d = budget();
    d.closes[2026] = { closed: true, overrides: {} };
    expect(archive(d, '2026-12')).not.toBeNull();
    expect(archiveMonthChoices(d, 'shop', TODAY)[0]).toBe('2027-01');
  });

  it('RG2: le mois proposé est celui qui suit le mois en cours', () => {
    expect(defaultArchiveMonth(budget(), 'shop', '2026-12')).toBe('2027-01');
    expect(defaultArchiveMonth(budget(), 'shop', '2027-01')).toBe('2027-02');
  });

  it('CA5: le plan annonce ce qui sera retiré sans rien changer, l’archivage le retire', () => {
    const d = budget();
    d.months['2027-01'].cashPart = { shop: 10 };
    const before = structuredClone(d);
    expect(archivePlan(d, 'shop', '2027-01', TODAY).allocations).toEqual([{ month: '2027-01', alloc: 50, cashPart: 10 }]);
    expect(d).toEqual(before);
    archive(d);
    expect(d.months['2027-01'].alloc).toEqual({});
    expect(d.months['2027-01'].cashPart).toBeUndefined();
    expect(d.months['2026-12'].alloc.shop).toBe(80);
  });

  it('CA6: une dépense prévue est conservée et s’affiche sans enveloppe', () => {
    const d = budget();
    d.planned = [{ id: 'p', year: 2027, month: 2, label: 'Soldes', amount: 120, envelopeId: 'shop' }];
    expect(archivePlan(d, 'shop', '2027-01', TODAY).planned).toEqual({ count: 1, total: 120 });
    expect(archive(d)).toBeNull();
    expect(d.planned[0].envelopeId).toBe('shop');
    expect(plannedEnvelopeId(d, d.planned[0])).toBe('');
    unarchiveEnvelope(d, 'shop');
    expect(plannedEnvelopeId(d, d.planned[0])).toBe('shop');
  });

  it('CA7: désarchiver rend les montants retirés', () => {
    const d = budget();
    d.months['2027-01'].cashPart = { shop: 10 };
    const before = structuredClone(d);
    archive(d);
    expect(unarchiveEnvelope(d, 'shop')).toBe(true);
    expect(d).toEqual(before);
    expect(isEnvelopeActive(d, 'shop', '2027-01')).toBe(true);
  });

  it('RG8: un mois clôturé entre-temps n’est pas modifié au désarchivage', () => {
    const d = budget();
    archive(d);
    d.months['2027-01'].closed = true;
    unarchiveEnvelope(d, 'shop');
    expect(d.months['2027-01'].alloc).toEqual({});
    expect(d.template.envAlloc.shop).toBe(50);
  });

  it('CA8: un virement de mars 2027 vide la Provision, monte celle de Perso et permet de clôturer 2026', () => {
    const d = budget();
    archive(d);
    expect(blockers(d)).toEqual([['Shopping', 80]]);
    expect(targetIsValid(d, SHOP, 'interne', { kind: 'account', id: PERSO }, '2027-03')).toBe(true);
    expect(transfer(d, '2027-03', 80)).toBe(true);
    expect(provision(d, 'shop', '2027-03')).toBe(0);
    expect(provision(d, 'perso', '2027-02')).toBe(100);
    expect(provision(d, 'perso', '2027-03')).toBe(180);
    // As at the bank, the money stays on the account until the date of the transfer.
    expect(provision(d, 'shop', '2027-02')).toBe(80);
    expect(blockers(d)).toEqual([]);
    expect(closeYear(d, 2026)).toBe(true);
    expect(d.closes[2026].closed).toBe(true);
  });

  it('RG14: un virement du mois qui précède l’archive compte', () => {
    const d = budget();
    archive(d);
    transfer(d, '2026-12', 30);
    expect(provision(d, 'shop', '2026-12')).toBe(50);
    expect(provision(d, 'perso', '2026-12')).toBe(130);
    expect(blockers(d)).toEqual([['Shopping', 50]]);
  });

  it('CA9: un virement plus ancien ne change aucune Provision', () => {
    const d = budget();
    transfer(d, '2026-10', 40);
    const october = [provision(d, 'shop', '2026-10'), provision(d, 'perso', '2026-10')];
    archive(d);
    expect([provision(d, 'shop', '2026-10'), provision(d, 'perso', '2026-10')]).toEqual(october);
    expect(provisionMoves(d, 'shop')).toEqual([]);
  });

  it('CA10: la clôture est refusée tant qu’il reste de l’argent, avec le nom et le montant', () => {
    const d = budget();
    archive(d);
    expect(blockers(d)).toEqual([['Shopping', 80]]);
    expect(closeYear(d, 2026)).toBe(false);
    expect(d.closes[2026]).toBeUndefined();
  });

  it('CA11: des espèces seules ou une Provision négative ne bloquent pas', () => {
    const cash = budget();
    cash.envelopes[0].openingCash = 20;
    cash.months['2026-12'].alloc.shop = 0;
    archive(cash);
    expect(closeYear(cash, 2026)).toBe(true);

    const negative = budget();
    archive(negative);
    transfer(negative, '2026-12', 95);
    expect(provision(negative, 'shop', '2026-12')).toBe(-15);
    expect(closeYear(negative, 2026)).toBe(true);
  });

  it('CA12: une enveloppe non archivée, ou archivée après janvier N+1, ne bloque pas', () => {
    expect(closeYear(budget(), 2026)).toBe(true);
    const later = budget();
    archive(later, '2027-02');
    expect(closeYear(later, 2026)).toBe(true);
  });

  it('CA13: aucun virement ni opération n’est créé', () => {
    const d = budget();
    archive(d);
    closeYear(d, 2026);
    unarchiveEnvelope(d, 'shop');
    expect(d.accountMovements ?? []).toEqual([]);
    expect(d.transactions).toEqual([]);
  });

  it('RG13: le compte archivé peut envoyer de l’argent mais plus en recevoir', () => {
    const d = budget();
    archive(d);
    expect(transfer(d, '2027-01', 10, MAIN_ACCOUNT_ID, SHOP)).toBe(false);
    expect(transfer(d, '2027-01', 10, PERSO, SHOP)).toBe(false);
    expect(transfer(d, '2027-01', 10, SHOP, MAIN_ACCOUNT_ID)).toBe(true);
    expect(targetIsValid(d, SHOP, 'recu', { kind: 'account', id: PERSO }, '2027-01')).toBe(false);
    expect(targetIsValid(d, PERSO, 'interne', { kind: 'account', id: SHOP }, '2027-01')).toBe(false);
  });

  it('le virement qui vide une enveloppe archivée n’est pas rattaché par défaut à l’allocation de la destination', () => {
    const d = budget();
    expect(creationDefaultItem(d, '2026-12', SHOP, PERSO)).toEqual({ kind: 'env', id: 'perso' });
    archive(d);
    expect(creationDefaultItem(d, '2026-12', SHOP, PERSO)).toBeUndefined();
  });

  it('CA14: les opérations passées gardent leur enveloppe, sans « Enveloppes supprimées »', () => {
    const d = budget();
    expense(d, '2026-12');
    archive(d);
    expect(d.transactions[0].target).toBe('shop');
    const names = (year: number) => yearView(d, new Ledger(d, TODAY), year, 'real', TODAY).blocks.find(b => b.id === 'env')!.sections.flatMap(s => s.lines.map(l => l.name));
    expect(names(2026)).toEqual(['Shopping', 'Perso']);
    expect(names(2027)).toEqual(['Perso']);
  });

  it('CA15: l’import propose Shopping en décembre 2026, plus en janvier 2027, règle mémorisée comprise', () => {
    const d = budget();
    d.importRules = [{ id: 'r', pattern: 'zara', nature: 'depense', target: { kind: 'env', id: 'shop' } }];
    d.importAccountLinks = [{ id: 'l', accountName: 'Courant', connectionName: 'Banque', accountId: MAIN_ACCOUNT_ID }];
    archive(d);
    expect(targetIsValid(d, MAIN_ACCOUNT_ID, 'depense', { kind: 'env', id: 'shop' }, '2026-12')).toBe(true);
    expect(targetIsValid(d, MAIN_ACCOUNT_ID, 'depense', { kind: 'env', id: 'shop' }, '2027-01')).toBe(false);
    const row = (date: string) => ({ date, label: 'ZARA', notes: '', category: '', accountName: 'Courant', connectionName: 'Banque', amount: 25, direction: 'debit' as const });
    const lines = prepareImport(d, { rows: [row('2026-12-08'), row('2027-01-08')], errors: [] }).lines;
    expect(lines.map(l => l.target)).toEqual([{ kind: 'env', id: 'shop' }, null]);
  });

  it('CA16: une enveloppe archivée, ou qui a reçu d’elle un virement, ne se supprime pas', () => {
    const d = budget();
    d.months['2026-12'].alloc = {};
    archive(d);
    transfer(d, '2026-12', 5);
    expect(deleteEnvelope(d, 'shop', TODAY)).toBe('archived');
    expect(deleteEnvelope(d, 'perso', TODAY)).toBe('receiver');
    expect(d.envelopes).toHaveLength(2);
  });

  it('CA18: la clôture affiche l’enveloppe archivée, même à 0', () => {
    const d = budget();
    d.months['2026-12'].alloc = {};
    archive(d);
    const rows = closingView(d, new Ledger(d, TODAY), 2026).groups.find(g => g.id === 'enveloppe')!.rows;
    expect(rows.find(r => r.name === 'Shopping')).toMatchObject({ calc: 0, archivedFrom: '2027-01' });
  });

  it('CA10: clôture en avance, décembre non calculé : le solde du dernier mois bloque', () => {
    const d = budget();
    d.months = { '2026-09': { initialized: true, lines: [], alloc: { shop: 80 }, transfersDone: {} } };
    d.firstMonth = '2026-09';
    d.accounts = [...defaultBankAccounts('2026-09'), newEnvelopeAccount(SHOP, 'shop', 'Shopping', 20, 0, '2026-09'), newEnvelopeAccount(PERSO, 'perso', 'Perso', 60, 0, '2026-09')];
    d.template.envAlloc = {};
    archive(d, '2026-10');
    expect(new Ledger(d, '2026-09').envMonth('shop', '2026-12')).toBeNull();
    expect(archiveBlockers(d, new Ledger(d, '2026-09'), 2026).map(b => b.amount)).toEqual([80]);
    // A transfer made after the last computed month still counts.
    d.accountMovements = [{ id: 'late', month: '2027-03', day: 10, label: 'Fusion', amount: 80, fromAccountId: SHOP, toAccountId: PERSO }];
    expect(archiveBlockers(d, new Ledger(d, '2026-09'), 2026)).toEqual([]);
  });

  it('RG14: la consommation ne compte plus l’argent parti de l’enveloppe archivée', () => {
    const d = budget();
    transfer(d, '2026-12', 30, MAIN_ACCOUNT_ID, SHOP);
    transfer(d, '2026-12', 20);
    const start = () => envelopeConsumption(d, new Ledger(d, TODAY), 'shop', '2026-12')!.start;
    const before = start();
    archive(d);
    expect(start()).toBe(before - 20);
  });

  it('RG6, RG14: le disponible pour les dépenses prévues suit les virements et s’arrête au mois d’archive', () => {
    const d = budget();
    transfer(d, '2026-12', 30);
    const available = (id: string) => new Ledger(d, TODAY).envAvailable(id, 2026, 11)!;
    const before = [available('shop'), available('perso')];
    archive(d);
    expect([available('shop'), available('perso')]).toEqual([before[0] - 30, before[1] + 30]);
    expect(new Ledger(d, TODAY).envAvailable('shop', 2027, 0)).toBeNull();
  });

  it('RG10: le relevé et les comptes masquent le compte archivé vide, pas avant le mois d’archive', () => {
    const d = budget();
    const inReleve = (m: MonthKey) => releveRows(d, m, `${m}-15`).some(r => r.account.id === SHOP);
    const hidden = (m: MonthKey) => isEmptiedArchivedAccount(d, SHOP, m, new Ledger(d, TODAY).bankMonth(SHOP, m)!.balance);
    expect(inReleve('2027-01')).toBe(true);
    archive(d);
    expect([inReleve('2026-12'), inReleve('2027-01')]).toEqual([true, false]);
    expect([hidden('2026-12'), hidden('2027-01')]).toEqual([false, true]);
  });

  it('RG10: le compte archivé reste affiché tant qu’il finit le mois avec de l’argent ou des espèces', () => {
    const hidden = (d: BudgetData, m: MonthKey) => isEmptiedArchivedAccount(d, SHOP, m, new Ledger(d, TODAY).bankMonth(SHOP, m)!.balance);
    const money = budget();
    transfer(money, '2026-12', 30, MAIN_ACCOUNT_ID, SHOP);
    archive(money);
    expect(hidden(money, '2027-01')).toBe(false);
    transfer(money, '2027-01', 30);
    // Emptied during January: the start of the month and the transfer do not count.
    expect([hidden(money, '2027-01'), hidden(money, '2027-02')]).toEqual([true, true]);
    const cash = budget();
    cash.envelopes[0].openingCash = 20;
    archive(cash);
    expect(hidden(cash, '2027-01')).toBe(false);
  });

  it('RG13: un virement ne peut pas être redirigé vers le compte archivé, mais reste corrigeable', () => {
    const d = budget();
    transfer(d, '2027-01', 10, MAIN_ACCOUNT_ID, SHOP);
    transfer(d, '2027-01', 15, MAIN_ACCOUNT_ID, PERSO);
    archive(d);
    const [existing, other] = d.accountMovements!;
    expect(updateAccountMovement(d, other.id, { label: 'x', amount: 15, toAccountId: SHOP })).toBe(false);
    expect(other.toAccountId).toBe(PERSO);
    expect(updateAccountMovement(d, existing.id, { label: 'Corrigé', amount: 12 })).toBe(true);
  });

  it('CA20: un virement d’un mois clôturé compte dès l’archivage, et plus après le désarchivage, sans rien modifier au mois', () => {
    const d = budget();
    d.months['2026-12'].alloc = { shop: 80 };
    transfer(d, '2026-12', 30);
    d.months['2026-12'].closed = true;
    const provisions = () => [provision(d, 'shop', '2026-12'), provision(d, 'perso', '2026-12')];
    const data = () => structuredClone([d.months['2026-12'], d.accountMovements, d.transactions]);
    const before = data();
    expect(provisions()).toEqual([80, 0]);
    expect(archive(d)).toBeNull();
    expect(provisions()).toEqual([50, 30]);
    expect(data()).toEqual(before);
    expect(unarchiveEnvelope(d, 'shop')).toBe(true);
    expect(provisions()).toEqual([80, 0]);
    expect(data()).toEqual(before);
  });

  it('CA21: des espèces ajustées à 0 le 1er janvier ne retiennent plus le compte en janvier', () => {
    const d = budget();
    d.envelopes[0].openingCash = 50;
    d.cashAdjustments = [{ id: 'c', envelopeId: 'shop', date: '2027-01-01', amount: -50 }];
    archive(d);
    const listed = (m: MonthKey) => releveRows(d, m, `${m}-15`).some(r => r.account.id === SHOP);
    const hidden = (m: MonthKey) => isEmptiedArchivedAccount(d, SHOP, m, new Ledger(d, TODAY).bankMonth(SHOP, m)!.balance);
    expect([listed('2026-12'), listed('2027-01')]).toEqual([true, false]);
    expect([hidden('2026-12'), hidden('2027-01')]).toEqual([false, true]);
  });

  it('RG10: un reste inférieur au centime compte pour zéro', () => {
    const d = budget();
    archive(d);
    expect(isEmptiedArchivedAccount(d, SHOP, '2027-01', 0.1 + 0.2 - 0.3)).toBe(true);
    expect(isEmptiedArchivedAccount(d, SHOP, '2027-01', -0.01)).toBe(false);
  });

  it('CA22: au relevé, un écart saisi garde la ligne du compte archivé à 0', () => {
    const listed = (statement: number) => {
      const d = budget();
      archive(d);
      d.months['2027-01'].accountBalances = { [SHOP]: { amount: statement, on: '2027-01-15' } };
      return releveRows(d, '2027-01', '2027-01-20').find(r => r.account.id === SHOP);
    };
    expect(listed(12)?.gap).toBe(12);
    expect(listed(0)).toBeUndefined();
  });

  it('CA23: une enveloppe créée sans aucune autre a un compte à son nom, ouvert sur le mois en cours à 0', () => {
    const d = emptyData();
    d.firstMonth = '2026-10';
    expect(addEnvelope(d, 'gift', undefined, '2027-01')).toBe(true);
    expect(renameEnvelope(d, 'gift', 'Cadeaux')).toBe(true);
    const account = d.accounts.find(a => a.id === d.envelopes[0].accountId)!;
    expect(account).toMatchObject({ name: 'Cadeaux', openingMonth: '2027-01', openingBalance: 0 });
  });
});

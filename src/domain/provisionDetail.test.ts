import { describe, expect, it } from 'vitest';
import { defaultBankAccounts, newEnvelopeAccount } from './bank';
import { emptyData } from './empty';
import { envelopeCash, envelopeTotal } from './envelopeCash';
import { closeKey, Ledger } from './ledger';
import { provisionDetail } from './provisionDetail';
import type { BudgetData, MonthKey, Transaction } from './types';

const TODAY = '2026-12';
const MONTHS: MonthKey[] = ['2026-10', '2026-11', '2026-12', '2027-01'];

/** « Shopping » opens in October 2026 with 40 € on its account and 10 € of cash, and gets 50 € a month. */
function budget(): BudgetData {
  const d = emptyData();
  d.firstMonth = '2026-10';
  d.accounts = [...defaultBankAccounts('2026-10'), newEnvelopeAccount('a-shop', 'shop', 'Shopping', 20, 40, '2026-10'), newEnvelopeAccount('a-perso', 'perso', 'Perso', 60, 0, '2026-10')];
  d.envelopes = [
    { id: 'shop', name: 'Shopping', hue: 20, openingCash: 10, accountId: 'a-shop' },
    { id: 'perso', name: 'Perso', hue: 60, openingCash: 0, accountId: 'a-perso' },
  ];
  for (const m of MONTHS) d.months[m] = { initialized: true, lines: [], alloc: { shop: 50 }, transfersDone: {} };
  return d;
}

const spend = (d: BudgetData, month: MonthKey, amount: number, extra: Partial<Transaction> = {}) =>
  d.transactions.push({ id: `t${d.transactions.length}`, month, day: 5, label: 'x', amount, type: 'env', target: 'shop', ...extra });

const cents = (n: number) => Math.round(n * 100);

/** The detail of a month, after checking that each side adds up to the amount of the card. */
function detail(d: BudgetData, m: MonthKey, id = 'shop') {
  const ledger = new Ledger(d, TODAY);
  const result = provisionDetail(d, ledger, id, m);
  const virtual = ledger.envMonth(id, m)?.balance ?? 0;
  const cash = envelopeCash(d, id, m);
  expect(result.virtual.end).toBe(virtual);
  expect(result.cash?.end ?? 0).toBe(cash);
  expect(result.total).toBe(envelopeTotal(virtual, cash));
  const sum = (lines: { amount: number }[]) => lines.reduce((s, l) => s + l.amount, 0);
  expect(cents(sum(result.virtual.lines))).toBe(cents(virtual));
  expect(cents(sum(result.cash?.lines ?? []))).toBe(cents(cash));
  const byLabel = (lines: { label: string; amount: number }[]) => Object.fromEntries(lines.map(l => [l.label, l.amount]));
  return { virtual: byLabel(result.virtual.lines), cash: result.cash && byLabel(result.cash.lines) };
}

describe('détail de la Provision (spec 0070, RG26)', () => {
  it('premier mois : le départ du compte et les espèces de départ sont des lignes explicites', () => {
    expect(detail(budget(), '2026-10')).toEqual({
      virtual: { 'Solde de début de mois': 0, 'Solde de départ du compte': 40, Alloué: 50, Dépenses: 0 },
      cash: { 'Solde de début de mois': 0, 'Espèces de départ': 10 },
    });
  });

  it('un mois courant : début, alloué, dépenses, remboursements', () => {
    const d = budget();
    spend(d, '2026-11', 30);
    spend(d, '2026-11', 5, { type: 'envin' });
    expect(detail(d, '2026-11')).toEqual({
      virtual: { 'Solde de début de mois': 90, Alloué: 50, Dépenses: -30, 'Remboursements et entrées': 5 },
      cash: { 'Solde de début de mois': 10 },
    });
  });

  it('espèces : la part du mois sort du virtuel et entre dans les espèces ; dépense et ajustement sont comptés', () => {
    const d = budget();
    d.months['2026-11'].cashPart = { shop: 20 };
    spend(d, '2026-11', 12.5, { payMode: 'especes' });
    d.cashAdjustments = [{ id: 'c', envelopeId: 'shop', date: '2026-11-20', amount: -3.2 }];
    expect(detail(d, '2026-11')).toEqual({
      virtual: { 'Solde de début de mois': 90, Alloué: 50, 'Passé en espèces': -20, Dépenses: 0 },
      cash: { 'Solde de début de mois': 10, 'Part de l’allocation': 20, Dépenses: -12.5, Ajustements: -3.2 },
    });
    detail(d, '2026-12');
  });

  it('dépassement : le virtuel négatif repart de 0, sur sa propre ligne', () => {
    const d = budget();
    spend(d, '2026-11', 170);
    detail(d, '2026-11');
    expect(detail(d, '2026-12').virtual).toEqual({ 'Solde de début de mois': -30, 'Dépassement remis à 0': 30, Alloué: 50, Dépenses: 0 });
  });

  it('enveloppe archivée : le virement sort d’un côté et entre de l’autre', () => {
    const d = budget();
    d.envelopes[0].archive = { from: '2027-01', removed: { months: {} } };
    d.accountMovements = [{ id: 'v', month: '2026-12', day: 10, label: 'Fusion', amount: 80, fromAccountId: 'a-shop', toAccountId: 'a-perso' }];
    expect(detail(d, '2026-12').virtual['Virements sortants (enveloppe archivée)']).toBe(-80);
    expect(detail(d, '2026-12', 'perso').virtual['Virements reçus d’une enveloppe archivée']).toBe(80);
  });

  it('après une année clôturée : la reprise du solde est une ligne explicite', () => {
    const d = budget();
    d.closes[2026] = { closed: true, overrides: { [closeKey('bank', 'a-shop')]: 25 } };
    expect(detail(d, '2027-01').virtual['Reprise du solde à la clôture 2026']).toBeDefined();
  });

  it('mois avant l’ouverture du compte et historique importé : la somme reste juste', () => {
    const d = budget();
    d.accounts.find(a => a.id === 'a-shop')!.openingMonth = '2026-12';
    d.envHistory['2026-09'] = { shop: { alloc: 20, spent: 5, balance: 33 } };
    expect(detail(d, '2026-09').virtual['Reprise de solde']).toBe(18);
    d.envHistory['2026-10'] = { shop: { alloc: 0, spent: 0, balance: 70 } };
    expect(detail(d, '2026-10').virtual['Solde repris de l’historique']).toBeDefined();
    detail(d, '2026-11');
    detail(d, '2026-12');
    detail(d, '2031-01');
  });

  it('sans espèces, la partie Espèces est absente', () => {
    expect(detail(budget(), '2026-11', 'perso').cash).toBeNull();
  });
});

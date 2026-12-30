import { describe, expect, it } from 'vitest';
import { setBankAccountEmoji, setBankAccountKind } from '../application/bankAccounts';
import { setPlannedSource } from '../application/planned';
import { defaultBankAccounts, MAIN_ACCOUNT_ID, newEnvelopeAccount } from './bank';
import { envelopeAlerts } from './budget';
import { dashboardView } from './dashboard';
import { emptyData } from './empty';
import { Ledger } from './ledger';
import { savingsAlerts, savingsAvailable, savingsSources } from './savingsPlan';
import type { BudgetData, Line } from './types';
import { yearView, type YearMode } from './yearView';

const MT = 'Épargne moyen terme';
const OPEN = '2027-01';
const line = (key: string, name: string, section: string, budget: number): Line => ({ key, name, section, block: 'epa', budget, actual: null });

/** January 2027 is the only open month: « Vacances Mada » starts it with 500 € and plans a payment of 100 €. */
function started(): BudgetData {
  const d = emptyData();
  d.firstMonth = OPEN;
  d.accounts = defaultBankAccounts(OPEN);
  d.envelopes = [{ id: 'perso', name: 'Perso', hue: 40, openingCash: 0, accountId: 'acc-perso' }];
  d.accounts.push(newEnvelopeAccount('acc-perso', 'perso', 'Perso', 40, 0, OPEN));
  const lines = [line('lt', 'Livret A', 'Épargne long terme', 300), line('vm', 'Vacances Mada', MT, 100)];
  d.template.lines = lines.map(({ actual: _actual, ...l }) => l);
  d.months[OPEN] = { initialized: true, lines, alloc: {}, transfersDone: {} };
  d.statements['2026-12'] = { vm: 500 };
  return d;
}

/** A planned expense of 2027 paid by « Vacances Mada ». */
const spend = (d: BudgetData, month: number, amount: number, id = `p${d.planned.length}`) =>
  d.planned.push({ id, year: 2027, month, label: 'Billets', amount, envelopeId: '', savingsKey: 'vm' });

const ledgerOf = (d: BudgetData) => new Ledger(d, OPEN);
const available = (d: BudgetData, month: number) => savingsAvailable(d, ledgerOf(d), 'vm', 2027, month);
const alerts = (d: BudgetData, month: number) => savingsAlerts(d, ledgerOf(d), 2027, month);

describe('sources proposées (RG2, RG3)', () => {
  it('seulement les lignes « Épargne moyen terme »', () => {
    expect(savingsSources(started())).toEqual([{ key: 'vm', name: 'Vacances Mada' }]);
  });

  it('une ligne renommée dans le dernier mois ouvert renomme la source ; une ligne du modèle seul est proposée', () => {
    const d = started();
    d.months[OPEN].lines.find(l => l.key === 'vm')!.name = 'Mada 2027';
    d.template.lines.push({ key: 'vc', name: 'Vacances copines', section: MT, block: 'epa', budget: 80 });
    expect(savingsSources(d)).toEqual([{ key: 'vm', name: 'Mada 2027' }, { key: 'vc', name: 'Vacances copines' }]);
  });

  it('RG10 : une ligne absente du dernier mois ouvert mais présente dans le modèle existe toujours', () => {
    const d = started();
    d.months[OPEN].lines = d.months[OPEN].lines.filter(l => l.key !== 'vm');
    expect(savingsSources(d)).toEqual([{ key: 'vm', name: 'Vacances Mada' }]);
    // No payment in the open month, then the one of the budget model.
    expect(available(d, 0)).toBe(500);
    expect(available(d, 1)).toBe(600);
  });

  it('un transfert entre comptes (spec 0050) n’est pas une source', () => {
    const d = started();
    Object.assign(d.months[OPEN].lines.find(l => l.key === 'vm')!, { accountId: 'autre', linkedAccountId: MAIN_ACCOUNT_ID });
    expect(savingsSources(d)).toEqual([]);
  });
});

describe('mois ouvert (RG4, RG6)', () => {
  it('CA3 : 500 € au début + 100 € de versement, 800 € prévus : il manquera 200 €', () => {
    const d = started();
    spend(d, 0, 800);
    expect(alerts(d, 0)).toEqual([{ key: 'vm', name: 'Vacances Mada', planned: 800, available: 600, missing: 200, labels: ['Billets'] }]);
  });

  it('CA4 : 600 € prévus : aucune alerte', () => {
    const d = started();
    spend(d, 0, 600);
    expect(alerts(d, 0)).toEqual([]);
  });

  it('plusieurs dépenses du même mois s’additionnent ; un montant à 0 ne donne pas d’alerte', () => {
    const d = started();
    spend(d, 0, 400);
    spend(d, 0, 300);
    expect(alerts(d, 0)[0].missing).toBe(100);
    d.planned = [];
    d.statements['2026-12'].vm = -500;
    spend(d, 0, 0);
    expect(alerts(d, 0)).toEqual([]);
  });

  it('épargne sur un compte dédié : le solde de début est celui du compte', () => {
    const d = started();
    d.accounts.push({ id: 'acc-vm', name: 'Lydia', hue: 10, isDefault: false, openingBalance: 900, openingMonth: OPEN, inBudget: true, archived: false, kind: 'epargne' });
    d.months[OPEN].lines.find(l => l.key === 'vm')!.linkedAccountId = 'acc-vm';
    expect(available(d, 0)).toBe(1000);
  });
});

describe('mois pas encore ouverts (RG5)', () => {
  it('CA5 bis : 500 + 100 − 400 donne 200 au départ et 300 le mois suivant, même après saisie', () => {
    const d = started();
    spend(d, 0, 400);
    expect(available(d, 1)).toBe(300);
    d.months[OPEN].lines.find(l => l.key === 'vm')!.actual = 100;
    d.transactions.push({ id: 't', month: OPEN, day: 10, label: 'Retrait', amount: 400, type: 'epa', target: 'vm' });
    expect(available(d, 1)).toBe(300);
    expect(available(d, 0)).toBe(600);
  });

  it('CA5 : le solde reporté retire la dépense du mois et ne descend jamais sous 0', () => {
    const d = started();
    spend(d, 1, 250); // February: 600 carried + 100 = 700, then 450 left
    expect(available(d, 2)).toBe(550);
    spend(d, 1, 5000);
    expect(available(d, 2)).toBe(100);
  });

  it('le point de départ ne descend pas non plus sous 0', () => {
    const d = started();
    spend(d, 0, 5000);
    expect(available(d, 1)).toBe(100);
  });

  it('un mois non ouvert avant le dernier mois ouvert n’a pas de disponible', () => {
    expect(savingsAvailable(started(), ledgerOf(started()), 'vm', 2026, 5)).toBeNull();
  });
});

describe('écrans (RG6, RG7)', () => {
  it('CA6 : le Tableau de bord donne le même montant que savingsAlerts (Prévisionnel et Budget)', () => {
    const d = started();
    spend(d, 0, 800);
    const alert = dashboardView(d, ledgerOf(d), OPEN, '2027-01-15').todo!.alerts;
    expect(alert).toEqual([{ kind: 'savings', id: 'vm', sourceName: 'Vacances Mada', label: 'Billets', planned: 800, missing: alerts(d, 0)[0].missing }]);
  });

  it('CA7 : la dépense compte dans le total de l’année du Tableau de bord', () => {
    const d = started();
    spend(d, 0, 800);
    expect(dashboardView(d, ledgerOf(d), OPEN, '2027-01-15').yearly!.total).toBe(800);
  });

  it.each<YearMode>(['budget', 'real'])('CA8 : la Vue annuelle ne compte pas la dépense (mode %s)', mode => {
    const d = started();
    const before = yearView(d, ledgerOf(d), 2027, mode, OPEN);
    spend(d, 0, 800);
    expect(yearView(d, ledgerOf(d), 2027, mode, OPEN)).toEqual(before);
  });
});

describe('ligne supprimée et source (RG10 à RG12)', () => {
  it('CA10 : la dépense reste, sans source proposée ni alerte', () => {
    const d = started();
    spend(d, 0, 800);
    d.months[OPEN].lines = d.months[OPEN].lines.filter(l => l.key !== 'vm');
    d.template.lines = d.template.lines.filter(l => l.key !== 'vm');
    expect(savingsSources(d)).toEqual([]);
    expect(alerts(d, 0)).toEqual([]);
    expect(d.planned).toHaveLength(1);
  });

  it('changer de source remplace l’autre et ne touche à rien d’autre', () => {
    const d = started();
    d.planned.push({ id: 'p', year: 2027, month: 0, label: 'A', amount: 800, envelopeId: 'perso' });
    const before = structuredClone(d);
    setPlannedSource(d, 'p', { savingsKey: 'vm' });
    expect(d.planned[0]).toMatchObject({ envelopeId: '', savingsKey: 'vm' });
    expect({ ...d, planned: [] }).toEqual({ ...before, planned: [] });
    setPlannedSource(d, 'p', { envelopeId: 'perso' });
    expect(d).toEqual(before);
  });

  it('CA11 : une dépense liée à une enveloppe garde son alerte d’enveloppe et aucune alerte d’épargne', () => {
    const d = started();
    d.planned.push({ id: 'p', year: 2027, month: 0, label: 'A', amount: 800, envelopeId: 'perso' });
    expect(envelopeAlerts(d, ledgerOf(d), 2027, 0).map(a => [a.envelopeId, a.missing])).toEqual([['perso', 800]]);
    expect(alerts(d, 0)).toEqual([]);
  });
});

describe('couleur et emoji du compte dédié (RG13 à RG20)', () => {
  /** « Vacances Mada » paid into the savings account « Lydia ». */
  const linked = () => {
    const d = started();
    d.accounts.push({ id: 'acc-vm', name: 'Lydia', hue: 10, isDefault: false, openingBalance: 0, openingMonth: OPEN, inBudget: true, archived: false, kind: 'epargne' });
    d.months[OPEN].lines.find(l => l.key === 'vm')!.linkedAccountId = 'acc-vm';
    return d;
  };

  it('CA14 : la source reprend la couleur et l’emoji du compte, et garde le nom de la ligne', () => {
    const d = linked();
    expect(setBankAccountEmoji(d, 'acc-vm', '🌴')).toBe(true);
    expect(savingsSources(d)).toEqual([{ key: 'vm', name: 'Vacances Mada', hue: 10, emoji: '🌴' }]);
  });

  it('CA15 : sans compte dédié, ni couleur propre ni emoji', () => {
    expect(savingsSources(started())).toEqual([{ key: 'vm', name: 'Vacances Mada' }]);
  });

  it('CA16 : les alertes portent l’emoji devant le nom, au Tableau de bord comme ailleurs', () => {
    const d = linked();
    setBankAccountEmoji(d, 'acc-vm', '🌴');
    spend(d, 0, 800);
    expect(alerts(d, 0)[0].name).toBe('🌴 Vacances Mada');
    expect(dashboardView(d, ledgerOf(d), OPEN, '2027-01-15').todo!.alerts[0].sourceName).toBe('🌴 Vacances Mada');
  });

  it('RG13, RG20 : réservé aux comptes Épargne ; l’emoji reste quand le type change', () => {
    const d = linked();
    expect(setBankAccountEmoji(d, MAIN_ACCOUNT_ID, '🌴')).toBe(false);
    expect(setBankAccountEmoji(d, 'acc-perso', '🌴')).toBe(false);
    setBankAccountEmoji(d, 'acc-vm', '🌴');
    setBankAccountKind(d, 'acc-vm', 'courant');
    expect(setBankAccountEmoji(d, 'acc-vm', '')).toBe(false);
    expect(savingsSources(d)[0].emoji).toBe('🌴');
  });

  it('« Réinitialiser » retire l’emoji', () => {
    const d = linked();
    setBankAccountEmoji(d, 'acc-vm', '🌴');
    setBankAccountEmoji(d, 'acc-vm', '');
    expect(d.accounts.find(a => a.id === 'acc-vm')).not.toHaveProperty('emoji');
  });
});

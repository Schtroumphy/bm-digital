import { describe, expect, it } from 'vitest';
import { boursoBankPurchaseDate, creditAgricoleText } from './bankLabels';
import { fingerprintOf, suggestedPattern } from './statement';

const label = (...lines: string[]) => creditAgricoleText(lines).label;

describe('libellés Crédit Agricole (spec 0059, RG21)', () => {
  it.each([
    [['Paiement par carte', 'X0000 SUPERM VILLEX 24/12 - Super Exemple'], 'Super Exemple'],
    [['Paiement par carte', 'X0000 SumUp *Artisan Test 12/12'], 'SumUp *Artisan Test'],
    [['Avoir', 'CARTE X0000 BRICO TEST 13/12'], 'Avoir BRICO TEST'],
    [['Cotisation', 'Offre Test'], 'Cotisation Offre Test'],
    [['Règlement', 'ASSU. PRET TEST 12/26'], 'ASSU. PRET TEST'],
    [['Prélèvement', 'EXEMPLE ENERGIE SA - Exemple Énergie - QUITTANCE 123'], 'Exemple Énergie'],
    [['Prélèvement', '00000 CRCA TEST - Crédit Agricole - ASSURANCE HABITATION -ECHEANCE 12/2026 COTISATION'], 'ASSURANCE HABITATION'],
    [['Virement émis', 'WEB M TEST - Alex', 'Compte commun'], 'Virement émis Compte commun'],
    [['Virement émis', 'WEB M TEST - Alex'], 'Virement émis Alex'],
    [['Virement en votre faveur', 'FRA - Société Test - Ville - Alex TEST'], 'Virement reçu Société Test'],
    [['Remboursement de prêt', '10000000001 05/12/26 INTERETS - LOGEMENT TEST', 'MONSIEUR TEST - VILLEX'], '10000000001 INTERETS - LOGEMENT TEST'],
    [['Frais', 'Tenue de compte'], 'Frais Tenue de compte'],
  ])('CA5: %j donne « %s »', (lines, expected) => {
    expect(label(...lines)).toBe(expected);
  });

  it('CA6: un nom avec trait d’union n’est pas coupé', () => {
    expect(label('Paiement par carte', 'X0000 ECOLE VILLEX 24/12 - Saint-Exemple')).toBe('Saint-Exemple');
  });

  it('CA12, CA13: la date d’achat vient d’un paiement ou d’un avoir par carte seulement', () => {
    expect(creditAgricoleText(['Paiement par carte', 'X0000 SUPERM VILLEX 24/12 - Super Exemple']).purchaseDate).toBe('24/12');
    expect(creditAgricoleText(['Avoir', 'CARTE X0000 BRICO TEST 13/12']).purchaseDate).toBe('13/12');
    expect(creditAgricoleText(['Prélèvement', 'A - B - 12/12']).purchaseDate).toBeUndefined();
    expect(creditAgricoleText(['Virement émis', 'WEB M TEST - Alex', 'Loyer 12/12']).purchaseDate).toBeUndefined();
    expect(creditAgricoleText(['Remboursement de prêt', '10000000001 05/12/26 INTERETS - X']).purchaseDate).toBeUndefined();
  });

  it('CA24: paiement carte BoursoBank « CARTE JJ/MM/AA »', () => {
    expect(boursoBankPurchaseDate('CARTE 16/12/26 CAFE TEST CB*0000')).toBe('16/12');
    expect(boursoBankPurchaseDate('PRLV SEPA TELECOM TEST')).toBeUndefined();
  });
});

describe('identification et motif des relevés (spec 0059, RG24, RG28)', () => {
  const base = { date: '2026-12-10', amount: 5, label: 'Café Test', notes: 'CARTE 09/12/26 CAFE TEST CB*0000', direction: 'debit' as const };

  it('RG28: l’empreinte d’un relevé ignore le libellé calculé ; celle de Linxo est inchangée', () => {
    const bank = { ...base, format: 'boursobank' as const };
    expect(fingerprintOf(bank)).toBe(fingerprintOf({ ...bank, label: 'Autre nom' }));
    expect(fingerprintOf(base)).toBe('2026-12-10|5.00|cafe test carte 09/12/26 cafe test cb*0000');
    expect(fingerprintOf(bank)).not.toBe(fingerprintOf(base));
  });

  it('CA8: le motif d’une échéance garde le numéro de contrat ; BoursoBank sans libellé suggéré ne donne pas « CARTE »', () => {
    expect(suggestedPattern({ format: 'credit_agricole', label: '10000000001 INTERETS - LOGEMENT TEST', notes: '' })).toBe('10000000001 INTERETS - LOGEMENT TEST');
    expect(suggestedPattern({ format: 'boursobank', label: 'CARTE 16/12/26 CAFE TEST CB*0000', notes: '' })).toBe('CAFE TEST');
  });
});

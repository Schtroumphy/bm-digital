import { describe, expect, it } from 'vitest';
import { BB_OPERATIONS, CA_OPERATIONS, bbLine, bbSample, caSample, utf8, windows1252 } from './bankStatements.fixture';
import { LINXO_SAMPLE } from './linxoStatement.fixture';
import { readStatement } from './statementSource';

describe('lecteur Crédit Agricole (spec 0059, RG6 à RG10)', () => {
  const r = readStatement(windows1252(caSample()));

  it('CA1: Windows-1252 avec préambule : accents, dates, montants, sens et libellés multilignes', () => {
    expect(r).toMatchObject({ format: 'credit_agricole', errors: [] });
    expect(r.fileError).toBeUndefined();
    expect(r.rows).toHaveLength(7);
    expect(r.rows[0]).toMatchObject({ date: '2026-12-28', amount: 50, direction: 'debit', label: 'Super Exemple', purchaseDate: '24/12', connectionName: 'Crédit Agricole', category: '' });
    expect(r.rows[2]).toMatchObject({ direction: 'credit', amount: 30, label: 'Avoir BRICO TEST' });
    expect(r.rows[3].label).toBe('Exemple Énergie');
  });

  it('CA2: seules les opérations du premier compte, désigné par ses 4 derniers chiffres, sans erreur', () => {
    expect([...new Set(r.rows.map(x => x.accountName))]).toEqual(['Compte de Dépôt (x1234)']);
    expect(r.errors).toEqual([]);
  });

  it('CA3: « 1 234,56 » avec espace insécable', () => {
    expect(r.rows[1].amount).toBe(1234.56);
  });

  it('CA7: les notes contiennent tout le texte de la banque', () => {
    expect(r.rows[4].notes).toBe('Remboursement de prêt\n10000000001 05/12/26 INTERETS - LOGEMENT TEST\nMONSIEUR ALEX TEST - VILLEX');
    expect(r.rows[4].label).toBe('10000000001 INTERETS - LOGEMENT TEST');
  });

  it('CA13: pas de date d’achat pour un prélèvement, une échéance de prêt ou un virement', () => {
    expect(r.rows.slice(3).map(x => x.purchaseDate)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('RG5: une opération illisible est signalée avec son numéro, les autres sont lues', () => {
    const bad = '31/02/2026;"Cotisation\nOffre Test";6,00;;';
    const both = '01/12/2026;"Cotisation\nOffre Test";6,00;6,00;';
    const x = readStatement(windows1252(caSample([CA_OPERATIONS.card, bad, both])));
    expect(x.rows).toHaveLength(1);
    expect(x.errors.map(e => e.record)).toEqual([2, 3]);
  });
});

describe('lecteur BoursoBank (spec 0059, RG11 à RG14)', () => {
  const r = readStatement(utf8(bbSample()));

  it('CA4: montant de la première colonne « Solde », signe = sens, un compte par ligne', () => {
    expect(r).toMatchObject({ format: 'boursobank', errors: [] });
    expect(r.rows.map(x => [x.amount, x.direction, x.accountName])).toEqual([
      [5, 'debit', 'BoursoBank (x4321)'],
      [12.34, 'debit', 'BoursoBank (joint) (x8765)'],
      [25, 'debit', 'BoursoBank (joint) (x8765)'],
      [500, 'credit', 'BoursoBank (joint) (x8765)'],
    ]);
    expect(r.rows[0]).toMatchObject({ date: '2026-12-17', label: 'Café Test', category: 'Alimentation', connectionName: 'BoursoBank' });
  });

  it('CA7, CA24: notes = « Libellé », date d’achat de la carte ; sans libellé suggéré, le libellé brut', () => {
    expect(r.rows[0]).toMatchObject({ notes: 'CARTE 16/12/26 CAFE TEST CB*0000', purchaseDate: '16/12' });
    expect(r.rows[1].purchaseDate).toBeUndefined();
    expect(readStatement(utf8(bbSample([bbLine('2026-12-01', 'PRLV SEPA TEST', '', '-1,00')]))).rows[0].label).toBe('PRLV SEPA TEST');
  });
});

describe('reconnaissance du format (spec 0059, RG2 à RG4)', () => {
  it('CA17: chaque export est reconnu, Linxo compris ; un autre fichier est refusé avec sa raison', () => {
    expect(readStatement(windows1252(caSample())).format).toBe('credit_agricole');
    expect(readStatement(utf8(bbSample(BB_OPERATIONS))).format).toBe('boursobank');
    expect(readStatement(utf8(LINXO_SAMPLE)).format).toBe('linxo');
    const other = readStatement(utf8('a;b\n1;2\n'));
    expect(other.format).toBeUndefined();
    expect(other.fileError).toContain('non reconnu');
    expect(readStatement(new Uint8Array()).fileError).toBe('Le fichier est vide.');
  });

  it('CA18: une banque corrigée à tort met le fichier en erreur', () => {
    expect(readStatement(windows1252(caSample()), 'boursobank')).toMatchObject({ format: 'boursobank', rows: [], fileError: expect.stringContaining('BoursoBank') });
    expect(readStatement(utf8(bbSample()), 'credit_agricole').fileError).toContain('Crédit Agricole');
    expect(readStatement(utf8(bbSample()), 'linxo').fileError).toContain('Format non reconnu');
  });
});

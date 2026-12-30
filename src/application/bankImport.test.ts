import { describe, expect, it } from 'vitest';
import { setChecked, lineStates, STATE_LABEL } from './importFilters';
import { hasReadableFile, mergeStatements, readFile, type StatementFile } from './statementFiles';
import { previewCounts, prepareImport, refreshPreview, validateImport, type ImportPreview, type PreviewLine } from './statementImport';
import { bbLine, bbSample, BB_OPERATIONS, caSample, CA_OPERATIONS, utf8, windows1252 } from '../infrastructure/bankStatements.fixture';
import { createStatementSource } from '../infrastructure/statementSource';
import { MAIN_ACCOUNT_ID, defaultBankAccounts } from '../domain/bank';
import { emptyData } from '../domain/empty';
import { accountPairKey, type StatementRow } from '../domain/statement';
import type { BudgetData, Line } from '../domain/types';

const M = '2026-12';
const JOINT = 'acc-joint';
const source = createStatementSource();
let seq = 0;
const newId = (p: string) => `${p}${++seq}`;
const line = (key: string, block: Line['block'], extra: Partial<Line> = {}): Line => ({ key, block, section: '', name: key, budget: 100, actual: null, ...extra });

const CA_PAIR = ['Compte de Dépôt (x1234)', 'Crédit Agricole'] as const;
const BB_PAIR = ['BoursoBank (x4321)', 'BoursoBank'] as const;
const BB_JOINT = ['BoursoBank (joint) (x8765)', 'BoursoBank'] as const;
const LINXO_PAIR = ['Courant (x1)', 'Banque'] as const;

function budget(): BudgetData {
  const d = emptyData();
  d.firstMonth = M;
  d.accounts = [...defaultBankAccounts('2026-11'), { id: JOINT, name: 'Joint', hue: 10, isDefault: false, openingBalance: 0, openingMonth: '2026-11', inBudget: true, archived: false }];
  const lines = () => [line('courses', 'var'), line('pret-a', 'cre', { accountId: MAIN_ACCOUNT_ID }), line('pret-b', 'fix', { accountId: MAIN_ACCOUNT_ID })];
  d.months[M] = { initialized: true, lines: lines(), alloc: {}, transfersDone: {} };
  d.months['2027-01'] = { initialized: true, lines: lines(), alloc: {}, transfersDone: {} };
  d.importAccountLinks = ([[CA_PAIR, MAIN_ACCOUNT_ID], [BB_PAIR, MAIN_ACCOUNT_ID], [BB_JOINT, JOINT], [LINXO_PAIR, MAIN_ACCOUNT_ID]] as const).map(([p, accountId], i) => ({ id: `k${i}`, accountName: p[0], connectionName: p[1], accountId }));
  return d;
}

const ca = (ops: string[], name = 'ca.csv') => readFile(source, name, windows1252(caSample(ops)));
const bb = (ops: string[], name = 'bb.csv') => readFile(source, name, utf8(bbSample(ops)));
const linxoRec = (date: string, label: string, amount: string) => `${date}\t${label}\tCat\t${amount}\t\t\t\t${LINXO_PAIR[0]}\t${LINXO_PAIR[1]}`;
const linxo = (records: string[], name = 'linxo.csv') =>
  readFile(source, name, utf8(['Date\tLibellé\tCatégorie\tMontant\tNotes\tN° de chèque\tLabels\tNom du compte\tNom de la connexion', ...records].join('\n')));
const prepare = (d: BudgetData, ...files: StatementFile[]) => prepareImport(d, mergeStatements(files));
const find = (p: ImportPreview, label: string): PreviewLine => p.lines.find(l => l.row.label === label)!;
const patch = (p: ImportPreview, id: string, change: Partial<PreviewLine>): ImportPreview => ({ ...p, lines: p.lines.map(l => (l.id === id ? { ...l, ...change } : l)) });
const toCourses = { target: { kind: 'var' as const, key: 'courses' }, checked: true };
/** Writes every line of the preview that can be, spending the expenses on « courses ». */
function importAll(d: BudgetData, p: ImportPreview) {
  const ready = { ...p, lines: p.lines.map(l => (l.nature === 'depense' && !l.existing ? { ...l, ...toCourses } : l)) };
  return validateImport(d, ready, newId);
}
const card = (date: string, day: string, merchant: string, amount: string) => `${date};"Paiement par carte\nX0000 ${merchant.toUpperCase()} VILLEX ${day} - ${merchant}\n\n";${amount};;`;

describe('plusieurs fichiers (spec 0059)', () => {
  it('CA9: un seul aperçu trié par date, tous comptes mêlés', () => {
    const p = prepare(budget(), ca(Object.values(CA_OPERATIONS)), bb(BB_OPERATIONS));
    const dates = p.lines.map(l => l.row.date);
    expect(dates).toEqual([...dates].sort());
    expect(p.lines).toHaveLength(11);
    expect(new Set(p.lines.map(l => l.id)).size).toBe(11);
    expect(new Set(p.lines.map(l => l.accountId))).toEqual(new Set([MAIN_ACCOUNT_ID, JOINT]));
    expect(find(p, 'Super Exemple').row.date).toBe('2026-12-28');
    expect(find(p, 'Super Exemple').row.purchaseDate).toBe('24/12');
    expect(find(p, 'Super Exemple').month).toBe(M);
  });

  it('CA10: une opération commune à deux fichiers apparaît une fois, deux achats identiques d’un fichier restent deux', () => {
    const d = budget();
    expect(prepare(d, ca([CA_OPERATIONS.card, CA_OPERATIONS.debit]), ca([CA_OPERATIONS.card], 'bis.csv')).lines).toHaveLength(2);
    expect(prepare(d, ca([CA_OPERATIONS.card, CA_OPERATIONS.card]), ca([CA_OPERATIONS.card], 'bis.csv')).lines).toHaveLength(2);
    expect(prepare(d, linxo([linxoRec('10/12/2026', 'A', '-1')]), linxo([linxoRec('10/12/2026', 'A', '-1')], 'bis.csv')).lines).toHaveLength(1);
  });

  it('CA17, RG5: un fichier illisible est écarté sans bloquer les autres ; les erreurs portent le nom du fichier', () => {
    const bad = readFile(source, 'autre.csv', utf8('a;b\n1;2'));
    const files = [ca([CA_OPERATIONS.card, '99/99/2026;"Cotisation\nX";1,00;;']), bad];
    expect(hasReadableFile(files)).toBe(true);
    expect(hasReadableFile([bad])).toBe(false);
    const merged = mergeStatements(files);
    expect(merged.rows).toHaveLength(1);
    expect(merged.errors).toEqual([expect.objectContaining({ file: 'ca.csv', record: 2 })]);
  });

  it('CA18: relu avec une autre banque, le fichier est en erreur puis revient avec la bonne', () => {
    const file = ca([CA_OPERATIONS.card]);
    expect(readFile(source, file.name, file.bytes, 'boursobank').reading.fileError).toBeDefined();
    expect(readFile(source, file.name, file.bytes, 'credit_agricole').reading.rows).toHaveLength(1);
  });
});

describe('nature et virements (spec 0059, RG26, RG27)', () => {
  it('CA19: « Virement émis » et « VIR … » sans règle sont à qualifier et décochés', () => {
    const p = prepare(budget(), ca([CA_OPERATIONS.transfer]), bb([BB_OPERATIONS[2]]));
    expect(p.lines.map(l => [l.nature, l.checked])).toEqual([['a_qualifier', false], ['a_qualifier', false]]);
  });

  it('CA20: un virement du CA vers BoursoBank présent dans les deux fichiers est proposé lié', () => {
    const p = prepare(budget(), ca([CA_OPERATIONS.transfer]), bb([BB_OPERATIONS[3]]));
    const [debit, credit] = [find(p, 'Virement émis Compte commun'), find(p, 'Virement de Alex Test')];
    expect(debit).toMatchObject({ nature: 'interne', link: credit.id });
    expect(credit).toMatchObject({ nature: 'recu', link: debit.id });
  });
});

describe('échéances de prêt (spec 0059, RG23 à RG25)', () => {
  it('CA8: chaque contrat garde son libellé et sa règle le mois suivant', () => {
    const d = budget();
    let p = prepare(d, ca([CA_OPERATIONS.loanA, CA_OPERATIONS.loanB]));
    expect(p.lines.map(l => l.row.label)).toEqual(['10000000001 INTERETS - LOGEMENT TEST', '10000000002 INTERETS - LOGEMENT TEST']);
    for (const [i, key] of ['pret-a', 'pret-b'].entries()) p = patch(p, p.lines[i].id, { target: { kind: 'line', key }, checked: true, remember: p.lines[i].suggestedPattern });
    validateImport(d, p, newId);
    const next = [CA_OPERATIONS.loanB, CA_OPERATIONS.loanA].map(o => o.replace('05/12/2026', '05/01/2027').replace('05/12/26', '05/01/27'));
    const q = prepare(d, ca(next));
    expect(q.lines.map(l => [l.row.label.slice(0, 11), l.target])).toEqual([
      ['10000000002', { kind: 'line', key: 'pret-b' }],
      ['10000000001', { kind: 'line', key: 'pret-a' }],
    ]);
  });
});

describe('déjà importée et doublons (spec 0059, RG28 à RG34)', () => {
  it('CA11: le même fichier rechargé est verrouillé, même si le « Libellé Suggéré » a changé', () => {
    const d = budget();
    importAll(d, prepare(d, bb([BB_OPERATIONS[0]])));
    const renamed = BB_OPERATIONS[0].replace('"Café Test"', '"Nouveau Nom"');
    expect(prepare(d, bb([renamed])).lines[0]).toMatchObject({ duplicate: true, existing: false, checked: false });
  });

  const linxoCard = linxoRec('28/12/2026', 'CB SUPERMARCHE', '-50');

  it('CA14: déjà importée via Linxo, la ligne du relevé est un « Doublon » décoché mais cochable', () => {
    const d = budget();
    importAll(d, prepare(d, linxo([linxoCard])));
    const p = prepare(d, ca([CA_OPERATIONS.card]));
    const l = p.lines[0];
    expect(l).toMatchObject({ existing: true, duplicate: false, checked: false });
    expect(lineStates(d, l)).toEqual(['doublon_import']);
    expect(STATE_LABEL.doublon_import).toBe('Doublon');
    expect(previewCounts(d, p)).toMatchObject({ existing: 1, duplicates: 0, incomplete: 0 });
    // « Tout cocher » leaves it alone; checked by hand, it is imported.
    expect(setChecked(p.lines, new Set([l.id]), true)[0].checked).toBe(false);
    expect(validateImport(d, patch(p, l.id, toCourses), newId).expenses).toBe(1);
  });

  it('CA15: une seule opération stockée ne désigne qu’une ligne, celle du même commerçant', () => {
    const d = budget();
    importAll(d, prepare(d, linxo([linxoRec('10/12/2026', 'BOULANGERIE', '-10')])));
    const p = prepare(d, ca([card('10/12/2026', '09/12', 'Epicerie', '10,00'), card('10/12/2026', '09/12', 'Boulangerie', '10,00')]));
    expect(p.lines.map(l => [l.row.label, l.existing])).toEqual([['Epicerie', false], ['Boulangerie', true]]);
  });

  it('RG32: à défaut de commerçant, la date d’achat départage, sinon la première du fichier', () => {
    const d = budget();
    importAll(d, prepare(d, linxo([linxoRec('10/12/2026', 'CB 08/12', '-10')])));
    const p = prepare(d, ca([card('10/12/2026', '09/12', 'Epicerie', '10,00'), card('10/12/2026', '08/12', 'Fleuriste', '10,00')]));
    expect(p.lines.map(l => l.existing)).toEqual([false, true]);
    const none = budget();
    importAll(none, prepare(none, linxo([linxoRec('10/12/2026', 'CB', '-10')])));
    expect(prepare(none, ca([card('10/12/2026', '09/12', 'Epicerie', '10,00'), card('10/12/2026', '08/12', 'Fleuriste', '10,00')])).lines.map(l => l.existing)).toEqual([true, false]);
  });

  it.each([
    ['un jour d’écart', card('27/12/2026', '24/12', 'Super Exemple', '50,00')],
    ['un autre montant', card('28/12/2026', '24/12', 'Super Exemple', '50,01')],
  ])('CA16: %s, pas de « Doublon »', (_, operation) => {
    const d = budget();
    importAll(d, prepare(d, linxo([linxoCard])));
    expect(prepare(d, ca([operation])).lines[0].existing).toBe(false);
  });

  it('CA16: un autre compte, pas de « Doublon »', () => {
    const d = budget();
    importAll(d, prepare(d, linxo([linxoCard])));
    expect(prepare(d, bb([bbLine('2026-12-28', 'CARTE 24/12/26 X CB*0000', 'X', '-50,00', '00000008765', 'BoursoBank (joint)')])).lines[0].existing).toBe(false);
  });

  it('CA25: une ligne Linxo est un « Doublon » d’un relevé, dans le même lot ou plus tard', () => {
    const d = budget();
    const together = prepare(d, ca([CA_OPERATIONS.card]), linxo([linxoCard]));
    expect(find(together, 'Super Exemple').existing).toBe(false);
    expect(find(together, 'CB SUPERMARCHE')).toMatchObject({ existing: true, checked: false });
    importAll(d, together);
    expect(prepare(d, linxo([linxoCard])).lines[0]).toMatchObject({ existing: true, checked: false });
  });

  it('RG34: les deux lignes restent cohérentes quand le Linxo du lot est déjà importé', () => {
    const d = budget();
    importAll(d, prepare(d, linxo([linxoCard])));
    const p = prepare(d, ca([CA_OPERATIONS.card]), linxo([linxoCard]));
    expect(find(p, 'CB SUPERMARCHE')).toMatchObject({ duplicate: true, existing: false });
    expect(find(p, 'Super Exemple')).toMatchObject({ existing: true, checked: false });
  });

  it('CA21: Linxo seul, sans relevé importé, se comporte comme avant', () => {
    const d = budget();
    importAll(d, prepare(d, linxo([linxoCard])));
    const p = prepare(d, linxo([linxoRec('28/12/2026', 'AUTRE TEXTE', '-50')]));
    expect(p.lines[0]).toMatchObject({ existing: false, duplicate: false, similarImported: 'probable' });
  });

  it('une ligne importée pendant la session ne transforme pas sa voisine de même montant en « Doublon »', () => {
    const d = budget();
    const reading = mergeStatements([ca([card('10/12/2026', '09/12', 'Epicerie', '10,00'), card('10/12/2026', '09/12', 'Fleuriste', '10,00')])]);
    const p = prepareImport(d, reading);
    validateImport(d, patch(p, p.lines[0].id, toCourses), newId);
    expect(refreshPreview(d, reading, p).lines.map(l => [l.duplicate, l.existing])).toEqual([[true, false], [false, false]]);
  });
});

describe('données enregistrées (spec 0059, RG18, RG20)', () => {
  it('CA22: ni numéro de compte complet ni nom du titulaire dans les correspondances, et les notes ne deviennent pas une annotation', () => {
    const d = budget();
    d.importAccountLinks = [];
    const reading = mergeStatements([ca([CA_OPERATIONS.loanA])]);
    const row: StatementRow = reading.rows[0];
    const p = prepareImport(d, reading, { [accountPairKey(row.accountName, row.connectionName)]: MAIN_ACCOUNT_ID });
    validateImport(d, patch(p, p.lines[0].id, { target: { kind: 'line', key: 'pret-a' }, checked: true }), newId);
    expect(d.importAccountLinks).toEqual([expect.objectContaining({ accountName: 'Compte de Dépôt (x1234)', connectionName: 'Crédit Agricole' })]);
    expect(JSON.stringify(d.importAccountLinks)).not.toMatch(/00000001234|ALEX/);
    expect(d.transactions[0]).not.toHaveProperty('annotation');
  });
});

import { describe, expect, it } from 'vitest';
import { setAccountStatement } from '../application/checkoff';
import { MAIN_ACCOUNT_ID, defaultBankAccounts } from './bank';
import { emptyData } from './empty';
import { RELEVE_KINDS, releveRows } from './releve';
import { releveToCsv } from './releveCsv';

const M = '2027-01';
const TODAY = '2027-02-10';

function started() {
  const d = emptyData();
  d.firstMonth = M;
  d.accounts = defaultBankAccounts(M);
  d.accounts[0].openingBalance = 1000;
  d.months[M] = { initialized: true, lines: [], alloc: {}, transfersDone: {} };
  return d;
}
const mainLine = (d: ReturnType<typeof started>) =>
  releveToCsv(releveRows(d, M, TODAY), RELEVE_KINDS, s => s).split('\n').find(l => l.startsWith('Compte principal;'));

describe('releveToCsv', () => {
  it('leaves the statement and gap empty when nothing is typed', () => {
    expect(mainLine(started())).toBe('Compte principal;Comptes courants;;1000,00;0,00;0,00;1000,00;31/01/2027;;;to-enter');
  });

  it('writes the statement, its date and the gap with decimal commas', () => {
    const d = started();
    setAccountStatement(d, M, MAIN_ACCOUNT_ID, 1012.5, '2027-01-30', TODAY);
    expect(mainLine(d)).toBe('Compte principal;Comptes courants;;1000,00;0,00;0,00;1000,00;30/01/2027;1012,50;12,50;gap');
  });
});

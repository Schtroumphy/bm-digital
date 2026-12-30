import type { StatementSource } from '../application/ports';
import type { StatementFormat, StatementReading } from '../domain/statement';
import { isBoursoBank, parseBoursoBankStatement } from './boursoBankStatement';
import { isCreditAgricole, parseCreditAgricoleStatement } from './creditAgricoleStatement';
import { decodeStatement, isLinxo, parseLinxoStatement } from './linxoStatement';

/* The exports the application reads, as a `StatementSource` (spec 0059, RG2, RG3): recognizes the format from the header line, then reads. */

const PARSERS: Record<StatementFormat, (text: string) => StatementReading> = {
  linxo: parseLinxoStatement,
  credit_agricole: parseCreditAgricoleStatement,
  boursobank: parseBoursoBankStatement,
};

export function detectFormat(text: string): StatementFormat | undefined {
  if (isBoursoBank(text)) return 'boursobank';
  if (isLinxo(text)) return 'linxo';
  return isCreditAgricole(text) ? 'credit_agricole' : undefined;
}

export function readStatement(bytes: Uint8Array, format?: StatementFormat): StatementReading {
  const text = decodeStatement(bytes);
  if (text.replace(/^\uFEFF/, '').trim() === '') return { rows: [], errors: [], fileError: 'Le fichier est vide.' };
  const used = format ?? detectFormat(text);
  if (!used) return { rows: [], errors: [], fileError: 'Format non reconnu (ni Crédit Agricole, ni BoursoBank, ni Linxo), aucune ligne lue.' };
  return PARSERS[used](text);
}

export const createStatementSource = (): StatementSource => ({ read: readStatement });

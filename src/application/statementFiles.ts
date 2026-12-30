import { accountPairKey, fingerprintOf, type StatementError, type StatementFormat, type StatementReading, type StatementRow } from '../domain/statement';
import type { StatementSource } from './ports';

/*
 * Several statement files chosen at once (spec 0059, RG1 to RG5, RG29). Each file is read on its own, then all the readings are merged
 * into a single one, which the import use cases handle like the reading of one file. Files are kept in memory only.
 */

export interface StatementFile {
  name: string;
  bytes: Uint8Array;
  reading: StatementReading;
}

export const readFile = (source: StatementSource, name: string, bytes: Uint8Array, format?: StatementFormat): StatementFile => ({
  name,
  bytes,
  reading: source.read(bytes, format),
});

/** Whether at least one file could be read: with none, there is no preview. */
export const hasReadableFile = (files: StatementFile[]): boolean => files.some(f => !f.reading.fileError);

/**
 * The readable files as one reading. An operation found in two files of the same format appears once; identical operations of a single
 * file all stay: the number kept is the largest found in one file (RG29).
 */
export function mergeStatements(files: StatementFile[]): StatementReading {
  const rows: StatementRow[] = [];
  const errors: StatementError[] = [];
  const kept = new Map<string, number>();
  files.forEach((file, f) => {
    if (file.reading.fileError) return;
    errors.push(...file.reading.errors.map(e => ({ ...e, file: file.name })));
    const inFile = new Map<string, number>();
    file.reading.rows.forEach((row, i) => {
      // `fingerprintOf` holds the date, the sense, the amount and the raw text; the pair is the account of the file (RG28).
      const key = `${row.format ?? 'linxo'}\u0001${accountPairKey(row.accountName, row.connectionName)}\u0001${fingerprintOf(row)}`;
      const n = (inFile.get(key) ?? 0) + 1;
      inFile.set(key, n);
      if (n <= (kept.get(key) ?? 0)) return;
      kept.set(key, n);
      rows.push({ ...row, id: `${f}:${i}` });
    });
  });
  return { rows, errors };
}

import type { StatementReading } from '../domain/statement';
import type { AnalysisPayload, YearAnalysis } from '../domain/yearAnalysis';
import type { BudgetData } from '../domain/types';

/**
 * Where the budget lives. The application only talks to this port, so the
 * Supabase implementation (the one used by the app) and the localStorage one
 * are interchangeable without touching the screens.
 *
 * - `load` returns `null` only when nothing is stored yet. A read failure
 *   rejects: it is never mistaken for an empty account (spec 0012, RG7).
 * - `save` writes the whole aggregate as far as the caller can tell, and
 *   rejects on failure. Calling it again with the same data retries everything
 *   that is not stored yet.
 */
export interface BudgetRepository {
  load(): Promise<BudgetData | null>;
  save(data: BudgetData): Promise<void>;
}

/** The signed-in user. */
export interface AuthUser {
  id: string;
  email: string;
}

export type SignInResult = 'ok' | 'invalid-credentials';

/**
 * Who is using the app. Sign-up is not offered: the single account is created
 * outside the application (spec 0012, RG2).
 */
export interface AuthService {
  /**
   * Calls `listener` with the current user (or `null`) as soon as it is known,
   * then each time the session starts or ends (sign-out, expired session).
   * Returns the function that stops listening.
   */
  onChange(listener: (user: AuthUser | null) => void): () => void;
  /** Rejects when the service cannot be reached; a wrong e-mail or password is a normal result. */
  signIn(email: string, password: string): Promise<SignInResult>;
  signOut(): Promise<void>;
}

/**
 * Where the lines to import come from (spec 0013). The CSV file of the bank is the first implementation;
 * an automatic bank connection would be another. It never touches the budget: it only reads.
 */
export interface StatementSource {
  /** Reads the bytes of a file. Never throws for a bad file: the problem is in `fileError` or `errors`. */
  read(bytes: Uint8Array): StatementReading;
}

/** Why an analysis could not be read or generated (spec 0058, RG17). */
export type AnalysisFailure = 'limit' | 'auth' | 'network' | 'ai' | 'storage';

/** Thrown by an `AnalysisService`; the code tells the screen which message to show. */
export class AnalysisError extends Error {
  constructor(readonly code: AnalysisFailure) {
    super(code);
    this.name = 'AnalysisError';
  }
}

/**
 * The AI analysis of a year and its cache (spec 0058, RG10, RG14). The Supabase implementation calls an Edge Function that holds the API key;
 * the application never sees the key. Both methods reject with an `AnalysisError`.
 */
export interface AnalysisService {
  /** The stored analysis of a year, or `null`. Never calls the AI (RG14). */
  load(year: number): Promise<YearAnalysis | null>;
  /** Asks for a new analysis from the aggregated report; the service stores it (RG14) and returns it. One call = one generation (RG12). */
  generate(year: number, payload: AnalysisPayload, fingerprint: string): Promise<YearAnalysis>;
}

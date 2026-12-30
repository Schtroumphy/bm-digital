import type { StatementFormat, StatementReading } from '../domain/statement';
import type { AnalysisContent, AnalysisPayload, YearAnalysis } from '../domain/yearAnalysis';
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
 * Where the lines to import come from (spec 0013). The CSV exports of the banks are the first implementation (spec 0059);
 * an automatic bank connection would be another. It never touches the budget: it only reads.
 */
export interface StatementSource {
  /**
   * Reads the bytes of a file. The format is recognised from its header unless it is given (the user's correction, spec 0059, RG2).
   * Never throws for a bad file: the problem is in `fileError` or `errors`.
   */
  read(bytes: Uint8Array, format?: StatementFormat): StatementReading;
}

/** Why an analysis could not be read, generated or stored (spec 0058, RG17). */
export type AnalysisFailure =
  /** `VITE_OLLAMA_MODEL` is not defined: the analysis is not offered. */
  | 'not-configured'
  /** Ollama cannot be reached (not running, or the origin of the app is not allowed by `OLLAMA_ORIGINS`). */
  | 'unreachable'
  /** Ollama answers that the configured model is not downloaded. */
  | 'model-missing'
  /** Ollama failed in another way. */
  | 'failed'
  /** The answer does not have the expected shape (RG13). */
  | 'invalid'
  /** The stored analysis cannot be read. */
  | 'cache-read'
  /** The analysis cannot be written to the cache (RG14). */
  | 'cache-write';

/** Thrown by an `AnalysisGenerator` or an `AnalysisCache`; the code tells the screen which message to show. */
export class AnalysisError extends Error {
  /** `detail`: for `invalid`, what is wrong with the answer of the model (shown to the user, never the answer itself). */
  constructor(readonly code: AnalysisFailure, readonly detail?: string) {
    super(code);
    this.name = 'AnalysisError';
  }
}

/**
 * Writes the analysis of a year from its aggregated payload (spec 0058, RG9, RG10). The first implementation calls a local Ollama from the browser:
 * the payload never leaves the machine. `generate` rejects with an `AnalysisError`.
 */
export interface AnalysisGenerator {
  /** Name of the configured model; null when none is configured (the analysis is then not offered, RG10). */
  readonly model: string | null;
  /** One generation. On an answer that does not fit (RG21) it asks once more before rejecting with `invalid` (RG13). */
  generate(payload: AnalysisPayload): Promise<AnalysisContent>;
}

/** The stored analysis of each year (RG14). Both methods reject with an `AnalysisError`. */
export interface AnalysisCache {
  /** The stored analysis of a year, or `null`. */
  load(year: number): Promise<YearAnalysis | null>;
  /** Stores (or replaces) the analysis of its year. */
  save(analysis: YearAnalysis): Promise<void>;
}

/** The two halves of the analysis, handed to the screens together. */
export interface AnalysisServices {
  generator: AnalysisGenerator;
  cache: AnalysisCache;
}

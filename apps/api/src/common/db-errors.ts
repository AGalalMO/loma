import { BadRequestException, ConflictException } from '@nestjs/common';

interface PgError {
  code?: string;
  constraint?: string;
  cause?: unknown;
}

/** The Postgres error behind a driver or Drizzle error, which wraps it in `cause`. */
function pgError(error: unknown): PgError | undefined {
  let current: unknown = error;
  for (let depth = 0; current && depth < 5; depth++) {
    const candidate = current as PgError;
    if (typeof candidate.code === 'string' && /^[0-9A-Z]{5}$/.test(candidate.code)) return candidate;
    current = candidate.cause;
  }
  return undefined;
}

/**
 * Turns a broken constraint into the answer the client can act on, and rethrows anything else.
 * `messages` maps a constraint name to the message for it, e.g. `users_company_email_key`.
 */
export function rethrowConstraint(error: unknown, messages: Record<string, string>): never {
  const pg = pgError(error);
  const message = pg?.constraint ? messages[pg.constraint] : undefined;
  if (pg?.code === '23505') {
    throw new ConflictException({ message: message ?? 'This already exists', errorCode: 'duplicate' });
  }
  if (pg?.code === '23503') {
    // A reference to a row that isn't there, or that belongs to another company.
    throw new BadRequestException({ message: message ?? 'A referenced record does not exist', errorCode: 'invalid_reference' });
  }
  throw error;
}

/** Escapes `%`, `_` and `\` so user text is matched literally by `ilike`. */
export const escapeLike = (text: string) => text.replace(/[\\%_]/g, (char) => `\\${char}`);

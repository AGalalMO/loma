import { index, jsonb, pgTable, text } from 'drizzle-orm/pg-core';
import { at } from './columns.js';

/**
 * Sign-in sessions for @nestjs/authentication, kept by DatabaseSessionStore.
 * `id` is the SHA-256 of the cookie's token, so a leaked table can't be replayed as cookies.
 * More of the package's tables (refresh tokens for the mobile app, MFA, reset links) join this file
 * when those features are turned on.
 */
export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    createdAt: at('created_at').notNull(),
    expiresAt: at('expires_at').notNull(),
    lastActiveAt: at('last_active_at').notNull(),
    mfa: text('mfa', { enum: ['pending', 'verified'] }),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
  },
  (t) => [index('sessions_user_id_idx').on(t.userId), index('sessions_expires_at_idx').on(t.expiresAt)],
);

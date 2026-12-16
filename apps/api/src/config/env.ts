import { z } from 'zod';

const bool = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.url(),
  WEB_ORIGINS: z
    .string()
    .default('http://localhost:3001')
    .transform((value) => value.split(',').map((origin) => origin.trim()).filter(Boolean)),
  COOKIE_SECURE: bool.default(true),
  TRUST_PROXY: bool.default(false),
  /** Where uploaded files are kept on local disk, when no Blob token is set (development). */
  STORAGE_DIR: z.string().default('.storage'),
  /** A Vercel Blob store's read-write token: uploads go to that (private) store instead of disk. */
  BLOB_READ_WRITE_TOKEN: z.string().min(1).optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** The validated environment. Fails at startup, naming each bad variable, rather than at first use. */
export function env(): Env {
  if (!cached) {
    const result = schema.safeParse(process.env);
    if (!result.success) {
      throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
    }
    cached = result.data;
  }
  return cached;
}

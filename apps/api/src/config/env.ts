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
  /** The web app's public address, for links in emails (offer links, careers pages). Defaults to the first WEB_ORIGINS. */
  PUBLIC_WEB_URL: z.url().optional(),
  /** Email through Resend (resend.com). Without a key, emails are logged as skipped. */
  RESEND_API_KEY: z.string().min(1).optional(),
  /** Sender, e.g. `Loma <jobs@loma.app>`; its domain must be verified in Resend. */
  EMAIL_FROM: z.string().min(3).default('Loma <onboarding@resend.dev>'),
  /**
   * Loma's own sender through an SMTP mailbox (e.g. a Gmail account with an app password: smtp.gmail.com,
   * 465, secure). When set, it is used instead of Resend for companies on Loma's sender.
   */
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().default(465),
  SMTP_SECURE: bool.default(true),
  SMTP_USER: z.string().min(1).optional(),
  SMTP_PASSWORD: z.string().min(1).optional(),
  /** Sender address for SMTP_*; defaults to SMTP_USER. */
  SMTP_FROM: z.string().min(3).optional(),
  /** Resend: companies on Loma's sender send as `<workspace>@MAIL_DOMAIN` (a domain verified in Resend). */
  MAIL_DOMAIN: z.string().min(3).optional(),
  /** Key (any long random string) that encrypts companies' own mailbox passwords. Without it, own-mailbox mode is off. */
  EMAIL_SECRET: z.string().min(32).optional(),
  /** SMS through Twilio. Without all three, SMS are logged as skipped. */
  TWILIO_ACCOUNT_SID: z.string().min(1).optional(),
  TWILIO_AUTH_TOKEN: z.string().min(1).optional(),
  /** A Twilio number or alphanumeric sender id. */
  TWILIO_FROM: z.string().min(1).optional(),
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

import {
  emailSettingsSchema,
  testEmailSchema,
  type DnsRecordDto,
  type DomainStatus,
  type EmailSettingsDto,
  type EmailSettingsValues,
  type TestEmailInput,
  type TestEmailResultDto,
} from '@hrms/shared';
import { Body, ConflictException, Controller, Get, Injectable, Logger, Post, Put } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { and, eq, sql } from 'drizzle-orm';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { AuditService } from '../common/audit.service.js';
import { Messenger, type EmailMessage, type SendResult, type SmtpConfig } from '../common/messaging.js';
import { CorePolicy } from '../common/policies.js';
import { RateLimit, minutes } from '../common/rate-limit.js';
import { env } from '../config/env.js';
import { TenantDb, type Tx } from '../database/database.js';
import { companies, companyEmailSettings } from '../database/schema/index.js';

type Row = typeof companyEmailSettings.$inferSelect;

interface Route {
  from: string;
  replyTo: string | null;
  smtp?: SmtpConfig;
  ready: boolean;
}

interface ResendDomain {
  id: string;
  status: string;
  records?: { type: string; name: string; value: string; priority?: number; status?: string }[];
}

const secretKey = () => {
  const secret = env().EMAIL_SECRET;
  return secret ? createHash('sha256').update(secret).digest() : null;
};

/** AES-256-GCM, stored as base64 `iv.tag.data`. */
function encrypt(plain: string): string {
  const key = secretKey();
  if (!key)
    throw new ConflictException({
      message: 'Own mailbox is not available on this server',
      errorCode: 'smtp_unavailable',
    });
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}

function decrypt(stored: string): string | null {
  const key = secretKey();
  const [iv, tag, data] = stored.split('.').map((part) => Buffer.from(part, 'base64'));
  if (!key || !iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null; // EMAIL_SECRET changed: the company has to enter the password again
  }
}

const sender = (name: string, address: string) => `"${name.replace(/["\\\r\n]/g, '')}" <${address}>`;
const addressOf = (from: string) => /<([^>]+)>/.exec(from)?.[1] ?? from;

const domainStatus = (status: string): DomainStatus =>
  status === 'verified'
    ? 'verified'
    : status === 'failed'
      ? 'failed'
      : status === 'not_started'
        ? 'not_started'
        : 'pending';

const records = (domain: ResendDomain): DnsRecordDto[] =>
  (domain.records ?? []).map((r) => ({
    type: r.type,
    name: r.name,
    value: r.value,
    priority: r.priority ?? null,
    status: r.status ?? null,
  }));

/**
 * How each company's emails go out:
 * - platform: Loma's sender (its SMTP mailbox, else Resend) with the company's name; replies to the company.
 * - domain: the company's own domain, registered with Resend; until verified, the platform sender is used.
 * - smtp: the company's own mailbox; its password is kept encrypted.
 */
@Injectable()
export class CompanyMailer {
  private readonly log = new Logger(CompanyMailer.name);

  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly messenger: Messenger,
  ) {}

  /** Sends one email as the company. Never throws. */
  async send(companyId: string, message: Omit<EmailMessage, 'from' | 'smtp'>): Promise<SendResult> {
    try {
      const route = await this.db.runFor(companyId, (tx) => this.route(tx, companyId));
      if (!route.ready) return { status: 'skipped', error: 'Email is not set up' };
      return await this.messenger.email({
        ...message,
        from: route.from,
        replyTo: message.replyTo ?? route.replyTo ?? undefined,
        smtp: route.smtp,
      });
    } catch (error) {
      this.log.error('Could not send a company email', error instanceof Error ? error.stack : error);
      return { status: 'failed', error: error instanceof Error ? error.message : String(error) };
    }
  }

  async ready(companyId: string): Promise<boolean> {
    return (await this.db.runFor(companyId, (tx) => this.route(tx, companyId))).ready;
  }

  private async route(tx: Tx, companyId: string, row?: Row | null): Promise<Route> {
    const [company] = await tx
      .select({ name: companies.name, slug: companies.slug })
      .from(companies)
      .where(eq(companies.id, companyId));
    if (row === undefined) [row] = await tx.select().from(companyEmailSettings);
    const name = row?.senderName ?? company?.name ?? 'Loma';
    const replyTo = row?.replyTo ?? null;
    const config = env();

    if (row?.mode === 'smtp' && row.smtpHost && row.smtpPort && row.smtpUser && row.smtpPasswordEnc) {
      const password = decrypt(row.smtpPasswordEnc);
      if (password) {
        return {
          from: sender(name, row.smtpFrom ?? row.smtpUser),
          replyTo,
          ready: true,
          smtp: {
            host: row.smtpHost,
            port: row.smtpPort,
            secure: row.smtpSecure,
            user: row.smtpUser,
            password,
          },
        };
      }
    }
    if (row?.mode === 'domain' && row.domain && row.domainStatus === 'verified' && config.RESEND_API_KEY) {
      return { from: sender(name, `${row.fromLocal}@${row.domain}`), replyTo, ready: true };
    }
    const platform = this.messenger.platformSmtp;
    if (platform) return { from: sender(name, platform.from), replyTo, ready: true, smtp: platform };
    const address = config.MAIL_DOMAIN
      ? `${company?.slug ?? 'mail'}@${config.MAIL_DOMAIN}`
      : addressOf(config.EMAIL_FROM);
    return { from: sender(name, address), replyTo, ready: !!config.RESEND_API_KEY };
  }

  get(): Promise<EmailSettingsDto> {
    return this.db.run(async (tx, companyId) => this.dto(tx, companyId));
  }

  private async dto(tx: Tx, companyId: string): Promise<EmailSettingsDto> {
    const [row] = await tx.select().from(companyEmailSettings);
    const route = await this.route(tx, companyId, row ?? null);
    const config = env();
    return {
      mode: row?.mode ?? 'platform',
      senderName: row?.senderName ?? null,
      replyTo: row?.replyTo ?? null,
      domain: row?.domain ?? null,
      fromLocal: row?.fromLocal ?? 'careers',
      domainStatus: row?.domainStatus ?? null,
      dnsRecords: row?.dnsRecords ?? [],
      smtpHost: row?.smtpHost ?? null,
      smtpPort: row?.smtpPort ?? null,
      smtpSecure: row?.smtpSecure ?? false,
      smtpUser: row?.smtpUser ?? null,
      smtpPasswordSet: !!row?.smtpPasswordEnc,
      smtpFrom: row?.smtpFrom ?? null,
      sendsAs: route.from,
      domainAvailable: !!config.RESEND_API_KEY,
      smtpAvailable: !!config.EMAIL_SECRET,
      ready: route.ready,
      version: row?.version ?? null,
    };
  }

  async save(input: EmailSettingsValues): Promise<EmailSettingsDto> {
    const [current] = await this.db.run((tx) => tx.select().from(companyEmailSettings));
    const config = env();

    let smtpPasswordEnc = current?.smtpPasswordEnc ?? null;
    if (input.mode === 'smtp') {
      if (!config.EMAIL_SECRET)
        throw new ConflictException({
          message: 'Own mailbox is not available on this server',
          errorCode: 'smtp_unavailable',
        });
      if (input.smtpPassword) smtpPasswordEnc = encrypt(input.smtpPassword);
      if (!smtpPasswordEnc)
        throw new ConflictException({
          message: 'Enter the mailbox password',
          errorCode: 'password_required',
        });
    }

    // Register the domain with Resend when it is new or changed; drop the one it replaces.
    let domain = {
      resendDomainId: current?.resendDomainId ?? null,
      domainStatus: current?.domainStatus ?? null,
      dnsRecords: current?.dnsRecords ?? [],
    };
    let dropDomainId: string | null = null;
    if (
      input.mode === 'domain' &&
      input.domain &&
      (input.domain !== current?.domain || !current?.resendDomainId)
    ) {
      if (!config.RESEND_API_KEY)
        throw new ConflictException({
          message: 'Own domain is not available on this server',
          errorCode: 'domain_unavailable',
        });
      let created: ResendDomain;
      try {
        created = await this.messenger.resend<ResendDomain>('POST', '/domains', { name: input.domain });
      } catch (error) {
        throw new ConflictException({
          message: `The email provider refused the domain: ${error instanceof Error ? error.message : String(error)}`,
          errorCode: 'domain_refused',
        });
      }
      dropDomainId = current?.resendDomainId ?? null;
      domain = {
        resendDomainId: created.id,
        domainStatus: domainStatus(created.status),
        dnsRecords: records(created),
      };
    }

    const { version, smtpPassword: _password, ...values } = input;
    const row = { ...values, ...domain, smtpPasswordEnc };
    const result = await this.db.run(async (tx, companyId) => {
      if (version === null) {
        if (current)
          throw new ConflictException({
            message: 'Someone else changed this',
            errorCode: 'version_conflict',
          });
        await tx.insert(companyEmailSettings).values({ ...row, companyId });
      } else {
        const updated = await tx
          .update(companyEmailSettings)
          .set({ ...row, version: sql`${companyEmailSettings.version} + 1`, updatedAt: new Date() })
          .where(
            and(eq(companyEmailSettings.companyId, companyId), eq(companyEmailSettings.version, version)),
          )
          .returning({ companyId: companyEmailSettings.companyId });
        if (!updated.length)
          throw new ConflictException({
            message: 'Someone else changed this',
            errorCode: 'version_conflict',
          });
      }
      await this.audit.record(tx, {
        action: 'email_settings.updated',
        entityType: 'company',
        entityId: companyId,
        changes: { ...values, smtpPassword: input.smtpPassword ? '(changed)' : undefined },
      });
      return this.dto(tx, companyId);
    });
    if (dropDomainId)
      await this.messenger.resend('DELETE', `/domains/${dropDomainId}`).catch(() => undefined);
    return result;
  }

  /** Asks Resend to check the DNS records again and stores the answer. */
  async verifyDomain(): Promise<EmailSettingsDto> {
    const [current] = await this.db.run((tx) => tx.select().from(companyEmailSettings));
    if (current?.mode !== 'domain' || !current.resendDomainId) {
      throw new ConflictException({ message: 'Save a domain first', errorCode: 'no_domain' });
    }
    let found: ResendDomain;
    try {
      await this.messenger.resend('POST', `/domains/${current.resendDomainId}/verify`);
      found = await this.messenger.resend<ResendDomain>('GET', `/domains/${current.resendDomainId}`);
    } catch (error) {
      throw new ConflictException({
        message: `The email provider could not check the domain: ${error instanceof Error ? error.message : String(error)}`,
        errorCode: 'domain_refused',
      });
    }
    return this.db.run(async (tx, companyId) => {
      await tx
        .update(companyEmailSettings)
        .set({ domainStatus: domainStatus(found.status), dnsRecords: records(found), updatedAt: new Date() })
        .where(eq(companyEmailSettings.companyId, companyId));
      return this.dto(tx, companyId);
    });
  }

  async test(input: TestEmailInput): Promise<TestEmailResultDto> {
    return this.send(this.db.companyId(), {
      to: input.to,
      subject: 'Loma test email',
      text: 'This is a test email from Loma. If you can read it, your company email settings work.',
    });
  }
}

@Controller('company/email')
export class CompanyEmailController {
  constructor(private readonly mailer: CompanyMailer) {}

  @Get()
  @Can(CorePolicy, 'manageCompany')
  get() {
    return this.mailer.get();
  }

  @Put()
  @Can(CorePolicy, 'manageCompany')
  save(@Body({ schema: emailSettingsSchema }) body: EmailSettingsValues) {
    return this.mailer.save(body);
  }

  @Post('verify-domain')
  @Can(CorePolicy, 'manageCompany')
  verifyDomain() {
    return this.mailer.verifyDomain();
  }

  @Post('test')
  @Can(CorePolicy, 'manageCompany')
  @RateLimit({ default: { limit: 10, ttlMs: minutes(15) } })
  test(@Body({ schema: testEmailSchema }) body: TestEmailInput) {
    return this.mailer.test(body);
  }
}

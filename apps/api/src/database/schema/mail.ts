import type { DnsRecordDto, DomainStatus, EmailMode } from '@hrms/shared';
import { boolean, integer, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { stamps, tenantIsolation } from './columns.js';
import { companies } from './core.js';

/** How a company's emails are sent. One row per company; until it exists, Loma's sender with the company name. */
export const companyEmailSettings = pgTable(
  'company_email_settings',
  {
    companyId: uuid('company_id')
      .primaryKey()
      .references(() => companies.id, { onDelete: 'cascade' }),
    mode: text('mode').$type<EmailMode>().notNull().default('platform'),
    senderName: text('sender_name'),
    replyTo: text('reply_to'),
    /** Own domain, registered with Resend (`resendDomainId`); usable once `domainStatus` is verified. */
    domain: text('domain'),
    fromLocal: text('from_local').notNull().default('careers'),
    resendDomainId: text('resend_domain_id'),
    domainStatus: text('domain_status').$type<DomainStatus>(),
    dnsRecords: jsonb('dns_records').$type<DnsRecordDto[]>().notNull().default([]),
    /** Own mailbox. The password is encrypted with EMAIL_SECRET (AES-256-GCM), never returned. */
    smtpHost: text('smtp_host'),
    smtpPort: integer('smtp_port'),
    smtpSecure: boolean('smtp_secure').notNull().default(false),
    smtpUser: text('smtp_user'),
    smtpPasswordEnc: text('smtp_password_enc'),
    smtpFrom: text('smtp_from'),
    ...stamps(),
  },
  () => [tenantIsolation('company_email_settings')],
).enableRLS();

import { CompanyMailer } from '../company/email.js';
import {
  MESSAGE_CHANNELS,
  MESSAGE_KEYS,
  type Locale,
  type MessageChannel,
  type MessageKey,
  type MessageTemplateDto,
  type MessageTemplateInput,
} from '@hrms/shared';
import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { AuditService } from '../common/audit.service.js';
import { Messenger, publicWebUrl, type EmailAttachment, type SendResult } from '../common/messaging.js';
import { updateVersioned } from '../common/versioned.js';
import { TenantDb, type Tx } from '../database/database.js';
import {
  candidates,
  companies,
  employees,
  interviewPanel,
  interviews,
  jobApplications,
  jobOpenings,
  messageLog,
  messageTemplates,
  payrollSettings,
  users,
} from '../database/schema/index.js';

type Template = { subject: string | null; body: string; enabled: boolean };

const SIGN_EN = '\n\n{{companyName}} recruiting team';
const SIGN_AR = '\n\nفريق التوظيف في {{companyName}}';

/** Built-in wording, in the company's default language, until the company saves its own. */
const DEFAULTS: Record<Locale, Record<MessageKey, Record<MessageChannel, Template>>> = {
  en: {
    application_received: {
      email: {
        subject: 'We received your application for {{jobTitle}}',
        body:
          'Hi {{candidateName}},\n\nThank you for applying for {{jobTitle}} at {{companyName}}. We will review your application and get back to you.' +
          SIGN_EN,
        enabled: true,
      },
      sms: {
        subject: null,
        body: '{{companyName}}: we received your application for {{jobTitle}}. Thank you!',
        enabled: true,
      },
    },
    interview_invite: {
      email: {
        subject: 'Interview for {{jobTitle}} at {{companyName}}',
        body:
          'Hi {{candidateName}},\n\nYou are invited to an interview for {{jobTitle}}.\n\nWhen: {{interviewTime}}\nWhere: {{interviewLocation}}\n\nThe calendar invite is attached. Reply to this email if you need another time.' +
          SIGN_EN,
        enabled: true,
      },
      sms: {
        subject: null,
        body: '{{companyName}}: interview for {{jobTitle}} on {{interviewTime}}, {{interviewLocation}}.',
        enabled: true,
      },
    },
    rejection: {
      email: {
        subject: 'Your application for {{jobTitle}}',
        body:
          'Hi {{candidateName}},\n\nThank you for your interest in {{jobTitle}} at {{companyName}}. After careful review, we have decided not to move forward with your application.\n\nWe wish you the best in your search.' +
          SIGN_EN,
        enabled: true,
      },
      sms: {
        subject: null,
        body: '{{companyName}}: thank you for applying for {{jobTitle}}. We will not move forward this time.',
        enabled: false,
      },
    },
    offer: {
      email: {
        subject: 'Your offer from {{companyName}}',
        body:
          'Hi {{candidateName}},\n\nWe are happy to offer you the position of {{jobTitle}} at {{companyName}}.\n\nSalary: {{offerSalary}}\nStart date: {{offerStartDate}}\n\nView and respond to your offer here: {{offerLink}}' +
          SIGN_EN,
        enabled: true,
      },
      sms: {
        subject: null,
        body: '{{companyName}}: you have a job offer for {{jobTitle}}. View and respond: {{offerLink}}',
        enabled: true,
      },
    },
  },
  ar: {
    application_received: {
      email: {
        subject: 'استلمنا طلبك لوظيفة {{jobTitle}}',
        body:
          'مرحبًا {{candidateName}}،\n\nشكرًا لتقدمك لوظيفة {{jobTitle}} في {{companyName}}. سنراجع طلبك ونتواصل معك.' +
          SIGN_AR,
        enabled: true,
      },
      sms: {
        subject: null,
        body: '{{companyName}}: استلمنا طلبك لوظيفة {{jobTitle}}. شكرًا لك!',
        enabled: true,
      },
    },
    interview_invite: {
      email: {
        subject: 'مقابلة لوظيفة {{jobTitle}} في {{companyName}}',
        body:
          'مرحبًا {{candidateName}}،\n\nندعوك لمقابلة لوظيفة {{jobTitle}}.\n\nالموعد: {{interviewTime}}\nالمكان: {{interviewLocation}}\n\nمرفق دعوة التقويم. إذا احتجت موعدًا آخر فرُدّ على هذه الرسالة.' +
          SIGN_AR,
        enabled: true,
      },
      sms: {
        subject: null,
        body: '{{companyName}}: مقابلة لوظيفة {{jobTitle}} في {{interviewTime}}، {{interviewLocation}}.',
        enabled: true,
      },
    },
    rejection: {
      email: {
        subject: 'طلبك لوظيفة {{jobTitle}}',
        body:
          'مرحبًا {{candidateName}}،\n\nشكرًا لاهتمامك بوظيفة {{jobTitle}} في {{companyName}}. بعد المراجعة قررنا عدم المضي قدمًا في طلبك هذه المرة.\n\nنتمنى لك التوفيق.' +
          SIGN_AR,
        enabled: true,
      },
      sms: {
        subject: null,
        body: '{{companyName}}: شكرًا لتقدمك لوظيفة {{jobTitle}}. لن نمضي قدمًا هذه المرة.',
        enabled: false,
      },
    },
    offer: {
      email: {
        subject: 'عرض عمل من {{companyName}}',
        body:
          'مرحبًا {{candidateName}}،\n\nيسعدنا أن نعرض عليك وظيفة {{jobTitle}} في {{companyName}}.\n\nالراتب: {{offerSalary}}\nتاريخ البدء: {{offerStartDate}}\n\nاطّلع على العرض ورُدّ عليه من هنا: {{offerLink}}' +
          SIGN_AR,
        enabled: true,
      },
      sms: {
        subject: null,
        body: '{{companyName}}: لديك عرض عمل لوظيفة {{jobTitle}}. اطّلع عليه ورُدّ: {{offerLink}}',
        enabled: true,
      },
    },
  },
};

const render = (text: string, vars: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (whole, name: string) => vars[name] ?? whole);

interface Outgoing {
  channel: MessageChannel;
  recipient: string | null;
  subject: string | null;
  body: string;
  attachments?: EmailAttachment[];
}

/** Candidate emails and SMS: templates per company, sending, and the log on each application. */
@Injectable()
export class RecruitmentMessages {
  private readonly log = new Logger(RecruitmentMessages.name);

  constructor(
    private readonly db: TenantDb,
    private readonly messenger: Messenger,
    private readonly audit: AuditService,
    private readonly mailer: CompanyMailer,
  ) {}

  emailReady(companyId: string) {
    return this.mailer.ready(companyId);
  }

  get smsReady() {
    return this.messenger.smsReady;
  }

  listTemplates(): Promise<MessageTemplateDto[]> {
    return this.db.run(async (tx, companyId) => {
      const locale = await localeOf(tx, companyId);
      const saved = await tx.select().from(messageTemplates);
      return MESSAGE_KEYS.flatMap((key) =>
        MESSAGE_CHANNELS.map((channel) => {
          const row = saved.find((t) => t.key === key && t.channel === channel);
          const base = row ?? DEFAULTS[locale][key][channel];
          return {
            key,
            channel,
            subject: base.subject,
            body: base.body,
            enabled: base.enabled,
            version: row?.version ?? null,
          };
        }),
      );
    });
  }

  saveTemplate(
    key: MessageKey,
    channel: MessageChannel,
    input: MessageTemplateInput,
  ): Promise<MessageTemplateDto> {
    const { version, ...values } = input;
    return this.db.run(async (tx, companyId) => {
      const [row] = await tx
        .select()
        .from(messageTemplates)
        .where(and(eq(messageTemplates.key, key), eq(messageTemplates.channel, channel)));
      let saved: typeof messageTemplates.$inferSelect;
      if (row) {
        saved = await updateVersioned(tx, messageTemplates, row.id, version ?? 0, values);
      } else {
        if (version !== null)
          throw new ConflictException({
            message: 'Someone changed this first',
            errorCode: 'version_conflict',
          });
        [saved] = (await tx
          .insert(messageTemplates)
          .values({ ...values, key, channel, companyId })
          .returning()) as [typeof messageTemplates.$inferSelect];
      }
      await this.audit.record(tx, {
        action: 'message_template.saved',
        entityType: 'message_template',
        entityId: saved.id,
        changes: input,
      });
      return {
        key,
        channel,
        subject: saved.subject,
        body: saved.body,
        enabled: saved.enabled,
        version: saved.version,
      };
    });
  }

  /**
   * Sends one kind of message about an application by every enabled channel, then logs each. Runs after
   * the change that caused it is saved, and never throws: a message that can't go out is logged instead.
   */
  async notify(
    companyId: string,
    key: MessageKey,
    applicationId: string,
    interviewId?: string,
  ): Promise<void> {
    try {
      const plan = await this.db.runFor(companyId, (tx) =>
        this.prepare(tx, companyId, key, applicationId, interviewId),
      );
      if (!plan) return;
      const results: { message: Outgoing; result: SendResult }[] = [];
      for (const message of plan.messages) {
        const result: SendResult = !message.recipient
          ? { status: 'skipped', error: 'No address' }
          : message.channel === 'email'
            ? await this.mailer.send(companyId, {
                to: message.recipient,
                subject: message.subject ?? '',
                text: message.body,
                attachments: message.attachments,
              })
            : await this.messenger.sms({ to: message.recipient, text: message.body });
        results.push({ message, result });
      }
      if (!results.length) return;
      await this.db.runFor(companyId, (tx) =>
        tx.insert(messageLog).values(
          results.map(({ message, result }) => ({
            companyId,
            candidateId: plan.candidateId,
            applicationId,
            key,
            channel: message.channel,
            recipient: message.recipient ?? '—',
            subject: message.subject,
            body: message.body,
            status: result.status,
            error: result.error,
          })),
        ),
      );
    } catch (error) {
      this.log.error(
        `Could not send ${key} for application ${applicationId}`,
        error instanceof Error ? error.stack : error,
      );
    }
  }

  /**
   * Emails each interviewer (work email, else their login email) the interview with a calendar invite.
   * Fixed wording in the company's language; logged on the server only, as it isn't about the candidate.
   */
  async notifyPanel(companyId: string, interviewId: string, employeeIds?: string[]): Promise<void> {
    try {
      const plan = await this.db.runFor(companyId, async (tx) => {
        const [row] = await tx
          .select({
            interview: interviews,
            firstName: candidates.firstName,
            lastName: candidates.lastName,
            jobTitle: jobOpenings.title,
          })
          .from(interviews)
          .innerJoin(jobApplications, eq(jobApplications.id, interviews.applicationId))
          .innerJoin(candidates, eq(candidates.id, jobApplications.candidateId))
          .innerJoin(jobOpenings, eq(jobOpenings.id, jobApplications.jobId))
          .where(eq(interviews.id, interviewId));
        if (!row) return null;
        const panel = await tx
          .select({ firstName: employees.firstName, workEmail: employees.workEmail, loginEmail: users.email })
          .from(interviewPanel)
          .innerJoin(employees, eq(employees.id, interviewPanel.employeeId))
          .leftJoin(users, eq(users.id, employees.userId))
          .where(
            and(
              eq(interviewPanel.interviewId, interviewId),
              employeeIds?.length ? inArray(interviewPanel.employeeId, employeeIds) : undefined,
            ),
          );
        const [company] = await tx
          .select({ name: companies.name, timezone: companies.timezone, locale: companies.defaultLocale })
          .from(companies)
          .where(eq(companies.id, companyId));
        return { ...row, panel, company };
      });
      if (!plan) return;
      const locale: Locale = plan.company?.locale ?? 'en';
      const { interview } = plan;
      const candidate = `${plan.firstName} ${plan.lastName}`;
      const when = new Intl.DateTimeFormat(locale, {
        dateStyle: 'full',
        timeStyle: 'short',
        timeZone: plan.company?.timezone ?? 'UTC',
      }).format(interview.scheduledAt);
      const cancelled = interview.status === 'cancelled';
      const invite = calendarInvite({
        uid: `${interview.id}-panel@loma`,
        sequence: interview.version,
        start: interview.scheduledAt,
        minutes: interview.durationMinutes,
        summary: `${candidate} · ${plan.jobTitle}`,
        location: interview.location ?? '',
        cancelled,
      });
      for (const person of plan.panel) {
        const to = person.workEmail ?? person.loginEmail;
        if (!to) continue;
        const text =
          locale === 'ar'
            ? cancelled
              ? `مرحبًا ${person.firstName}،\n\nأُلغيت مقابلة ${candidate} لوظيفة ${plan.jobTitle} (${when}).`
              : `مرحبًا ${person.firstName}،\n\nأنت في لجنة مقابلة ${candidate} لوظيفة ${plan.jobTitle}.\n\nالموعد: ${when}\nالمكان: ${interview.location ?? '—'}\n\nسيرته الذاتية وبطاقة التقييم في Loma ضمن «مقابلاتي».`
            : cancelled
              ? `Hi ${person.firstName},\n\nThe interview with ${candidate} for ${plan.jobTitle} (${when}) was cancelled.`
              : `Hi ${person.firstName},\n\nYou are on the panel to interview ${candidate} for ${plan.jobTitle}.\n\nWhen: ${when}\nWhere: ${interview.location ?? '—'}\n\nTheir CV and your scorecard are in Loma under My interviews.`;
        const subject =
          locale === 'ar'
            ? `${cancelled ? 'إلغاء: ' : ''}مقابلة ${candidate} · ${plan.jobTitle}`
            : `${cancelled ? 'Cancelled: ' : ''}Interview: ${candidate} · ${plan.jobTitle}`;
        const result = await this.mailer.send(companyId, {
          to,
          subject,
          text,
          attachments: [
            {
              filename: 'interview.ics',
              contentType: `text/calendar; method=${cancelled ? 'CANCEL' : 'REQUEST'}`,
              content: invite,
            },
          ],
        });
        if (result.status === 'failed')
          this.log.warn(`Interview email to a panelist failed: ${result.error}`);
      }
    } catch (error) {
      this.log.error(
        `Could not email the panel of interview ${interviewId}`,
        error instanceof Error ? error.stack : error,
      );
    }
  }

  private async prepare(
    tx: Tx,
    companyId: string,
    key: MessageKey,
    applicationId: string,
    interviewId?: string,
  ) {
    const [row] = await tx
      .select({ app: jobApplications, candidate: candidates, jobTitle: jobOpenings.title })
      .from(jobApplications)
      .innerJoin(candidates, eq(candidates.id, jobApplications.candidateId))
      .innerJoin(jobOpenings, eq(jobOpenings.id, jobApplications.jobId))
      .where(eq(jobApplications.id, applicationId));
    if (!row) return null;
    const [company] = await tx
      .select({ name: companies.name, timezone: companies.timezone, locale: companies.defaultLocale })
      .from(companies)
      .where(eq(companies.id, companyId));
    const locale: Locale = company?.locale ?? 'en';
    const timeZone = company?.timezone ?? 'UTC';
    const [interview] = interviewId
      ? await tx.select().from(interviews).where(eq(interviews.id, interviewId))
      : [];
    const [pay] = await tx.select({ currency: payrollSettings.currency }).from(payrollSettings);
    const saved = await tx.select().from(messageTemplates).where(eq(messageTemplates.key, key));

    const vars: Record<string, string> = {
      candidateName: `${row.candidate.firstName} ${row.candidate.lastName}`,
      jobTitle: row.jobTitle,
      companyName: company?.name ?? '',
      interviewTime: interview
        ? new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeStyle: 'short', timeZone }).format(
            interview.scheduledAt,
          )
        : '',
      interviewLocation: interview?.location ?? '',
      offerLink: row.app.offerToken ? `${publicWebUrl()}/offer/${row.app.offerToken}` : '',
      offerSalary:
        row.app.offerSalary != null
          ? `${new Intl.NumberFormat(locale).format(row.app.offerSalary)}${pay?.currency ? ` ${pay.currency}` : ''}`
          : '',
      offerStartDate: row.app.offerStartDate
        ? new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
            new Date(`${row.app.offerStartDate}T00:00:00Z`),
          )
        : '',
    };

    const messages: Outgoing[] = [];
    for (const channel of MESSAGE_CHANNELS) {
      const template = saved.find((t) => t.channel === channel) ?? DEFAULTS[locale][key][channel];
      if (!template.enabled) continue;
      const message: Outgoing = {
        channel,
        recipient: channel === 'email' ? row.candidate.email : row.candidate.phone,
        subject: template.subject ? render(template.subject, vars) : null,
        body: render(template.body, vars),
      };
      if (channel === 'email' && interview) {
        message.attachments = [
          {
            filename: 'interview.ics',
            contentType: 'text/calendar; method=REQUEST',
            content: calendarInvite({
              uid: `${interview.id}@loma`,
              sequence: interview.version,
              start: interview.scheduledAt,
              minutes: interview.durationMinutes,
              summary: `${row.jobTitle} · ${company?.name ?? ''}`,
              location: interview.location ?? '',
              cancelled: interview.status === 'cancelled',
            }),
          },
        ];
      }
      messages.push(message);
    }
    return { candidateId: row.candidate.id, messages };
  }
}

async function localeOf(tx: Tx, companyId: string): Promise<Locale> {
  const [row] = await tx
    .select({ locale: companies.defaultLocale })
    .from(companies)
    .where(eq(companies.id, companyId));
  return row?.locale ?? 'en';
}

/** An iCalendar invite; the same `uid` with a higher `sequence` updates it in the candidate's calendar. */
function calendarInvite(event: {
  uid: string;
  sequence: number;
  start: Date;
  minutes: number;
  summary: string;
  location: string;
  cancelled: boolean;
}) {
  const stamp = (d: Date) =>
    d
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}/, '');
  const escape = (text: string) => text.replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Loma//Recruitment//EN',
    `METHOD:${event.cancelled ? 'CANCEL' : 'REQUEST'}`,
    'BEGIN:VEVENT',
    `UID:${event.uid}`,
    `SEQUENCE:${event.sequence}`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(event.start)}`,
    `DTEND:${stamp(new Date(event.start.getTime() + event.minutes * 60_000))}`,
    `SUMMARY:${escape(event.summary)}`,
    `LOCATION:${escape(event.location)}`,
    `STATUS:${event.cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

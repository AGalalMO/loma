import { Injectable, Logger } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { env } from '../config/env.js';

export interface SendResult {
  status: 'sent' | 'failed' | 'skipped';
  error: string | null;
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  /** `Name <address>`; defaults to EMAIL_FROM. */
  from?: string;
  replyTo?: string;
  attachments?: EmailAttachment[];
  /** Send through this mailbox instead of Resend. */
  smtp?: SmtpConfig;
}

export interface EmailAttachment {
  filename: string;
  /** Plain text content (e.g. an .ics invite). */
  content: string;
  contentType: string;
}

/**
 * Sends email (Resend) and SMS (Twilio) over their HTTP APIs, so no SDK is needed. A channel without
 * credentials answers `skipped`; a failure answers `failed` with the reason. Never throws: a message
 * that can't go out must not undo the change that caused it.
 */
@Injectable()
export class Messenger {
  private readonly log = new Logger(Messenger.name);

  /** Loma's own sender can send: a platform SMTP mailbox or a Resend key. */
  get emailReady() {
    return !!(this.platformSmtp || env().RESEND_API_KEY);
  }

  get smsReady() {
    const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM } = env();
    return !!(TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN && TWILIO_FROM);
  }

  /** Loma's own SMTP mailbox (e.g. Gmail), from SMTP_*. */
  get platformSmtp(): (SmtpConfig & { from: string }) | null {
    const c = env();
    if (!c.SMTP_HOST || !c.SMTP_USER || !c.SMTP_PASSWORD) return null;
    return {
      host: c.SMTP_HOST,
      port: c.SMTP_PORT,
      secure: c.SMTP_SECURE,
      user: c.SMTP_USER,
      password: c.SMTP_PASSWORD,
      from: c.SMTP_FROM ?? c.SMTP_USER,
    };
  }

  async email(message: EmailMessage): Promise<SendResult> {
    if (message.smtp) return this.viaSmtp(message, message.smtp);
    const config = env();
    if (!config.RESEND_API_KEY) return { status: 'skipped', error: 'Email is not set up' };
    return this.post('https://api.resend.com/emails', {
      headers: { authorization: `Bearer ${config.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: message.from ?? config.EMAIL_FROM,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        reply_to: message.replyTo,
        attachments: message.attachments?.map((a) => ({
          filename: a.filename,
          content: Buffer.from(a.content).toString('base64'),
          content_type: a.contentType,
        })),
      }),
    });
  }

  private async viaSmtp(message: EmailMessage, smtp: SmtpConfig): Promise<SendResult> {
    try {
      const transport = createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        auth: { user: smtp.user, pass: smtp.password },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });
      await transport.sendMail({
        from: message.from ?? smtp.user,
        to: message.to,
        subject: message.subject,
        text: message.text,
        replyTo: message.replyTo,
        attachments: message.attachments?.map((a) => ({
          filename: a.filename,
          content: a.content,
          contentType: a.contentType,
        })),
      });
      return { status: 'sent', error: null };
    } catch (caught) {
      const error = caught instanceof Error ? caught.message : String(caught);
      this.log.warn(`SMTP send through ${smtp.host} failed: ${error}`);
      return { status: 'failed', error: error.slice(0, 300) };
    }
  }

  /** Resend's management API (domains). Throws on failure, unlike sending. */
  async resend<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const key = env().RESEND_API_KEY;
    if (!key) throw new Error('RESEND_API_KEY is not set');
    const response = await fetch(`https://api.resend.com${path}`, {
      method,
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(10_000),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${response.status} ${text.slice(0, 300)}`);
    return (text ? JSON.parse(text) : {}) as T;
  }

  async sms(message: { to: string; text: string }): Promise<SendResult> {
    const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from } = env();
    if (!sid || !token || !from) return { status: 'skipped', error: 'SMS is not set up' };
    return this.post(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      headers: {
        authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: message.to, From: from, Body: message.text }).toString(),
    });
  }

  private async post(
    url: string,
    init: { headers: Record<string, string>; body: string },
  ): Promise<SendResult> {
    try {
      const response = await fetch(url, { method: 'POST', ...init, signal: AbortSignal.timeout(10_000) });
      if (response.ok) return { status: 'sent', error: null };
      const error = `${response.status} ${(await response.text()).slice(0, 300)}`;
      this.log.warn(`Message to ${new URL(url).host} failed: ${error}`);
      return { status: 'failed', error };
    } catch (caught) {
      return { status: 'failed', error: caught instanceof Error ? caught.message : String(caught) };
    }
  }
}

/** The web app's address, for links sent to people. */
export const publicWebUrl = () =>
  (env().PUBLIC_WEB_URL ?? env().WEB_ORIGINS[0] ?? 'http://localhost:3001').replace(/\/$/, '');

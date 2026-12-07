import nodemailer, { Transporter } from 'nodemailer';
import mongoose from 'mongoose';
import { config } from '../config/environment';
import { EmailLogModel } from '../models/EmailLog';
import { redactEmail } from './tokenService';
import { RenderedEmail } from './emailTemplates';

export interface EmailSendResult {
  delivered: boolean;
  status: 'accepted' | 'failed' | 'skipped_unconfigured' | 'deduplicated';
  messageId?: string;
  attempts: number;
  errorCode?: string;
  errorMessage?: string;
  note: string;
}

export interface EmailHealthStatus {
  configured: boolean;
  provider: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  senderConfigured: boolean;
  senderIdentity: string | null;
  verified: boolean;
  lastCheckedAt: string | null;
  lastError: string | null;
}

const TRANSIENT_ERROR_CODES = new Set([
  'ETIMEDOUT',
  'ECONNRESET',
  'ECONNREFUSED',
  'EPIPE',
  'ESOCKET',
  'EAI_AGAIN',
  'ENOTFOUND',
]);

function isTransientSmtpError(err: any): boolean {
  const code = String(err?.code || '').toUpperCase();
  const responseCode = Number(err?.responseCode || 0);
  if (TRANSIENT_ERROR_CODES.has(code)) return true;
  if (responseCode >= 400 && responseCode < 500) return true;
  const msg = String(err?.message || '').toLowerCase();
  return msg.includes('timeout') || msg.includes('temporarily') || msg.includes('try again');
}

class EmailService {
  private customTransporter: Transporter | null = null;
  private cachedTransporter: Transporter | null = null;
  private lastVerified: boolean = false;
  private lastCheckedAt: string | null = null;
  private lastVerifyError: string | null = null;
  private recentSendKeys: Map<string, number> = new Map();
  private memoryLogs: Array<{
    templateName: string;
    recipientMasked: string;
    status: EmailSendResult['status'];
    attempts: number;
    messageId?: string;
    createdAt: string;
  }> = [];

  /**
   * Returns true only when SMTP credentials or a test transporter are explicitly configured.
   */
  public isConfigured(): boolean {
    if (this.customTransporter) return true;
    return Boolean(config.email.user && config.email.pass && config.email.smtpHost);
  }

  /**
   * Allows tests to inject a controlled Nodemailer transporter (e.g. pointing to a local test SMTP server).
   */
  public setCustomTransporter(transporter: Transporter | null): void {
    this.customTransporter = transporter;
    this.cachedTransporter = null;
    this.lastVerified = false;
    this.lastCheckedAt = null;
    this.lastVerifyError = null;
  }

  /**
   * Resets deduplication cache (for deterministic test runs).
   */
  public clearRecentSendCache(): void {
    this.recentSendKeys.clear();
  }

  public getRecentLogs(limit: number = 25) {
    return this.memoryLogs.slice(-limit).reverse();
  }

  private createSmtpTransporter(): Transporter | null {
    if (this.customTransporter) {
      return this.customTransporter;
    }
    if (!config.email.user || !config.email.pass) {
      return null;
    }
    if (this.cachedTransporter) {
      return this.cachedTransporter;
    }

    this.cachedTransporter = nodemailer.createTransport({
      host: config.email.smtpHost,
      port: config.email.smtpPort,
      secure: config.email.smtpSecure,
      auth: {
        user: config.email.user,
        pass: config.email.pass,
      },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 12000,
    });

    return this.cachedTransporter;
  }

  /**
   * Safely verifies the SMTP transporter connection without throwing or crashing the app.
   */
  public async verifyConnection(): Promise<EmailHealthStatus> {
    const transporter = this.createSmtpTransporter();
    const checkedAt = new Date().toISOString();

    if (!transporter) {
      this.lastVerified = false;
      this.lastCheckedAt = checkedAt;
      this.lastVerifyError = 'SMTP credentials (EMAIL_USER / EMAIL_PASS) are not configured.';
      return this.getHealthStatus();
    }

    try {
      await transporter.verify();
      this.lastVerified = true;
      this.lastCheckedAt = checkedAt;
      this.lastVerifyError = null;
    } catch (err: any) {
      this.lastVerified = false;
      this.lastCheckedAt = checkedAt;
      // Sanitize error message to never risk leaking secrets
      this.lastVerifyError = err?.code ? `SMTP verification failed (${err.code})` : 'SMTP verification failed';
    }

    return this.getHealthStatus();
  }

  public getHealthStatus(): EmailHealthStatus {
    return {
      configured: this.isConfigured(),
      provider: config.email.smtpHost === 'smtp.gmail.com' ? 'gmail-smtp' : 'custom-smtp',
      smtpHost: config.email.smtpHost,
      smtpPort: config.email.smtpPort,
      smtpSecure: config.email.smtpSecure,
      senderConfigured: Boolean(config.email.user),
      senderIdentity: config.email.user ? redactEmail(config.email.user) : null,
      verified: this.lastVerified,
      lastCheckedAt: this.lastCheckedAt,
      lastError: this.lastVerifyError,
    };
  }

  private async recordDeliveryLog(
    templateName: string,
    recipientEmail: string,
    result: EmailSendResult
  ): Promise<void> {
    const masked = redactEmail(recipientEmail);
    const entry = {
      templateName,
      recipientMasked: masked,
      status: result.status,
      attempts: result.attempts,
      messageId: result.messageId,
      createdAt: new Date().toISOString(),
    };
    this.memoryLogs.push(entry);
    if (this.memoryLogs.length > 200) {
      this.memoryLogs.shift();
    }

    if (config.nodeEnv !== 'test') {
      console.log(
        `[EmailService] template=${templateName} to=${masked} status=${result.status} attempts=${result.attempts}${
          result.messageId ? ` messageId=${result.messageId}` : ''
        }`
      );
    }

    if (mongoose.connection.readyState === 1) {
      try {
        await EmailLogModel.create({
          templateName,
          recipientMasked: masked,
          status: result.status,
          attempts: result.attempts,
          messageId: result.messageId || null,
          errorCode: result.errorCode || null,
          errorMessage: result.errorMessage || null,
          provider: config.email.smtpHost,
        });
      } catch (_) {}
    }
  }

  /**
   * Sends a rendered email reliably with duplicate suppression, transient-only retries,
   * bounded timeouts for serverless execution, and redacted logging.
   */
  public async sendEmail(params: {
    to: string;
    email: RenderedEmail;
    dedupeKey?: string;
    dedupeWindowMs?: number;
    maxRetries?: number;
  }): Promise<EmailSendResult> {
    const recipient = (params.to || '').trim().toLowerCase();
    const { templateName, subject, html, text } = params.email;

    if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      const invalidResult: EmailSendResult = {
        delivered: false,
        status: 'failed',
        attempts: 0,
        errorCode: 'INVALID_RECIPIENT',
        errorMessage: 'Invalid recipient email format.',
        note: 'Aborted send due to invalid email syntax.',
      };
      await this.recordDeliveryLog(templateName, recipient, invalidResult);
      return invalidResult;
    }

    // Duplicate-send guard within configurable cooldown window
    if (params.dedupeKey) {
      const now = Date.now();
      const windowMs = params.dedupeWindowMs ?? 30_000;
      const prevSentAt = this.recentSendKeys.get(params.dedupeKey);
      if (prevSentAt && now - prevSentAt < windowMs) {
        const dedupResult: EmailSendResult = {
          delivered: false,
          status: 'deduplicated',
          attempts: 0,
          note: 'Duplicate email prevented within active cooldown window.',
        };
        await this.recordDeliveryLog(templateName, recipient, dedupResult);
        return dedupResult;
      }
      this.recentSendKeys.set(params.dedupeKey, now);
    }

    const transporter = this.createSmtpTransporter();
    if (!transporter) {
      const unconfiguredResult: EmailSendResult = {
        delivered: false,
        status: 'skipped_unconfigured',
        attempts: 0,
        errorCode: 'SMTP_NOT_CONFIGURED',
        note: 'SMTP credentials are not configured; skipped live dispatch without blocking request.',
      };
      await this.recordDeliveryLog(templateName, recipient, unconfiguredResult);
      return unconfiguredResult;
    }

    const maxRetries = params.maxRetries ?? 2;
    let attempts = 0;
    let lastErr: any = null;

    while (attempts <= maxRetries) {
      attempts++;
      try {
        const info = await transporter.sendMail({
          from: config.email.from,
          to: recipient,
          subject,
          text,
          html,
        });

        const acceptedResult: EmailSendResult = {
          delivered: true,
          status: 'accepted',
          messageId: info?.messageId,
          attempts,
          note: 'SMTP server accepted message for delivery (note: SMTP acceptance is distinct from inbox placement verification).',
        };
        await this.recordDeliveryLog(templateName, recipient, acceptedResult);
        return acceptedResult;
      } catch (err: any) {
        lastErr = err;
        // Do NOT retry permanent failures (535 bad auth, 550 mailbox unavailable, etc.)
        if (!isTransientSmtpError(err) || attempts > maxRetries) {
          break;
        }
        // Short exponential backoff bounded for Vercel serverless compatibility
        const backoffMs = Math.min(250 * Math.pow(2, attempts - 1), 1000);
        await new Promise((r) => setTimeout(r, backoffMs));
      }
    }

    const failResult: EmailSendResult = {
      delivered: false,
      status: 'failed',
      attempts,
      errorCode: String(lastErr?.code || lastErr?.responseCode || 'SMTP_ERROR'),
      errorMessage: String(lastErr?.message || 'SMTP dispatch failed').slice(0, 200),
      note: 'SMTP dispatch failed.',
    };
    await this.recordDeliveryLog(templateName, recipient, failResult);
    return failResult;
  }
}

export const emailService = new EmailService();

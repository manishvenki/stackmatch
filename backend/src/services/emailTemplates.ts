export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
  templateName: string;
}

/**
 * Escapes HTML special characters to prevent HTML injection in email templates.
 */
export function escapeHtml(input: unknown): string {
  const str = String(input ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Strips CR/LF characters from email header fields (subject, display names)
 * to prevent SMTP header injection.
 */
export function sanitizeHeaderValue(input: unknown): string {
  return String(input ?? '').replace(/[\r\n]+/g, ' ').trim();
}

/**
 * Ensures links embedded in emails strictly use https:// or http:// schemes.
 */
export function sanitizeEmailUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch (_) {}
  return 'https://stackmatch-frontend.vercel.app';
}

interface LayoutOptions {
  preheader: string;
  badgeText: string;
  badgeTone?: 'brand' | 'info' | 'success' | 'warning';
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  secondaryCtaLabel?: string;
  secondaryCtaUrl?: string;
  footerNote?: string;
}

function renderBaseLayout(opts: LayoutOptions): string {
  const safePreheader = escapeHtml(opts.preheader);
  const safeBadge = escapeHtml(opts.badgeText);
  const safeHeading = escapeHtml(opts.heading);

  const badgeColors = {
    brand: { bg: '#F3F4F6', text: '#111827', border: '#E5E7EB' },
    info: { bg: '#EFF6FF', text: '#1D4ED8', border: '#BFDBFE' },
    success: { bg: '#ECFDF5', text: '#047857', border: '#A7F3D0' },
    warning: { bg: '#FFFBEB', text: '#B45309', border: '#FDE68A' },
  }[opts.badgeTone || 'brand'];

  const ctaSection = opts.ctaLabel && opts.ctaUrl
    ? `
      <tr>
        <td style="padding: 8px 0 24px 0;">
          <table role="presentation" cellspacing="0" cellpadding="0" border="0">
            <tr>
              <td style="border-radius: 10px; background-color: #2563EB;">
                <a href="${escapeHtml(sanitizeEmailUrl(opts.ctaUrl))}" target="_blank" rel="noopener noreferrer"
                  style="display: inline-block; padding: 13px 26px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14px; font-weight: 700; color: #FFFFFF; text-decoration: none; border-radius: 10px;">
                  ${escapeHtml(opts.ctaLabel)}
                </a>
              </td>
              ${
                opts.secondaryCtaLabel && opts.secondaryCtaUrl
                  ? `<td style="width: 12px;"></td>
                     <td style="border-radius: 10px; background-color: #FFFFFF; border: 1px solid #D1D5DB;">
                       <a href="${escapeHtml(sanitizeEmailUrl(opts.secondaryCtaUrl))}" target="_blank" rel="noopener noreferrer"
                         style="display: inline-block; padding: 12px 20px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14px; font-weight: 600; color: #111827; text-decoration: none; border-radius: 10px;">
                         ${escapeHtml(opts.secondaryCtaLabel)}
                       </a>
                     </td>`
                  : ''
              }
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding-bottom: 20px;">
          <p style="margin: 0; font-size: 12px; line-height: 18px; color: #687280;">
            If the button does not work, copy and paste this link into your browser:<br />
            <a href="${escapeHtml(sanitizeEmailUrl(opts.ctaUrl))}" style="color: #2563EB; word-break: break-all;">${escapeHtml(sanitizeEmailUrl(opts.ctaUrl))}</a>
          </p>
        </td>
      </tr>
    `
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeHeading}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F9FAFB; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #111827; -webkit-font-smoothing: antialiased;">
  <div style="display: none; max-height: 0; overflow: hidden; opacity: 0;">${safePreheader}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #F9FAFB; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 600px; background-color: #FFFFFF; border: 1px solid #E5E7EB; border-radius: 16px; overflow: hidden; box-shadow: 0 2px 6px rgba(17, 24, 39, 0.04);">
          <!-- Top Brand Bar -->
          <tr>
            <td style="background-color: #111827; padding: 20px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td>
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td style="width: 30px; height: 30px; background-color: #FFFFFF; color: #111827; border-radius: 8px; text-align: center; vertical-align: middle; font-weight: 900; font-size: 12px; letter-spacing: -0.5px;">
                          SM
                        </td>
                        <td style="padding-left: 10px; color: #FFFFFF; font-size: 16px; font-weight: 800; letter-spacing: -0.3px;">
                          StackMatch
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" style="color: #9CA3AF; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.8px;">
                    Planning Studio
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 32px 28px 16px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td style="padding-bottom: 14px;">
                    <span style="display: inline-block; padding: 4px 10px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; border-radius: 9999px; background-color: ${badgeColors.bg}; color: ${badgeColors.text}; border: 1px solid ${badgeColors.border};">
                      ${safeBadge}
                    </span>
                  </td>
                </tr>
                <tr>
                  <td style="padding-bottom: 14px;">
                    <h1 style="margin: 0; font-size: 22px; line-height: 28px; font-weight: 800; color: #111827; letter-spacing: -0.3px;">
                      ${safeHeading}
                    </h1>
                  </td>
                </tr>
                <tr>
                  <td style="font-size: 14px; line-height: 22px; color: #374151; padding-bottom: 16px;">
                    ${opts.bodyHtml}
                  </td>
                </tr>
                ${ctaSection}
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #F9FAFB; border-top: 1px solid #E5E7EB; padding: 20px 28px;">
              <p style="margin: 0 0 6px 0; font-size: 12px; line-height: 18px; color: #687280;">
                ${escapeHtml(opts.footerNote || 'Plan smarter. Choose better. Build with confidence.')}
              </p>
              <p style="margin: 0; font-size: 11px; line-height: 16px; color: #9CA3AF;">
                Sent automatically by StackMatch Security &amp; Notifications. Please do not share sensitive verification or reset links with anyone.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export const emailTemplates = {
  welcomeEmail(params: { name: string; dashboardUrl: string; verificationUrl?: string }): RenderedEmail {
    const safeName = escapeHtml(params.name || 'Builder');
    const cleanName = sanitizeHeaderValue(params.name || 'Builder');
    const subject = sanitizeHeaderValue(`Welcome to StackMatch, ${cleanName}`);

    const bodyHtml = `
      <p style="margin: 0 0 12px 0;">Hi <strong>${safeName}</strong>,</p>
      <p style="margin: 0 0 12px 0;">Welcome to <strong>StackMatch</strong> — your AI-powered engineering architecture and project planning studio.</p>
      <p style="margin: 0 0 12px 0;">With your workspace active, you can scope product requirements, evaluate technology trade-offs, validate system topology, and export comprehensive technical blueprints.</p>
      ${
        params.verificationUrl
          ? `<p style="margin: 0;">Before inviting team members or unlocking collaborative workspace features, please verify your email address using the separate verification message we sent you (or via the button below).</p>`
          : `<p style="margin: 0;">Jump straight into your dashboard to launch your first project blueprint.</p>`
      }
    `;

    const html = renderBaseLayout({
      preheader: 'Your StackMatch workspace is ready. Start planning smarter today.',
      badgeText: 'Welcome',
      badgeTone: 'info',
      heading: 'Welcome to StackMatch',
      bodyHtml,
      ctaLabel: params.verificationUrl ? 'Verify Email Address' : 'Open StackMatch Workspace',
      ctaUrl: params.verificationUrl || params.dashboardUrl,
      secondaryCtaLabel: params.verificationUrl ? 'Open Workspace' : undefined,
      secondaryCtaUrl: params.verificationUrl ? params.dashboardUrl : undefined,
    });

    const text = [
      `Hi ${cleanName},`,
      '',
      'Welcome to StackMatch — your AI-powered engineering architecture and project planning studio.',
      '',
      params.verificationUrl
        ? `Verify your email address: ${params.verificationUrl}`
        : `Open your workspace: ${params.dashboardUrl}`,
      `Dashboard: ${params.dashboardUrl}`,
      '',
      'Plan smarter. Choose better. Build with confidence.',
    ].join('\n');

    return { subject, html, text, templateName: 'welcome' };
  },

  verificationEmail(params: { name: string; verificationUrl: string; expiresInHours?: number }): RenderedEmail {
    const safeName = escapeHtml(params.name || 'Builder');
    const cleanName = sanitizeHeaderValue(params.name || 'Builder');
    const hours = params.expiresInHours ?? 24;
    const subject = sanitizeHeaderValue('Verify your StackMatch account');

    const bodyHtml = `
      <p style="margin: 0 0 12px 0;">Welcome to StackMatch, <strong>${safeName}</strong>!</p>
      <p style="margin: 0 0 12px 0;">Thank you for creating your StackMatch account. To protect your workspace and activate login access, please verify that this email address belongs to you.</p>
      <div style="margin: 16px 0; padding: 12px 14px; background-color: #F9FAFB; border: 1px solid #E5E7EB; border-radius: 10px; font-size: 13px; color: #374151;">
        This verification link is single-use and will expire in <strong>${hours} hours</strong>. Your account cannot sign in until verification is completed.
      </div>
      <p style="margin: 0; color: #687280; font-size: 13px;">Security Notice: If you did not initiate registration on StackMatch, do not click the link above and you may safely disregard this message.</p>
    `;

    const html = renderBaseLayout({
      preheader: `Verify your StackMatch account (link expires in ${hours}h).`,
      badgeText: 'Account Verification',
      badgeTone: 'info',
      heading: 'Verify your StackMatch account',
      bodyHtml,
      ctaLabel: 'Verify My Account',
      ctaUrl: params.verificationUrl,
      footerNote: `Verification requested for ${cleanName}. Link expires in ${hours} hours.`,
    });

    const text = [
      `Welcome to StackMatch, ${cleanName}!`,
      '',
      'Please verify your StackMatch email address before signing in by opening the link below:',
      params.verificationUrl,
      '',
      `This verification link is single-use and expires in ${hours} hours.`,
      'Security Notice: If you did not create a StackMatch account, please ignore this message.',
    ].join('\n');

    return { subject, html, text, templateName: 'email-verification' };
  },

  passwordResetEmail(params: { name: string; resetUrl: string; expiresInMinutes?: number }): RenderedEmail {
    const safeName = escapeHtml(params.name || 'there');
    const cleanName = sanitizeHeaderValue(params.name || 'there');
    const mins = params.expiresInMinutes ?? 30;
    const subject = sanitizeHeaderValue('Reset your StackMatch password');

    const bodyHtml = `
      <p style="margin: 0 0 12px 0;">Hi <strong>${safeName}</strong>,</p>
      <p style="margin: 0 0 12px 0;">We received a request to reset the password for your StackMatch account. Click the button below to choose a new password.</p>
      <div style="margin: 16px 0; padding: 12px 14px; background-color: #FFFBEB; border: 1px solid #FDE68A; border-radius: 10px; font-size: 13px; color: #92400E;">
        For your security, this reset link is valid for <strong>${mins} minutes</strong> and can only be used once.
      </div>
      <p style="margin: 0; color: #687280; font-size: 13px;">If you did not request a password reset, no action is needed — your existing password remains unchanged.</p>
    `;

    const html = renderBaseLayout({
      preheader: `Use this secure link within ${mins} minutes to reset your StackMatch password.`,
      badgeText: 'Password Recovery',
      badgeTone: 'warning',
      heading: 'Reset your password',
      bodyHtml,
      ctaLabel: 'Reset Password',
      ctaUrl: params.resetUrl,
      footerNote: `Password reset links expire automatically after ${mins} minutes.`,
    });

    const text = [
      `Hi ${cleanName},`,
      '',
      'We received a request to reset your StackMatch password.',
      'Open the link below to set a new password:',
      params.resetUrl,
      '',
      `This link is single-use and expires in ${mins} minutes.`,
      'If you did not request a password reset, you can safely ignore this message.',
    ].join('\n');

    return { subject, html, text, templateName: 'password-reset' };
  },

  passwordChangedEmail(params: { name: string; changedAt: string; loginUrl: string }): RenderedEmail {
    const safeName = escapeHtml(params.name || 'Builder');
    const cleanName = sanitizeHeaderValue(params.name || 'Builder');
    const safeTime = escapeHtml(params.changedAt);
    const subject = sanitizeHeaderValue('Security Alert: Your StackMatch password was changed');

    const bodyHtml = `
      <p style="margin: 0 0 12px 0;">Hi <strong>${safeName}</strong>,</p>
      <p style="margin: 0 0 12px 0;">Your StackMatch account password was successfully updated on <strong>${safeTime}</strong>.</p>
      <div style="margin: 16px 0; padding: 12px 14px; background-color: #ECFDF5; border: 1px solid #A7F3D0; border-radius: 10px; font-size: 13px; color: #065F46;">
        All previous login sessions have been signed out automatically for your protection.
      </div>
      <p style="margin: 0; color: #687280; font-size: 13px;">If you did not authorize this change, please reset your password immediately from the sign-in screen.</p>
    `;

    const html = renderBaseLayout({
      preheader: 'Your StackMatch password was recently changed and prior sessions were revoked.',
      badgeText: 'Security Notice',
      badgeTone: 'success',
      heading: 'Password changed successfully',
      bodyHtml,
      ctaLabel: 'Sign In to StackMatch',
      ctaUrl: params.loginUrl,
    });

    const text = [
      `Hi ${cleanName},`,
      '',
      `Your StackMatch password was changed on ${params.changedAt}.`,
      'Previous active sessions have been signed out automatically.',
      '',
      `Sign in: ${params.loginUrl}`,
      'If you did not make this change, initiate a password reset immediately.',
    ].join('\n');

    return { subject, html, text, templateName: 'password-changed' };
  },

  teamInvitationEmail(params: {
    inviterName: string;
    projectName: string;
    role: string;
    inviteUrl: string;
    expiresInDays?: number;
  }): RenderedEmail {
    const safeInviter = escapeHtml(params.inviterName);
    const safeProject = escapeHtml(params.projectName);
    const safeRole = escapeHtml(params.role);
    const cleanInviter = sanitizeHeaderValue(params.inviterName);
    const cleanProject = sanitizeHeaderValue(params.projectName);
    const days = params.expiresInDays ?? 7;
    const subject = sanitizeHeaderValue(`${cleanInviter} invited you to collaborate on "${cleanProject}"`);

    const bodyHtml = `
      <p style="margin: 0 0 12px 0;">Hello,</p>
      <p style="margin: 0 0 12px 0;"><strong>${safeInviter}</strong> has invited you to collaborate on the StackMatch project blueprint <strong>${safeProject}</strong> as a <strong style="text-transform: capitalize;">${safeRole}</strong>.</p>
      <div style="margin: 16px 0; padding: 14px 16px; background-color: #F9FAFB; border: 1px solid #E5E7EB; border-radius: 10px;">
        <p style="margin: 0 0 4px 0; font-size: 12px; font-weight: 700; color: #687280; text-transform: uppercase;">Invitation Details</p>
        <p style="margin: 0 0 4px 0; font-size: 14px; font-weight: 700; color: #111827;">Project: ${safeProject}</p>
        <p style="margin: 0; font-size: 13px; color: #374151;">Assigned Role: <strong style="text-transform: capitalize;">${safeRole}</strong> &middot; Valid for ${days} days</p>
      </div>
      <p style="margin: 0; color: #687280; font-size: 13px;">You can review the invitation and choose to accept or decline it before joining the workspace.</p>
    `;

    const html = renderBaseLayout({
      preheader: `${cleanInviter} invited you to join "${cleanProject}" on StackMatch.`,
      badgeText: 'Team Invitation',
      badgeTone: 'info',
      heading: `Join "${cleanProject}" on StackMatch`,
      bodyHtml,
      ctaLabel: 'Review Invitation',
      ctaUrl: params.inviteUrl,
      footerNote: `This project invitation expires in ${days} days.`,
    });

    const text = [
      `${cleanInviter} invited you to collaborate on "${cleanProject}" in StackMatch (Role: ${params.role}).`,
      '',
      'Review and accept or decline the invitation:',
      params.inviteUrl,
      '',
      `This invitation expires in ${days} days.`,
    ].join('\n');

    return { subject, html, text, templateName: 'team-invitation' };
  },

  accountNotificationEmail(params: {
    name: string;
    title: string;
    message: string;
    actionLabel?: string;
    actionUrl?: string;
  }): RenderedEmail {
    const safeName = escapeHtml(params.name || 'Builder');
    const cleanTitle = sanitizeHeaderValue(params.title);
    const subject = sanitizeHeaderValue(`StackMatch Notification: ${cleanTitle}`);

    const bodyHtml = `
      <p style="margin: 0 0 12px 0;">Hi <strong>${safeName}</strong>,</p>
      <p style="margin: 0 0 12px 0;">${escapeHtml(params.message)}</p>
    `;

    const html = renderBaseLayout({
      preheader: cleanTitle,
      badgeText: 'Account Update',
      badgeTone: 'brand',
      heading: cleanTitle,
      bodyHtml,
      ctaLabel: params.actionLabel,
      ctaUrl: params.actionUrl,
    });

    const text = [
      `Hi ${sanitizeHeaderValue(params.name || 'Builder')},`,
      '',
      params.message,
      ...(params.actionUrl ? ['', `${params.actionLabel || 'View Details'}: ${params.actionUrl}`] : []),
    ].join('\n');

    return { subject, html, text, templateName: 'account-notification' };
  },

  reportReadyEmail(params: {
    userName: string;
    reportTitle: string;
    completedAt: string;
    reportUrl: string;
  }): RenderedEmail {
    const safeUserName = escapeHtml(params.userName || 'Builder');
    const safeReportTitle = escapeHtml(params.reportTitle || 'StackMatch Engineering Blueprint');
    const safeCompletedAt = escapeHtml(params.completedAt);
    const cleanUserName = sanitizeHeaderValue(params.userName || 'Builder');
    const cleanReportTitle = sanitizeHeaderValue(params.reportTitle || 'StackMatch Engineering Blueprint');
    const subject = sanitizeHeaderValue('Your StackMatch report is ready!');

    const bodyHtml = `
      <p style="margin: 0 0 12px 0;">Hello <strong>${safeUserName}</strong>,</p>
      <p style="margin: 0 0 14px 0;">Your StackMatch report has been successfully generated and saved to your account. It is now ready to view or export.</p>
      <div style="margin: 16px 0; padding: 14px 16px; background-color: #F9FAFB; border: 1px solid #E5E7EB; border-radius: 10px;">
        <p style="margin: 0 0 6px 0; font-size: 11px; font-weight: 700; color: #687280; text-transform: uppercase; letter-spacing: 0.6px;">Report Summary</p>
        <p style="margin: 0 0 4px 0; font-size: 14px; font-weight: 700; color: #111827;">Report: ${safeReportTitle}</p>
        <p style="margin: 0; font-size: 12px; color: #4B5563;">Completed: ${safeCompletedAt}</p>
      </div>
      <p style="margin: 0 0 10px 0;">You can access your report securely from your dashboard or by clicking the button below. For your privacy, authentication is required to open private project reports.</p>
      <p style="margin: 0; font-size: 13px; color: #4B5563;">Thank you for using StackMatch!</p>
    `;

    const html = renderBaseLayout({
      preheader: `Your report "${cleanReportTitle}" has been generated and saved.`,
      badgeText: 'Report Ready',
      badgeTone: 'success',
      heading: 'Your StackMatch report is ready!',
      bodyHtml,
      ctaLabel: 'View My Report',
      ctaUrl: params.reportUrl,
      footerNote: `Private report access is restricted to ${cleanUserName}'s authenticated StackMatch account.`,
    });

    const text = [
      `Hello ${cleanUserName},`,
      '',
      'Your StackMatch report has been successfully generated and is ready to view.',
      '',
      `Report: ${cleanReportTitle}`,
      `Completed: ${params.completedAt}`,
      '',
      'You can access your report securely using the link below (sign-in required):',
      params.reportUrl,
      '',
      'Thank you for using StackMatch!',
    ].join('\n');

    return { subject, html, text, templateName: 'report-ready' };
  },
};

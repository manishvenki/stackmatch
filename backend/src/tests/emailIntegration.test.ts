import http from 'http';
import net from 'net';
import nodemailer from 'nodemailer';
import mongoose from 'mongoose';
import { createApp } from '../app';
import { UserModel } from '../models/User';
import { InvitationModel } from '../models/Invitation';
import { ProjectModel } from '../models/Project';
import { EmailLogModel } from '../models/EmailLog';
import { ReportModel } from '../models/Report';
import { emailService } from '../services/emailService';
import { emailTemplates } from '../services/emailTemplates';
import {
  generateSecureToken,
  getTrustedAppBaseUrl,
  hashToken,
  isTokenExpired,
  redactEmail,
  verifyTokenTimingSafe,
} from '../services/tokenService';
import { clearRateLimitBuckets } from '../middleware/rateLimit';
import { store } from '../services/store';

interface CapturedSmtpMail {
  from: string;
  to: string[];
  raw: string;
}

/**
 * Lightweight RFC 5321 SMTP protocol test server running strictly on 127.0.0.1
 * for real Nodemailer TCP/SMTP authentication, connection verification, retry,
 * permanent-rejection, and MIME delivery testing without external credentials.
 */
function createLocalSmtpTestServer() {
  const captured: CapturedSmtpMail[] = [];
  let mode: 'ok' | 'fail_451_once' | 'fail_535_auth' | 'timeout' = 'ok';
  let transientTriggerCount = 0;

  const server = net.createServer((socket) => {
    if (mode === 'timeout') {
      // Leave socket silent to verify timeout handling if tested directly
      return;
    }

    let state: 'cmd' | 'auth_user' | 'auth_pass' | 'data' = 'cmd';
    let currentFrom = '';
    let currentTo: string[] = [];
    let dataBuffer = '';
    let lineBuf = '';

    socket.write('220 stackmatch-local-smtp.test ESMTP Service Ready\r\n');

    socket.on('data', (chunk) => {
      lineBuf += chunk.toString('utf8');

      while (true) {
        if (state === 'data') {
          const endIdx = lineBuf.indexOf('\r\n.\r\n');
          if (endIdx === -1) break;
          dataBuffer += lineBuf.slice(0, endIdx);
          lineBuf = lineBuf.slice(endIdx + 5);
          state = 'cmd';

          if (mode === 'fail_451_once' && transientTriggerCount === 0) {
            transientTriggerCount++;
            socket.write('451 4.3.0 Temporary local SMTP glitch, please retry\r\n');
          } else {
            captured.push({ from: currentFrom, to: [...currentTo], raw: dataBuffer });
            socket.write(`250 2.0.0 OK queued as <sm-test-${captured.length}@localhost>\r\n`);
          }
          currentFrom = '';
          currentTo = [];
          dataBuffer = '';
          continue;
        }

        const crlf = lineBuf.indexOf('\r\n');
        if (crlf === -1) break;
        const line = lineBuf.slice(0, crlf);
        lineBuf = lineBuf.slice(crlf + 2);
        const upper = line.toUpperCase();

        if (state === 'auth_user') {
          state = 'auth_pass';
          socket.write('334 UGFzc3dvcmQ6\r\n');
        } else if (state === 'auth_pass') {
          state = 'cmd';
          if (mode === 'fail_535_auth') {
            socket.write('535 5.7.8 Authentication credentials invalid\r\n');
          } else {
            socket.write('235 2.7.0 Authentication successful\r\n');
          }
        } else if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          socket.write('250-stackmatch-local-smtp.test\r\n');
          socket.write('250 AUTH PLAIN LOGIN\r\n');
        } else if (upper.startsWith('AUTH PLAIN')) {
          if (mode === 'fail_535_auth') {
            socket.write('535 5.7.8 Authentication credentials invalid\r\n');
          } else {
            socket.write('235 2.7.0 Authentication successful\r\n');
          }
        } else if (upper.startsWith('AUTH LOGIN')) {
          state = 'auth_user';
          socket.write('334 VXNlcm5hbWU6\r\n');
        } else if (upper.startsWith('MAIL FROM:')) {
          currentFrom = line.slice(10).trim();
          socket.write('250 2.1.0 Originator OK\r\n');
        } else if (upper.startsWith('RCPT TO:')) {
          currentTo.push(line.slice(8).trim());
          socket.write('250 2.1.5 Recipient OK\r\n');
        } else if (upper === 'DATA') {
          state = 'data';
          dataBuffer = '';
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (upper === 'NOOP') {
          socket.write('250 2.0.0 OK\r\n');
        } else if (upper === 'RSET') {
          currentFrom = '';
          currentTo = [];
          socket.write('250 2.0.0 Reset OK\r\n');
        } else if (upper === 'QUIT') {
          socket.write('221 2.0.0 Bye\r\n');
          socket.end();
        } else {
          socket.write('250 OK\r\n');
        }
      }
    });
  });

  return {
    server,
    captured,
    setMode(next: 'ok' | 'fail_451_once' | 'fail_535_auth' | 'timeout') {
      mode = next;
      transientTriggerCount = 0;
    },
    clear() {
      captured.length = 0;
    },
  };
}

function decodeQuotedPrintable(input: string): string {
  return input
    .replace(/=\r?\n/g, '')
    .replace(/=([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function extractTokenFromCaptured(rawMime: string, viewName: string): string | null {
  const decoded = decodeQuotedPrintable(rawMime).replace(/&amp;/g, '&');
  const regex = new RegExp(`view=${viewName}&token=([A-Za-z0-9%_-]+)`, 'i');
  const match = decoded.match(regex);
  return match ? decodeURIComponent(match[1]) : null;
}

const runEmailTests = async () => {
  console.log('--- Starting StackMatch Nodemailer, Auth Security & Invitation Tests ---');

  let passed = 0;
  let failed = 0;

  const assert = (condition: boolean, label: string) => {
    if (condition) {
      console.log(`[PASS] ${label}`);
      passed++;
    } else {
      console.error(`[FAIL] ${label}`);
      failed++;
    }
  };

  // Start local SMTP test server & Express HTTP server
  const smtpHarness = createLocalSmtpTestServer();
  await new Promise<void>((resolve) => smtpHarness.server.listen(0, '127.0.0.1', () => resolve()));
  const smtpPort = (smtpHarness.server.address() as net.AddressInfo).port;

  const app = createApp();
  const httpServer = http.createServer(app);
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const httpPort = (httpServer.address() as net.AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${httpPort}`;

  const request = async (method: string, path: string, body?: any, token?: string) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  };

  try {
    // =====================================================
    // PART 1: TOKEN & URL SECURITY UNIT TESTS
    // =====================================================
    const t1 = generateSecureToken();
    const t2 = generateSecureToken();
    assert(t1.length === 64 && t1 !== t2, 'generateSecureToken produces unique 256-bit hex tokens');

    const h1 = hashToken(t1);
    assert(h1.length === 64 && h1 !== t1, 'hashToken computes deterministic SHA-256 digest without storing raw token');
    assert(verifyTokenTimingSafe(t1, h1) === true, 'verifyTokenTimingSafe validates matching token');
    assert(verifyTokenTimingSafe(t2, h1) === false, 'verifyTokenTimingSafe rejects mismatched token');

    assert(isTokenExpired(new Date(Date.now() - 5000)) === true, 'isTokenExpired detects past expiration');
    assert(isTokenExpired(new Date(Date.now() + 60000)) === false, 'isTokenExpired accepts future expiration');

    const safeOrigin = getTrustedAppBaseUrl('https://evil-phishing-domain.example');
    assert(
      !safeOrigin.includes('evil-phishing-domain'),
      'getTrustedAppBaseUrl blocks untrusted redirect origins'
    );
    assert(redactEmail('manishvenki07@gmail.com') === 'ma***@gmail.com', 'redactEmail masks local part cleanly');

    // =====================================================
    // PART 2: TEMPLATE RENDERING & INJECTION PROTECTION
    // =====================================================
    const maliciousName = '<script>alert("xss")</script>\r\nBcc: attacker@evil.com';
    const renderedVerify = emailTemplates.verificationEmail({
      name: maliciousName,
      verificationUrl: 'https://stackmatch-frontend.vercel.app/?view=verify-email&token=abc',
      expiresInHours: 24,
    });
    assert(
      renderedVerify.html.includes('&lt;script&gt;') && !renderedVerify.html.includes('<script>alert'),
      'Email templates HTML-escape user-supplied input against injection'
    );
    const renderedInvite = emailTemplates.teamInvitationEmail({
      inviterName: 'Alice\r\nBcc: spoof@evil.com',
      projectName: '<b>ProjectX</b>',
      role: 'editor',
      inviteUrl: 'https://stackmatch-frontend.vercel.app/?view=invitation&token=xyz',
    });
    assert(
      !/[\r\n]/.test(renderedInvite.subject) && renderedInvite.html.includes('&lt;b&gt;ProjectX&lt;/b&gt;'),
      'Email templates sanitize CRLF headers and escape HTML project titles'
    );
    assert(
      Boolean(
        emailTemplates.welcomeEmail({ name: 'Ada', dashboardUrl: 'https://stackmatch-frontend.vercel.app' }).text &&
        emailTemplates.passwordResetEmail({ name: 'Ada', resetUrl: 'https://stackmatch-frontend.vercel.app' }).text &&
        emailTemplates.passwordChangedEmail({ name: 'Ada', changedAt: 'Today', loginUrl: 'https://stackmatch-frontend.vercel.app' }).text &&
        emailTemplates.accountNotificationEmail({ name: 'Ada', title: 'Alert', message: 'Updated' }).text
      ),
      'All 6 StackMatch email templates generate both HTML and plain-text fallbacks'
    );

    // =====================================================
    // PART 3: UNCONFIGURED & TRANSPORTER SMTP TESTS
    // =====================================================
    // Temporarily clear in-memory config.email during isolated unit test so npm test never hits live Gmail
    const { config } = await import('../config/environment');
    const savedEmailPass = config.email.pass;
    config.email.pass = '';
    emailService.setCustomTransporter(null);
    emailService.clearRecentSendCache();
    const unconfRes = await emailService.sendEmail({
      to: 'manishvenki07@gmail.com',
      email: renderedVerify,
    });
    config.email.pass = savedEmailPass;
    assert(
      unconfRes.status === 'skipped_unconfigured' && !unconfRes.delivered,
      'emailService gracefully skips without crashing when SMTP credentials are absent'
    );

    // Bind local RFC 5321 SMTP test server via real Nodemailer transporter
    const localTransporter = nodemailer.createTransport({
      host: '127.0.0.1',
      port: smtpPort,
      secure: false,
      tls: { rejectUnauthorized: false },
      auth: {
        user: 'manishvenki07@gmail.com',
        pass: 'test-smtp-pass',
      },
      connectionTimeout: 3000,
      greetingTimeout: 3000,
      socketTimeout: 4000,
    });
    emailService.setCustomTransporter(localTransporter);

    const verifyStatus = await emailService.verifyConnection();
    assert(verifyStatus.verified === true, 'SMTP verifyConnection succeeds against authenticated SMTP server');

    // Transient 451 retry behavior
    smtpHarness.setMode('fail_451_once');
    const retrySend = await emailService.sendEmail({
      to: 'manishvenki07@gmail.com',
      email: renderedVerify,
      maxRetries: 2,
    });
    assert(
      retrySend.delivered && retrySend.attempts === 2,
      'emailService retries transient 451 SMTP error and succeeds on attempt 2'
    );

    // Duplicate-send guard
    const dedupeSend = await emailService.sendEmail({
      to: 'manishvenki07@gmail.com',
      email: renderedVerify,
      dedupeKey: 'test-dedupe-key',
    });
    const dedupeSecond = await emailService.sendEmail({
      to: 'manishvenki07@gmail.com',
      email: renderedVerify,
      dedupeKey: 'test-dedupe-key',
    });
    assert(
      dedupeSend.delivered && dedupeSecond.status === 'deduplicated',
      'emailService enforces duplicate-send prevention within cooldown window'
    );

    // Permanent 535 auth rejection (no blind retry!)
    const badAuthTransporter = nodemailer.createTransport({
      host: '127.0.0.1',
      port: smtpPort,
      secure: false,
      tls: { rejectUnauthorized: false },
      auth: { user: 'manishvenki07@gmail.com', pass: 'wrong-pass' },
    });
    smtpHarness.setMode('fail_535_auth');
    emailService.setCustomTransporter(badAuthTransporter);
    const permFail = await emailService.sendEmail({
      to: 'manishvenki07@gmail.com',
      email: renderedVerify,
      maxRetries: 2,
    });
    assert(
      !permFail.delivered && permFail.status === 'failed' && permFail.attempts === 1,
      'emailService rejects permanent 535 auth failure immediately without blind retries'
    );

    // Timeout behavior verification
    const timeoutTransporter = nodemailer.createTransport({
      host: '127.0.0.1',
      port: smtpPort,
      secure: false,
      tls: { rejectUnauthorized: false },
      greetingTimeout: 150,
      socketTimeout: 150,
    });
    smtpHarness.setMode('timeout');
    emailService.setCustomTransporter(timeoutTransporter);
    const timeoutRes = await emailService.sendEmail({
      to: 'manishvenki07@gmail.com',
      email: renderedVerify,
      maxRetries: 0,
    });
    timeoutTransporter.close();
    assert(
      !timeoutRes.delivered && timeoutRes.status === 'failed',
      'emailService enforces SMTP greeting/socket timeouts cleanly without hanging'
    );

    // Restore healthy local SMTP transporter for E2E auth/invite API tests
    smtpHarness.setMode('ok');
    smtpHarness.clear();
    emailService.setCustomTransporter(localTransporter);
    emailService.clearRecentSendCache();
    clearRateLimitBuckets();

    // =====================================================
    // PART 4: WORKFLOW A — REGISTRATION + MANDATORY VERIFICATION BEFORE LOGIN
    // =====================================================
    const ownerEmail = `owner_${Date.now()}@stackmatch.test`;
    const regRes = await request('POST', '/api/v1/auth/register', {
      name: 'Owner Builder',
      email: ownerEmail,
      password: 'Password123!',
      confirmPassword: 'Password123!',
    });
    assert(
      regRes.status === 201 &&
      regRes.data?.data?.user?.emailVerified === false &&
      regRes.data?.data?.requiresVerification === true &&
      !regRes.data?.data?.token &&
      regRes.data?.data?.user?.verificationTokenHash === undefined,
      'POST /api/v1/auth/register creates unverified user, blocks immediate JWT, and strips hashes'
    );

    // Verification email must use subject "Verify your StackMatch account"
    const verifyMsg = smtpHarness.captured.find(
      (m) => m.to.some((t) => t.includes(ownerEmail)) && extractTokenFromCaptured(m.raw, 'verify-email')
    );
    assert(
      Boolean(verifyMsg) && verifyMsg!.raw.includes('Subject: Verify your StackMatch account'),
      'Registration sends verification email with subject "Verify your StackMatch account"'
    );

    // Mandatory Login Restriction: unverified user MUST NOT be allowed to log in
    const unverifiedLogin = await request('POST', '/api/v1/auth/login', {
      email: ownerEmail,
      password: 'Password123!',
    });
    assert(
      unverifiedLogin.status === 403 &&
      unverifiedLogin.data?.code === 'EMAIL_NOT_VERIFIED' &&
      !unverifiedLogin.data?.data?.token,
      'POST /api/v1/auth/login rejects unverified user with 403 EMAIL_NOT_VERIFIED and zero JWT'
    );

    // Resend verification rotates token (old token becomes invalid)
    smtpHarness.clear();
    emailService.clearRecentSendCache();
    clearRateLimitBuckets();
    const resendOk = await request('POST', '/api/v1/auth/resend-verification', { email: ownerEmail });
    assert(resendOk.status === 200, 'POST /api/v1/auth/resend-verification sends replacement verification email');
    const oldVerifyToken = extractTokenFromCaptured(verifyMsg!.raw, 'verify-email')!;
    const newVerifyMsg = smtpHarness.captured.find(
      (m) => m.to.some((t) => t.includes(ownerEmail)) && extractTokenFromCaptured(m.raw, 'verify-email')
    );
    assert(Boolean(newVerifyMsg), 'Resend verification dispatches fresh token email via SMTP');

    // Old verification token must fail after resend rotation
    const staleVerifyAttempt = await request('POST', '/api/v1/auth/verify-email', { token: oldVerifyToken });
    assert(staleVerifyAttempt.status === 400 && staleVerifyAttempt.data?.code === 'INVALID_TOKEN', 'Resend verification invalidates previous active verification token');

    // Invalid verification token check
    const badVerify = await request('POST', '/api/v1/auth/verify-email', { token: 'invalid_token_123' });
    assert(badVerify.status === 400 && badVerify.data?.code === 'INVALID_TOKEN', 'Invalid verification token rejected with 400');

    // Valid rotated verification token check
    const rawVerifyToken = extractTokenFromCaptured(newVerifyMsg!.raw, 'verify-email')!;
    const okVerify = await request('POST', '/api/v1/auth/verify-email', { token: rawVerifyToken });
    assert(
      okVerify.status === 200 && okVerify.data?.data?.user?.emailVerified === true,
      'POST /api/v1/auth/verify-email marks user verified in store'
    );

    // Verified user login now succeeds and issues JWT
    const verifiedLogin = await request('POST', '/api/v1/auth/login', {
      email: ownerEmail,
      password: 'Password123!',
    });
    assert(
      verifiedLogin.status === 200 && Boolean(verifiedLogin.data?.data?.token),
      'Verified user signs in successfully and receives JWT session'
    );
    let ownerToken = verifiedLogin.data?.data?.token;

    // Create a project as verified owner
    const projRes = await request(
      'POST',
      '/api/v1/projects',
      { name: 'Team Collab Blueprint', description: 'Verify email gating & report workflow test' },
      ownerToken
    );
    const projectId = projRes.data?.data?.id;
    assert(projRes.status === 201 && Boolean(projectId), 'Verified owner creates project successfully');

    // Prevent verification token replay
    const replayVerify = await request('POST', '/api/v1/auth/verify-email', { token: rawVerifyToken });
    assert(
      replayVerify.status === 400 && replayVerify.data?.code === 'INVALID_TOKEN',
      'Verification token replay is blocked after first use'
    );

    // Expired verification token test
    const expiredUser = await store.createUser('Expired User', `expired_${Date.now()}@stackmatch.test`, 'hash');
    const expRaw = generateSecureToken();
    await store.setEmailVerificationToken(expiredUser.id, hashToken(expRaw), new Date(Date.now() - 10_000));
    const expRes = await request('POST', '/api/v1/auth/verify-email', { token: expRaw });
    assert(expRes.status === 400 && expRes.data?.code === 'TOKEN_EXPIRED', 'Expired verification token rejected with TOKEN_EXPIRED');

    // =====================================================
    // PART 5: RESEND VERIFICATION + RATE LIMIT + ENUMERATION
    // =====================================================
    const anonUnknownResend = await request('POST', '/api/v1/auth/resend-verification', {
      email: `nobody_${Date.now()}@example.com`,
    });
    assert(
      anonUnknownResend.status === 200,
      'Unauthenticated resend-verification returns generic 200 without leaking account existence'
    );

    // =====================================================
    // PART 6: FORGOT PASSWORD & RESET PASSWORD FLOW
    // =====================================================
    smtpHarness.clear();
    emailService.clearRecentSendCache();
    clearRateLimitBuckets();

    const forgotUnknown = await request('POST', '/api/v1/auth/forgot-password', {
      email: `unknown_${Date.now()}@example.com`,
    });
    const forgotReal = await request('POST', '/api/v1/auth/forgot-password', { email: ownerEmail });
    assert(
      forgotUnknown.status === 200 &&
      forgotReal.status === 200 &&
      forgotUnknown.data?.message === forgotReal.data?.message,
      'POST /api/v1/auth/forgot-password returns identical generic response to prevent email enumeration'
    );

    const resetMsg = smtpHarness.captured.find(
      (m) => m.to.some((t) => t.includes(ownerEmail)) && extractTokenFromCaptured(m.raw, 'reset-password')
    );
    assert(Boolean(resetMsg), 'Password reset email dispatched via SMTP');
    const rawResetToken = extractTokenFromCaptured(resetMsg!.raw, 'reset-password')!;

    const validateReset = await request('GET', `/api/v1/auth/reset-password/validate?token=${rawResetToken}`);
    assert(validateReset.status === 200 && validateReset.data?.valid === true, 'Reset token validation succeeds');

    const resetComplete = await request('POST', '/api/v1/auth/reset-password', {
      token: rawResetToken,
      password: 'NewSecurePassword999!',
      confirmPassword: 'NewSecurePassword999!',
    });
    assert(resetComplete.status === 200, 'POST /api/v1/auth/reset-password resets password');

    // Old JWT session MUST be invalidated after password reset!
    const revokedSessionCheck = await request('GET', '/api/v1/auth/me', undefined, ownerToken);
    assert(
      revokedSessionCheck.status === 401 && revokedSessionCheck.data?.code === 'SESSION_REVOKED',
      'Password reset invalidates prior active JWT sessions (401 SESSION_REVOKED)'
    );

    // Password reset token replay MUST fail!
    const replayReset = await request('POST', '/api/v1/auth/reset-password', {
      token: rawResetToken,
      password: 'AnotherPassword123!',
      confirmPassword: 'AnotherPassword123!',
    });
    assert(replayReset.status === 400 && replayReset.data?.code === 'INVALID_TOKEN', 'Password reset token replay rejected');

    // Password change notification email dispatched
    const pwChangedMail = smtpHarness.captured.find((m) =>
      m.raw.includes('Password changed successfully')
    );
    assert(Boolean(pwChangedMail), 'Password change security notification email sent via SMTP');

    // Sign in with new password
    const newLogin = await request('POST', '/api/v1/auth/login', {
      email: ownerEmail,
      password: 'NewSecurePassword999!',
    });
    assert(newLogin.status === 200 && Boolean(newLogin.data?.data?.token), 'User signs in cleanly with updated password');
    ownerToken = newLogin.data?.data?.token;

    // =====================================================
    // PART 7: TEAM INVITATION LIFECYCLE & AUTHORIZATION
    // =====================================================
    smtpHarness.clear();
    emailService.clearRecentSendCache();
    clearRateLimitBuckets();

    // Register & verify a second user (teammate) + a third unauthorized user
    const mateEmail = `mate_${Date.now()}@stackmatch.test`;
    const mateReg = await request('POST', '/api/v1/auth/register', {
      name: 'Maya Collaborator',
      email: mateEmail,
      password: 'MatePassword123!',
    });
    const mateVerifyMsg = smtpHarness.captured.find(
      (m) => m.to.some((t) => t.includes(mateEmail)) && extractTokenFromCaptured(m.raw, 'verify-email')
    );
    await request('POST', '/api/v1/auth/verify-email', {
      token: extractTokenFromCaptured(mateVerifyMsg!.raw, 'verify-email'),
    });
    const mateLogin = await request('POST', '/api/v1/auth/login', {
      email: mateEmail,
      password: 'MatePassword123!',
    });
    const mateToken = mateLogin.data?.data?.token;

    // Unauthorized non-owner attempt to invite on owner's project
    const unauthInvite = await request(
      'POST',
      `/api/v1/projects/${projectId}/invitations`,
      { email: 'someone@stackmatch.test', role: 'viewer' },
      mateToken
    );
    assert(unauthInvite.status === 403 && unauthInvite.data?.code === 'FORBIDDEN', 'Non-owner blocked from sending workspace invitations (403)');

    // Owner sends valid invitation
    smtpHarness.clear();
    const createInvRes = await request(
      'POST',
      `/api/v1/projects/${projectId}/invitations`,
      { email: mateEmail, role: 'editor' },
      ownerToken
    );
    assert(
      createInvRes.status === 201 && createInvRes.data?.data?.invitation?.status === 'pending',
      'Verified project owner creates and sends team invitation (201)'
    );

    // Duplicate pending invite prevention
    const dupInvRes = await request(
      'POST',
      `/api/v1/projects/${projectId}/invitations`,
      { email: mateEmail, role: 'editor' },
      ownerToken
    );
    assert(
      dupInvRes.status === 409 && dupInvRes.data?.code === 'INVITATION_ALREADY_PENDING',
      'Duplicate active invitation rejected with 409 INVITATION_ALREADY_PENDING'
    );

    // Extract invitation token from email
    const invMail = smtpHarness.captured.find(
      (m) => m.to.some((t) => t.includes(mateEmail)) && extractTokenFromCaptured(m.raw, 'invitation')
    );
    assert(Boolean(invMail), 'Team invitation email dispatched via SMTP');
    const rawInvToken = extractTokenFromCaptured(invMail!.raw, 'invitation')!;

    // Validate invitation returns safe preview only
    const valInvRes = await request('GET', `/api/v1/invitations/validate?token=${rawInvToken}`);
    assert(
      valInvRes.status === 200 &&
      valInvRes.data?.data?.projectName === 'Team Collab Blueprint' &&
      !valInvRes.data?.data?.requirements,
      'Invitation validate endpoint exposes non-sensitive preview without leaking private project data'
    );

    // Wrong user email mismatch blocked
    const wrongAcceptRes = await request('POST', '/api/v1/invitations/accept', { token: rawInvToken }, ownerToken);
    assert(
      wrongAcceptRes.status === 403 && wrongAcceptRes.data?.code === 'EMAIL_MISMATCH',
      'Mismatched authenticated user cannot accept another email invitation'
    );

    // Invitee accepts invitation
    const acceptRes = await request('POST', '/api/v1/invitations/accept', { token: rawInvToken }, mateToken);
    assert(acceptRes.status === 200 && acceptRes.data?.data?.projectId === projectId, 'Invited collaborator accepts invitation successfully');

    // Collaborator now sees the project in GET /api/v1/projects
    const mateProjectsRes = await request('GET', '/api/v1/projects', undefined, mateToken);
    assert(
      Array.isArray(mateProjectsRes.data?.data) &&
      mateProjectsRes.data.data.some((p: any) => p.id === projectId),
      'Accepted collaborator gains persistent project workspace access'
    );

    // Replay invitation token blocked
    const replayInv = await request('POST', '/api/v1/invitations/accept', { token: rawInvToken }, mateToken);
    assert(replayInv.status === 400, 'Accepted invitation token cannot be replayed');

    // Revoke & reject invitation test
    emailService.clearRecentSendCache();
    smtpHarness.clear();
    const otherEmail = `viewer_${Date.now()}@stackmatch.test`;
    const inv2Res = await request(
      'POST',
      `/api/v1/projects/${projectId}/invitations`,
      { email: otherEmail, role: 'viewer' },
      ownerToken
    );
    const inv2Mail = smtpHarness.captured.find(
      (m) => m.to.some((t) => t.includes(otherEmail)) && extractTokenFromCaptured(m.raw, 'invitation')
    );
    const rawInv2Token = extractTokenFromCaptured(inv2Mail!.raw, 'invitation')!;
    const rejectRes = await request('POST', '/api/v1/invitations/reject', { token: rawInv2Token });
    assert(rejectRes.status === 200 && rejectRes.data?.data?.invitation?.status === 'rejected', 'POST /api/v1/invitations/reject marks invitation rejected');

    // =====================================================
    // PART 8: WORKFLOW B — AUTOMATIC REPORT GENERATION & COMPLETION EMAIL
    // =====================================================
    smtpHarness.clear();
    emailService.clearRecentSendCache();
    clearRateLimitBuckets();

    // Create a private project owned strictly by owner (not shared with mate)
    const privProjRes = await request(
      'POST',
      '/api/v1/projects',
      { name: 'Private Fintech Architecture', description: 'Confidential report workflow test' },
      ownerToken
    );
    const privProjectId = privProjRes.data?.data?.id;

    // 8a. Unauthenticated report generation blocked (401)
    const unauthReportGen = await request('POST', `/api/v1/projects/${privProjectId}/generate-plan`, {});
    assert(unauthReportGen.status === 401, 'Unauthenticated report generation rejected with 401');

    // 8b. Non-owner report generation blocked (403)
    const otherUserReportGen = await request('POST', `/api/v1/projects/${privProjectId}/generate-plan`, {}, mateToken);
    assert(otherUserReportGen.status === 403 && otherUserReportGen.data?.code === 'FORBIDDEN', 'Unauthorized non-owner blocked from generating another user report (403)');

    // 8c. Successful report generation, persistence, and completion email with idempotency key
    const idemKey = `idem_${Date.now()}`;
    const genOkRes = await request(
      'POST',
      `/api/v1/projects/${privProjectId}/generate-plan`,
      { idempotencyKey: idemKey },
      ownerToken
    );
    const reportObj = genOkRes.data?.data?.report;
    assert(
      genOkRes.status === 200 &&
      reportObj?.status === 'completed' &&
      reportObj?.notificationStatus === 'sent' &&
      genOkRes.data?.data?.emailDelivery?.delivered === true,
      'POST /api/v1/projects/:id/generate-plan saves completed report and sends completion email'
    );

    const reportEmail = smtpHarness.captured.find((m) => {
      if (!m.to.some((t) => t.includes(ownerEmail))) return false;
      const decoded = decodeQuotedPrintable(m.raw).replace(/&amp;/g, '&');
      return (
        decoded.includes('Subject: Your StackMatch report is ready!') &&
        decoded.includes(`reportId=${encodeURIComponent(reportObj.id)}`)
      );
    });
    assert(
      Boolean(reportEmail) && decodeQuotedPrintable(reportEmail!.raw).includes('View My Report'),
      'Report completion email uses subject "Your StackMatch report is ready!" and contains View My Report link'
    );

    // 8d. Duplicate notification prevented via idempotency replay
    const countBeforeReplay = smtpHarness.captured.length;
    const replayGenRes = await request(
      'POST',
      `/api/v1/projects/${privProjectId}/generate-plan`,
      { idempotencyKey: idemKey },
      ownerToken
    );
    assert(
      replayGenRes.status === 200 &&
      replayGenRes.data?.data?.emailDelivery?.deduplicated === true &&
      smtpHarness.captured.length === countBeforeReplay,
      'Duplicate report generation request with same idempotencyKey returns persisted report without duplicate email'
    );

    // 8e. Owner retrieves persisted report; non-owner blocked by ID enumeration check
    const ownerGetRep = await request('GET', `/api/v1/reports/${reportObj.id}`, undefined, ownerToken);
    assert(
      ownerGetRep.status === 200 && ownerGetRep.data?.data?.report?.id === reportObj.id,
      'Owner retrieves persisted report securely via GET /api/v1/reports/:reportId'
    );

    const unauthorizedGetRep = await request('GET', `/api/v1/reports/${reportObj.id}`, undefined, mateToken);
    assert(
      unauthorizedGetRep.status === 403 && unauthorizedGetRep.data?.code === 'FORBIDDEN',
      'Other user cannot view private report by changing reportId (403 FORBIDDEN)'
    );

    const missingGetRep = await request('GET', '/api/v1/reports/rep_nonexistent_999', undefined, ownerToken);
    assert(missingGetRep.status === 404 && missingGetRep.data?.code === 'REPORT_NOT_FOUND', 'Non-existent report returns 404 REPORT_NOT_FOUND');

    // 8f. Email delivery failure preserves completed report and allows retry without regenerating
    smtpHarness.setMode('fail_535_auth');
    emailService.setCustomTransporter(badAuthTransporter);
    emailService.clearRecentSendCache();
    smtpHarness.clear();

    const failMailGenRes = await request(
      'POST',
      `/api/v1/projects/${privProjectId}/generate-plan`,
      { idempotencyKey: `idem_fail_${Date.now()}` },
      ownerToken
    );
    const failedEmailReport = failMailGenRes.data?.data?.report;
    assert(
      failMailGenRes.status === 200 &&
      failedEmailReport?.status === 'completed' &&
      failedEmailReport?.notificationStatus === 'failed',
      'Email SMTP failure preserves completed report in DB and records notificationStatus=failed'
    );

    const checkPreserved = await request('GET', `/api/v1/reports/${failedEmailReport.id}`, undefined, ownerToken);
    assert(checkPreserved.status === 200, 'Completed report remains accessible on dashboard even after email failure');

    // Restore healthy SMTP and retry notification ONLY (same report ID, not regenerated)
    smtpHarness.setMode('ok');
    smtpHarness.clear();
    emailService.setCustomTransporter(localTransporter);
    emailService.clearRecentSendCache();
    clearRateLimitBuckets();

    const retryRes = await request(
      'POST',
      `/api/v1/reports/${failedEmailReport.id}/retry-notification`,
      {},
      ownerToken
    );
    assert(
      retryRes.status === 200 &&
      retryRes.data?.data?.report?.id === failedEmailReport.id &&
      retryRes.data?.data?.report?.notificationStatus === 'sent',
      'POST /api/v1/reports/:reportId/retry-notification delivers email without regenerating report'
    );

    // Retrying again after already sent must prevent duplicate email
    const countAfterRetry = smtpHarness.captured.length;
    const secondRetry = await request(
      'POST',
      `/api/v1/reports/${failedEmailReport.id}/retry-notification`,
      {},
      ownerToken
    );
    assert(
      secondRetry.status === 200 &&
      secondRetry.data?.alreadySent === true &&
      smtpHarness.captured.length === countAfterRetry,
      'Retry notification refuses duplicate send once report notificationStatus is already sent'
    );

    // Rate limit enforcement test on forgot-password
    clearRateLimitBuckets();
    let hitRateLimit = false;
    for (let i = 0; i < 7; i++) {
      const rl = await request('POST', '/api/v1/auth/forgot-password', { email: 'ratelimit@stackmatch.test' });
      if (rl.status === 429 && rl.data?.code === 'RATE_LIMITED') {
        hitRateLimit = true;
        break;
      }
    }
    assert(hitRateLimit, 'Sliding-window rate limiter enforces 429 RATE_LIMITED on repeated email triggers');

    console.log(`\nEmail & Security Integration Tests Completed: ${passed} passed, ${failed} failed`);
  } catch (err) {
    console.error('Email integration test suite threw unexpected error:', err);
    failed++;
  } finally {
    // Cleanup disposable test records if Atlas is connected
    if (mongoose.connection.readyState === 1) {
      await UserModel.deleteMany({ email: { $regex: /@stackmatch\.test$/ } }).catch(() => {});
      await InvitationModel.deleteMany({ inviteeEmail: { $regex: /@stackmatch\.test$/ } }).catch(() => {});
      await ProjectModel.deleteMany({
        name: { $in: ['Team Collab Blueprint', 'Private Fintech Architecture'] },
      }).catch(() => {});
      await ReportModel.deleteMany({ title: { $regex: /Private Fintech Architecture/ } }).catch(() => {});
      await EmailLogModel.deleteMany({ recipientMasked: { $regex: /@stackmatch\.test$/ } }).catch(() => {});
    }
    emailService.setCustomTransporter(null);
    httpServer.closeAllConnections?.();
    httpServer.close();
    smtpHarness.server.close();
  }

  process.exit(failed > 0 ? 1 : 0);
};

runEmailTests();

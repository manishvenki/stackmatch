import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config/environment';
import { store } from '../services/store';
import { AuthenticatedRequest } from '../middleware/auth';
import { emailService } from '../services/emailService';
import { emailTemplates } from '../services/emailTemplates';
import {
  generateSecureToken,
  getTrustedAppBaseUrl,
  hashToken,
} from '../services/tokenService';

const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000; // 30 minutes

export const register = async (req: Request, res: Response) => {
  try {
    const { name, username, email, password, confirmPassword } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        error: 'Full name, email address, and password are required.'
      });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({
        success: false,
        error: 'Please enter a valid email address.'
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        error: 'Password must be at least 6 characters long.'
      });
    }

    if (confirmPassword && password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        error: 'Passwords do not match. Please verify your confirmation.'
      });
    }

    const existingUser = await store.findUserByEmail(email);
    if (existingUser) {
      return res.status(409).json({
        success: false,
        code: 'EMAIL_ALREADY_EXISTS',
        error: 'An account with this email address already exists. Please sign in instead.'
      });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);
    const user = await store.createUser(name, email, passwordHash, username);

    // Generate cryptographically secure verification token (stored only as SHA-256 hash)
    const rawVerificationToken = generateSecureToken();
    const verificationTokenHash = hashToken(rawVerificationToken);
    const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MS);
    await store.setEmailVerificationToken(user.id, verificationTokenHash, expiresAt);

    const appBaseUrl = getTrustedAppBaseUrl();
    const verificationUrl = `${appBaseUrl}/?view=verify-email&token=${encodeURIComponent(rawVerificationToken)}`;

    // Dispatch mandatory verification email through Nodemailer
    const verifyTemplate = emailTemplates.verificationEmail({
      name: user.name,
      verificationUrl,
      expiresInHours: 24,
    });

    const verifyDelivery = await emailService.sendEmail({
      to: user.email,
      email: verifyTemplate,
      dedupeKey: `verify:${user.id}`,
      dedupeWindowMs: 15_000,
    });

    const deliveryStatus =
      verifyDelivery.status === 'accepted'
        ? 'sent'
        : verifyDelivery.status === 'skipped_unconfigured'
        ? 'unconfigured'
        : 'failed';
    await store.updateEmailDeliveryStatus(user.id, deliveryStatus);

    const updatedUser = await store.findUserById(user.id);

    // Enforce Workflow A: Do NOT issue an active login session JWT until email is verified
    return res.status(201).json({
      success: true,
      message: 'Account created! Please verify your email address before signing in.',
      data: {
        user: updatedUser || user,
        requiresVerification: true,
        emailDelivery: {
          verificationEmailSent: verifyDelivery.delivered,
          status: verifyDelivery.status,
          note: verifyDelivery.note,
        },
      }
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to register account.'
    });
  }
};

export const verifyEmail = async (req: Request, res: Response) => {
  try {
    const rawToken =
      typeof req.body?.token === 'string'
        ? req.body.token
        : typeof req.query?.token === 'string'
        ? req.query.token
        : '';

    if (!rawToken.trim()) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_TOKEN',
        error: 'Verification token is required.'
      });
    }

    const result = await store.verifyEmailByToken(rawToken.trim());

    if (result.status === 'invalid') {
      return res.status(400).json({
        success: false,
        code: 'INVALID_TOKEN',
        error: 'This verification link is invalid or has already been used.'
      });
    }

    if (result.status === 'expired') {
      return res.status(400).json({
        success: false,
        code: 'TOKEN_EXPIRED',
        error: 'This verification link has expired. Please request a new verification email.'
      });
    }

    if (result.status === 'already_verified') {
      return res.json({
        success: true,
        alreadyVerified: true,
        message: 'Your email address is already verified.',
        data: { user: result.user }
      });
    }

    return res.json({
      success: true,
      message: 'Your email address has been verified successfully.',
      data: { user: result.user }
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to verify email address.'
    });
  }
};

export const resendVerification = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const targetEmail =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    // Locate user via active JWT session or submitted email
    let userRecord = null;
    if (req.user?.id) {
      const safe = await store.findUserById(req.user.id);
      if (safe) {
        userRecord = await store.findUserByEmail(safe.email);
      }
    } else if (targetEmail) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(targetEmail)) {
        return res.status(400).json({
          success: false,
          error: 'Please enter a valid email address.'
        });
      }
      userRecord = await store.findUserByEmail(targetEmail);
    } else {
      return res.status(400).json({
        success: false,
        error: 'Please provide your email address or sign in to resend verification.'
      });
    }

    // Do not leak whether an arbitrary email belongs to an account when unauthenticated
    if (!userRecord) {
      return res.json({
        success: true,
        message: 'If an unverified account matches that email, a fresh verification link has been sent.'
      });
    }

    if (userRecord.emailVerified) {
      if (req.user?.id) {
        return res.json({
          success: true,
          alreadyVerified: true,
          message: 'Your email address is already verified.'
        });
      }
      return res.json({
        success: true,
        message: 'If an unverified account matches that email, a fresh verification link has been sent.'
      });
    }

    // Rotate token (replaces any prior unconsumed token hash)
    const rawToken = generateSecureToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + VERIFICATION_TTL_MS);
    await store.setEmailVerificationToken(userRecord.id, tokenHash, expiresAt);

    const appBaseUrl = getTrustedAppBaseUrl();
    const verificationUrl = `${appBaseUrl}/?view=verify-email&token=${encodeURIComponent(rawToken)}`;
    const template = emailTemplates.verificationEmail({
      name: userRecord.name,
      verificationUrl,
      expiresInHours: 24,
    });

    const delivery = await emailService.sendEmail({
      to: userRecord.email,
      email: template,
      dedupeKey: `resend-verify:${userRecord.id}`,
      dedupeWindowMs: 30_000,
    });

    await store.updateEmailDeliveryStatus(
      userRecord.id,
      delivery.status === 'accepted'
        ? 'sent'
        : delivery.status === 'skipped_unconfigured'
        ? 'unconfigured'
        : 'failed'
    );

    if (req.user?.id && !delivery.delivered && delivery.status === 'failed') {
      return res.status(502).json({
        success: false,
        code: 'EMAIL_DELIVERY_FAILED',
        error: 'Unable to reach email service right now. Please try again later.'
      });
    }

    return res.json({
      success: true,
      message: req.user?.id
        ? delivery.delivered
          ? 'Verification email sent. Please check your inbox.'
          : 'Verification link generated, but live SMTP delivery is currently unconfigured.'
        : 'If an unverified account matches that email, a fresh verification link has been sent.',
      data: req.user?.id
        ? { deliveryStatus: delivery.status }
        : undefined
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to resend verification email.'
    });
  }
};

export const forgotPassword = async (req: Request, res: Response) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!email || !emailRegex.test(email)) {
      return res.status(400).json({
        success: false,
        error: 'Please enter a valid email address.'
      });
    }

    const genericSuccessMessage =
      'If an account exists for that email address, we have sent password reset instructions.';

    const userRecord = await store.findUserByEmail(email);
    if (!userRecord) {
      // Constant generic response to prevent account enumeration
      return res.json({
        success: true,
        message: genericSuccessMessage
      });
    }

    const rawResetToken = generateSecureToken();
    const resetTokenHash = hashToken(rawResetToken);
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);
    await store.setPasswordResetToken(userRecord.id, resetTokenHash, expiresAt);

    const appBaseUrl = getTrustedAppBaseUrl();
    const resetUrl = `${appBaseUrl}/?view=reset-password&token=${encodeURIComponent(rawResetToken)}`;
    const template = emailTemplates.passwordResetEmail({
      name: userRecord.name,
      resetUrl,
      expiresInMinutes: 30,
    });

    await emailService.sendEmail({
      to: userRecord.email,
      email: template,
      dedupeKey: `reset:${userRecord.id}`,
      dedupeWindowMs: 30_000,
    });

    return res.json({
      success: true,
      message: genericSuccessMessage
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to process password reset request.'
    });
  }
};

export const validateResetToken = async (req: Request, res: Response) => {
  try {
    const rawToken =
      typeof req.query?.token === 'string'
        ? req.query.token.trim()
        : typeof req.body?.token === 'string'
        ? req.body.token.trim()
        : '';

    if (!rawToken) {
      return res.status(400).json({
        success: false,
        valid: false,
        code: 'INVALID_TOKEN',
        error: 'Reset token is required.'
      });
    }

    const check = await store.validatePasswordResetToken(rawToken);
    if (!check.valid) {
      return res.status(400).json({
        success: false,
        valid: false,
        code: check.reason === 'expired' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
        error:
          check.reason === 'expired'
            ? 'This password reset link has expired. Please request a new one.'
            : 'This password reset link is invalid or has already been used.'
      });
    }

    return res.json({
      success: true,
      valid: true
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to validate reset token.'
    });
  }
};

export const resetPassword = async (req: Request, res: Response) => {
  try {
    const { token, password, confirmPassword } = req.body;

    if (!token || typeof token !== 'string' || !token.trim()) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_TOKEN',
        error: 'Password reset token is required.'
      });
    }

    if (!password || typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({
        success: false,
        error: 'New password must be at least 6 characters long.'
      });
    }

    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        error: 'Passwords do not match. Please verify your confirmation.'
      });
    }

    const salt = await bcrypt.genSalt(10);
    const newPasswordHash = await bcrypt.hash(password, salt);

    const result = await store.consumePasswordResetTokenAndUpdatePassword(token.trim(), newPasswordHash);
    if (result.status === 'invalid') {
      return res.status(400).json({
        success: false,
        code: 'INVALID_TOKEN',
        error: 'This password reset link is invalid or has already been used.'
      });
    }
    if (result.status === 'expired') {
      return res.status(400).json({
        success: false,
        code: 'TOKEN_EXPIRED',
        error: 'This password reset link has expired. Please request a new one.'
      });
    }

    if (result.user) {
      const appBaseUrl = getTrustedAppBaseUrl();
      const changedTemplate = emailTemplates.passwordChangedEmail({
        name: result.user.name,
        changedAt: new Date().toUTCString(),
        loginUrl: `${appBaseUrl}/?view=signin`,
      });
      await emailService.sendEmail({
        to: result.user.email,
        email: changedTemplate,
        dedupeKey: `pwchanged:${result.user.id}:${Date.now().toString().slice(0, -4)}`,
        dedupeWindowMs: 10_000,
      });
    }

    return res.json({
      success: true,
      message: 'Your password has been reset successfully. You can now sign in with your new password.'
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to reset password.'
    });
  }
};

export const saveOnboarding = async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required to save onboarding preferences.'
      });
    }

    const onboardingData = req.body;
    const updatedUser = await store.updateUserOnboarding(req.user.id, onboardingData);

    if (!updatedUser) {
      return res.status(404).json({
        success: false,
        error: 'User account not found.'
      });
    }

    return res.json({
      success: true,
      data: updatedUser,
      message: 'Onboarding profile saved successfully.'
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to persist onboarding preferences.'
    });
  }
};

export const login = async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: 'Email and password are required.'
      });
    }

    const userRecord = await store.findUserByEmail(email);
    if (!userRecord) {
      return res.status(404).json({
        success: false,
        code: 'USER_NOT_FOUND',
        error: 'No account was found for this email. Please sign up first.'
      });
    }

    const isMatch = await bcrypt.compare(password, userRecord.passwordHash);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_PASSWORD',
        error: 'Incorrect password. Please verify your credentials and try again.'
      });
    }

    // Mandatory verification enforcement before granting access token / login session
    if (!userRecord.emailVerified) {
      return res.status(403).json({
        success: false,
        code: 'EMAIL_NOT_VERIFIED',
        requiresVerification: true,
        error: 'Please verify your email address before signing in. Check your inbox for the verification link or request a new one.'
      });
    }

    const token = jwt.sign(
      {
        id: userRecord.id,
        email: userRecord.email,
        role: userRecord.role,
        tokenVersion: userRecord.tokenVersion || 0,
      },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn as any }
    );

    const safeUser = store.getSafeUserRecord(userRecord);

    return res.json({
      success: true,
      data: {
        user: safeUser,
        token
      }
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to authenticate.'
    });
  }
};

export const logout = async (req: Request, res: Response) => {
  return res.json({
    success: true,
    message: 'Logged out successfully.'
  });
};

export const getMe = async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized'
      });
    }

    const user = await store.findUserById(req.user.id);
    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Session expired or user not found'
      });
    }

    return res.json({
      success: true,
      data: user
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to fetch current user profile.'
    });
  }
};

export const getEmailSystemStatus = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const verify = req.query.verify === 'true';
    const status = verify
      ? await emailService.verifyConnection()
      : emailService.getHealthStatus();

    return res.json({
      success: true,
      data: status
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: 'Failed to inspect email transport status.'
    });
  }
};

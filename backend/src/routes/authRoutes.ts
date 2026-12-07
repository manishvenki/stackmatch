import { Router } from 'express';
import {
  register,
  login,
  logout,
  getMe,
  saveOnboarding,
  verifyEmail,
  resendVerification,
  forgotPassword,
  validateResetToken,
  resetPassword,
  getEmailSystemStatus,
} from '../controllers/authController';
import { optionalAuth, requireAuth } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';

const router = Router();

const resendLimiter = createRateLimiter({
  keyPrefix: 'resend-verify',
  windowMs: 10 * 60 * 1000,
  maxRequests: 5,
  message: 'Too many verification email requests. Please wait before trying again.',
});

const forgotPasswordLimiter = createRateLimiter({
  keyPrefix: 'forgot-pw',
  windowMs: 15 * 60 * 1000,
  maxRequests: 5,
  message: 'Too many password reset requests. Please try again later.',
});

const resetPasswordLimiter = createRateLimiter({
  keyPrefix: 'reset-pw',
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  message: 'Too many password reset attempts. Please try again later.',
});

router.post('/register', register);
router.post('/login', login);
router.post('/logout', logout);
router.get('/me', requireAuth, getMe);
router.post('/onboarding', requireAuth, saveOnboarding);

// Email verification & password recovery
router.post('/verify-email', verifyEmail);
router.get('/verify-email', verifyEmail);
router.post('/resend-verification', optionalAuth, resendLimiter, resendVerification);
router.post('/forgot-password', forgotPasswordLimiter, forgotPassword);
router.get('/reset-password/validate', validateResetToken);
router.post('/reset-password', resetPasswordLimiter, resetPassword);
router.get('/email-status', requireAuth, getEmailSystemStatus);

export default router;

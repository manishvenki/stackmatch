import React, { useEffect, useState } from 'react';
import {
  MailCheck,
  MailWarning,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { StackMatchLogo } from '../components/brand/StackMatchLogo';
import { api } from '../services/api';
import { User } from '../types';

export interface VerifyEmailPageProps {
  token?: string;
  pendingEmail?: string;
  currentUser: User | null;
  onVerified: (user?: User) => void;
  onNavigateDashboard: () => void;
  onNavigateSignIn: () => void;
}

// Deduplicate concurrent/StrictMode verification calls for the exact same token
const inFlightVerifyCache = new Map<string, Promise<any>>();

export const VerifyEmailPage: React.FC<VerifyEmailPageProps> = ({
  token,
  pendingEmail,
  currentUser,
  onVerified,
  onNavigateDashboard,
  onNavigateSignIn,
}) => {
  const [status, setStatus] = useState<'pending' | 'verifying' | 'success' | 'expired' | 'invalid'>(
    token ? 'verifying' : currentUser?.emailVerified ? 'success' : 'pending'
  );
  const [message, setMessage] = useState<string>('');
  const [resendEmail, setResendEmail] = useState<string>(pendingEmail || currentUser?.email || '');
  const [resendLoading, setResendLoading] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    const verify = async () => {
      setStatus('verifying');
      try {
        let reqPromise = inFlightVerifyCache.get(token);
        if (!reqPromise) {
          reqPromise = api.verifyEmail(token);
          inFlightVerifyCache.set(token, reqPromise);
        }
        const res = await reqPromise;
        if (cancelled) return;
        setStatus('success');
        setMessage(res?.message || 'Your email address has been verified successfully.');
        onVerified(res?.user);
      } catch (err: any) {
        if (cancelled) return;
        const rawCode = err?.originalError?.code || '';
        const msg = err?.message || 'This verification link is invalid or has expired.';
        setMessage(msg);
        if (rawCode === 'TOKEN_EXPIRED' || msg.toLowerCase().includes('expired')) {
          setStatus('expired');
        } else {
          setStatus('invalid');
        }
      }
    };

    verify();
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = setTimeout(() => setCooldownSec((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldownSec]);

  const handleResend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (resendLoading || cooldownSec > 0) return;

    setResendFeedback(null);
    setResendLoading(true);
    try {
      const target = currentUser?.email ? undefined : resendEmail.trim();
      const res = await api.resendVerification(target);
      setResendFeedback({
        type: 'success',
        text: res?.message || 'Verification instructions have been sent.',
      });
      setCooldownSec(30);
    } catch (err: any) {
      setResendFeedback({
        type: 'error',
        text: err?.message || 'Unable to resend verification email right now.',
      });
    } finally {
      setResendLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F9FAFB] flex flex-col justify-center px-4 py-12 text-[#111827]">
      <div className="w-full max-w-md mx-auto bg-white rounded-2xl border border-[#E5E7EB] shadow-sm p-6 sm:p-8 space-y-6">
        {/* Brand Header */}
        <div className="flex items-center justify-between border-b border-[#F3F4F6] pb-4">
          <div className="flex items-center gap-2.5">
            <StackMatchLogo variant="mark" size="sm" />
            <div>
              <span className="font-extrabold text-sm text-[#111827] block">StackMatch</span>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#687280] block">
                Email Verification
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={currentUser ? onNavigateDashboard : onNavigateSignIn}
            className="text-xs font-semibold text-[#687280] hover:text-[#111827] inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{currentUser ? 'Dashboard' : 'Sign In'}</span>
          </button>
        </div>

        {/* Status Display */}
        {status === 'verifying' && (
          <div className="py-8 text-center space-y-3" role="status" aria-live="polite">
            <Loader2 className="w-10 h-10 text-[#2563EB] animate-spin mx-auto" />
            <h1 className="text-lg font-extrabold text-[#111827]">Verifying your email...</h1>
            <p className="text-xs text-[#687280]">Please wait while we validate your security token.</p>
          </div>
        )}

        {status === 'success' && (
          <div className="space-y-5 text-center py-2">
            <div className="w-12 h-12 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-extrabold text-[#111827]">Email Verified</h1>
              <p className="text-xs sm:text-sm text-[#4B5563] leading-relaxed">
                {message || 'Your email address is verified. Team invitations and workspace security features are now active.'}
              </p>
            </div>
            <Button
              variant="accent"
              size="lg"
              className="w-full justify-center font-bold"
              rightIcon={<ArrowRight className="w-4 h-4" />}
              onClick={currentUser ? onNavigateDashboard : onNavigateSignIn}
            >
              {currentUser ? 'Continue to Workspace' : 'Sign In to Workspace'}
            </Button>
          </div>
        )}

        {status === 'pending' && (
          <div className="space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[#2563EB] flex items-center justify-center shrink-0">
                <MailCheck className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h1 className="text-lg font-extrabold text-[#111827]">Verify your email address</h1>
                <p className="text-xs text-[#4B5563] leading-relaxed">
                  We sent a verification link to{' '}
                  <strong className="text-[#111827]">{pendingEmail || currentUser?.email || 'your email address'}</strong>.
                  Click the link inside to verify your account before signing in.
                </p>
              </div>
            </div>

            {resendFeedback && (
              <div
                role={resendFeedback.type === 'error' ? 'alert' : 'status'}
                className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                  resendFeedback.type === 'success'
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                    : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
                }`}
              >
                {resendFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{resendFeedback.text}</span>
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              <Button
                type="button"
                variant="primary"
                size="md"
                className="w-full justify-center font-bold"
                isLoading={resendLoading}
                disabled={cooldownSec > 0}
                leftIcon={<RefreshCw className="w-4 h-4" />}
                onClick={() => handleResend()}
              >
                {cooldownSec > 0 ? `Resend available in ${cooldownSec}s` : 'Resend Verification Email'}
              </Button>

              {currentUser && (
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  className="w-full justify-center"
                  onClick={onNavigateDashboard}
                >
                  Continue to Dashboard
                </Button>
              )}
            </div>
          </div>
        )}

        {(status === 'expired' || status === 'invalid') && (
          <div className="space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] flex items-center justify-center shrink-0">
                <MailWarning className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h1 className="text-lg font-extrabold text-[#111827]">
                  {status === 'expired' ? 'Verification link expired' : 'Invalid verification link'}
                </h1>
                <p className="text-xs text-[#4B5563] leading-relaxed">{message}</p>
              </div>
            </div>

            {resendFeedback && (
              <div
                role={resendFeedback.type === 'error' ? 'alert' : 'status'}
                className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                  resendFeedback.type === 'success'
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                    : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
                }`}
              >
                <span>{resendFeedback.text}</span>
              </div>
            )}

            <form onSubmit={handleResend} className="space-y-3 pt-1">
              {!currentUser && (
                <div>
                  <label htmlFor="verify-resend-email" className="block text-xs font-semibold text-[#374151] mb-1.5">
                    Account Email Address
                  </label>
                  <input
                    id="verify-resend-email"
                    type="email"
                    required
                    value={resendEmail}
                    onChange={(e) => setResendEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#D1D5DB] text-sm text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                  />
                </div>
              )}

              <Button
                type="submit"
                variant="accent"
                size="md"
                className="w-full justify-center font-bold"
                isLoading={resendLoading}
                disabled={cooldownSec > 0}
                leftIcon={<RefreshCw className="w-4 h-4" />}
              >
                {cooldownSec > 0 ? `Resend available in ${cooldownSec}s` : 'Send New Verification Link'}
              </Button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};

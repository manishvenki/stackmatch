import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, CheckCircle2, AlertCircle, ShieldCheck, Loader2, ArrowRight } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { StackMatchLogo } from '../components/brand/StackMatchLogo';
import { api } from '../services/api';

export interface ResetPasswordPageProps {
  token?: string;
  onNavigateSignIn: () => void;
  onNavigateForgotPassword: () => void;
}

export const ResetPasswordPage: React.FC<ResetPasswordPageProps> = ({
  token,
  onNavigateSignIn,
  onNavigateForgotPassword,
}) => {
  const [tokenState, setTokenState] = useState<'validating' | 'valid' | 'invalid' | 'expired' | 'done'>(
    token ? 'validating' : 'invalid'
  );
  const [tokenError, setTokenError] = useState<string>('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setTokenState('invalid');
      setTokenError('No password reset token was provided.');
      return;
    }

    let cancelled = false;
    const validate = async () => {
      setTokenState('validating');
      try {
        await api.validateResetToken(token);
        if (!cancelled) setTokenState('valid');
      } catch (err: any) {
        if (cancelled) return;
        const msg = err?.message || 'This reset link is invalid or has expired.';
        setTokenError(msg);
        if (msg.toLowerCase().includes('expired')) {
          setTokenState('expired');
        } else {
          setTokenState('invalid');
        }
      }
    };

    validate();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!token) return;
    if (password.length < 6) {
      setFormError('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setFormError('Passwords do not match. Please verify your confirmation.');
      return;
    }

    setIsLoading(true);
    try {
      await api.resetPassword(token, password, confirmPassword);
      setTokenState('done');
    } catch (err: any) {
      setFormError(err?.message || 'Failed to reset password. The link may have expired.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F9FAFB] flex flex-col justify-center px-4 py-12 text-[#111827]">
      <div className="w-full max-w-md mx-auto bg-white rounded-2xl border border-[#E5E7EB] shadow-sm p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-2.5 border-b border-[#F3F4F6] pb-4">
          <StackMatchLogo variant="mark" size="sm" />
          <div>
            <span className="font-extrabold text-sm text-[#111827] block">StackMatch</span>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#687280] block">
              Password Recovery
            </span>
          </div>
        </div>

        {tokenState === 'validating' && (
          <div className="py-8 text-center space-y-3" role="status">
            <Loader2 className="w-10 h-10 text-[#2563EB] animate-spin mx-auto" />
            <h1 className="text-lg font-extrabold text-[#111827]">Checking reset link...</h1>
          </div>
        )}

        {(tokenState === 'invalid' || tokenState === 'expired') && (
          <div className="space-y-5 text-center py-2">
            <div className="w-12 h-12 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-extrabold text-[#111827]">
                {tokenState === 'expired' ? 'Reset Link Expired' : 'Invalid Reset Link'}
              </h1>
              <p className="text-xs sm:text-sm text-[#4B5563] leading-relaxed">
                {tokenError || 'This password reset link is no longer valid.'}
              </p>
            </div>
            <div className="space-y-2">
              <Button
                variant="accent"
                size="lg"
                className="w-full justify-center font-bold"
                onClick={onNavigateForgotPassword}
              >
                Request New Reset Link
              </Button>
              <Button
                variant="outline"
                size="md"
                className="w-full justify-center"
                onClick={onNavigateSignIn}
              >
                Back to Sign In
              </Button>
            </div>
          </div>
        )}

        {tokenState === 'done' && (
          <div className="space-y-5 text-center py-2">
            <div className="w-12 h-12 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-extrabold text-[#111827]">Password Updated</h1>
              <p className="text-xs sm:text-sm text-[#4B5563] leading-relaxed">
                Your password has been reset securely and any previous active sessions were signed out.
              </p>
            </div>
            <Button
              variant="accent"
              size="lg"
              className="w-full justify-center font-bold"
              rightIcon={<ArrowRight className="w-4 h-4" />}
              onClick={onNavigateSignIn}
            >
              Sign In with New Password
            </Button>
          </div>
        )}

        {tokenState === 'valid' && (
          <div className="space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[#2563EB] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold text-[#111827]">Set a new password</h1>
                <p className="text-xs text-[#4B5563] mt-0.5">
                  Choose a strong password of at least 6 characters.
                </p>
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-start gap-2 text-xs text-[#DC2626]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="reset-password" className="block text-xs font-semibold text-[#374151] mb-1.5">
                  New Password
                </label>
                <div className="relative">
                  <input
                    id="reset-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    disabled={isLoading}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full px-3.5 py-2.5 pr-10 rounded-lg border border-[#D1D5DB] text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#374151] cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="reset-confirm-password" className="block text-xs font-semibold text-[#374151] mb-1.5">
                  Confirm New Password
                </label>
                <input
                  id="reset-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  disabled={isLoading}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#D1D5DB] text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                />
              </div>

              <Button
                type="submit"
                variant="accent"
                size="lg"
                className="w-full justify-center font-bold"
                isLoading={isLoading}
              >
                Update Password
              </Button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};

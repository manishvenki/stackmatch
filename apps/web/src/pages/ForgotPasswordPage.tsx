import React, { useState } from 'react';
import { ArrowLeft, Mail, CheckCircle2, AlertCircle, ArrowRight } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { StackMatchLogo } from '../components/brand/StackMatchLogo';
import { api } from '../services/api';

export interface ForgotPasswordPageProps {
  onNavigateSignIn: () => void;
  onNavigateHome: () => void;
}

export const ForgotPasswordPage: React.FC<ForgotPasswordPageProps> = ({
  onNavigateSignIn,
  onNavigateHome,
}) => {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationText, setConfirmationText] = useState<string>('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const clean = email.trim().toLowerCase();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setError('Please enter a valid email address.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await api.forgotPassword(clean);
      setConfirmationText(
        res?.message || 'If an account exists for that email address, we have sent password reset instructions.'
      );
      setSubmitted(true);
    } catch (err: any) {
      setError(err?.message || 'Unable to process password reset request right now.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F9FAFB] flex flex-col justify-center px-4 py-12 text-[#111827]">
      <div className="w-full max-w-md mx-auto bg-white rounded-2xl border border-[#E5E7EB] shadow-sm p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between border-b border-[#F3F4F6] pb-4">
          <button type="button" onClick={onNavigateHome} className="flex items-center gap-2 cursor-pointer">
            <StackMatchLogo variant="mark" size="sm" />
            <span className="font-extrabold text-sm text-[#111827]">StackMatch</span>
          </button>
          <button
            type="button"
            onClick={onNavigateSignIn}
            className="text-xs font-semibold text-[#2563EB] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Sign In</span>
          </button>
        </div>

        {submitted ? (
          <div className="space-y-5 text-center py-2">
            <div className="w-12 h-12 rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] text-[#2563EB] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h1 className="text-xl font-extrabold text-[#111827]">Check your email</h1>
              <p className="text-xs sm:text-sm text-[#4B5563] leading-relaxed">
                {confirmationText}
              </p>
              <p className="text-[11px] text-[#687280]">
                For security, password reset links expire in 30 minutes and can only be used once.
              </p>
            </div>
            <Button
              variant="primary"
              size="lg"
              className="w-full justify-center font-bold"
              onClick={onNavigateSignIn}
            >
              Return to Sign In
            </Button>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <h1 className="text-2xl font-extrabold text-[#111827] tracking-tight">Reset your password</h1>
              <p className="text-xs sm:text-sm text-[#4B5563]">
                Enter the email associated with your StackMatch account and we&apos;ll send a single-use reset link.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-start gap-2.5 text-xs text-[#DC2626]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="forgot-email" className="block text-xs font-semibold text-[#374151] mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="forgot-email"
                    type="email"
                    required
                    disabled={isLoading}
                    aria-invalid={!!error}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="name@company.com"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-lg border border-[#D1D5DB] text-sm text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#2563EB] focus:border-transparent"
                  />
                </div>
              </div>

              <Button
                type="submit"
                variant="accent"
                size="lg"
                className="w-full justify-center font-bold"
                isLoading={isLoading}
                rightIcon={<ArrowRight className="w-4 h-4" />}
              >
                Send Reset Link
              </Button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};

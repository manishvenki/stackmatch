import React, { useState } from 'react';
import { Eye, EyeOff, AlertCircle, Sparkles, CheckCircle2 } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import { api } from '../../services/api';
import { User } from '../../types';

export interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'login' | 'register';
  onAuthSuccess: (user: User) => void;
  onNavigateForgotPassword?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  initialMode = 'login',
  onAuthSuccess,
  onNavigateForgotPassword,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verificationPendingEmail, setVerificationPendingEmail] = useState<string | null>(null);
  const [needsVerificationOnLogin, setNeedsVerificationOnLogin] = useState(false);
  const [resendInfo, setResendInfo] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNeedsVerificationOnLogin(false);
    setResendInfo(null);

    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();

    if (!cleanEmail || !cleanPassword) {
      setError('Please provide your email address and password.');
      return;
    }

    if (mode === 'register') {
      if (!name.trim()) {
        setError('Please enter your full name.');
        return;
      }
      if (cleanPassword.length < 6) {
        setError('Password must be at least 6 characters long.');
        return;
      }
      if (cleanPassword !== confirmPassword.trim()) {
        setError('Passwords do not match. Please verify your password confirmation.');
        return;
      }
    }

    setIsLoading(true);

    try {
      if (mode === 'login') {
        const res = await api.login(cleanEmail, cleanPassword);
        onAuthSuccess(res.user);
        onClose();
      } else {
        const res = await api.register({
          name: name.trim(),
          username: username.trim() || name.trim().toLowerCase().replace(/\s+/g, '_'),
          email: cleanEmail,
          password: cleanPassword,
          confirmPassword: confirmPassword.trim(),
        });
        if (res.requiresVerification || !res.token) {
          setVerificationPendingEmail(res.user?.email || cleanEmail);
        } else {
          onAuthSuccess(res.user);
          onClose();
        }
      }
    } catch (err: any) {
      const rawCode = err?.originalError?.code || '';
      const msg = err?.message || 'Authentication failed. Please check your credentials.';
      setError(msg);
      if (rawCode === 'EMAIL_NOT_VERIFIED' || msg.toLowerCase().includes('verify your email')) {
        setNeedsVerificationOnLogin(true);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleUseDemo = () => {
    setEmail('demo@stackmatch.dev');
    setPassword('password123');
    setName('Alex Rivera');
    setMode('login');
    setError(null);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={mode === 'login' ? 'Sign in to StackMatch' : 'Create your StackMatch account'}
      description="Plan smarter. Choose better. Build with confidence."
      maxWidth="sm"
    >
      <div className="space-y-4">
        {/* Toggle Mode Tabs */}
        <div className="flex border-b border-[#E5E7EB] pb-2 gap-4 text-xs font-semibold" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`pb-1 border-b-2 transition-subtle cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] ${
              mode === 'login'
                ? 'border-[#111827] text-[#111827]'
                : 'border-transparent text-[#687280] hover:text-[#111827]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`pb-1 border-b-2 transition-subtle cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] ${
              mode === 'register'
                ? 'border-[#111827] text-[#111827]'
                : 'border-transparent text-[#687280] hover:text-[#111827]'
            }`}
          >
            Create Account
          </button>
        </div>

        {/* Demo Fast Login Helper */}
        {mode === 'login' && (
          <div className="p-2.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-between text-xs text-[#1E40AF]">
            <div className="flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" />
              <span className="font-medium">Testing as Founder?</span>
            </div>
            <button
              type="button"
              onClick={handleUseDemo}
              className="text-xs font-bold text-[#2563EB] hover:underline cursor-pointer"
            >
              Fill Demo Credentials
            </button>
          </div>
        )}

        {/* Verification Pending State */}
        {verificationPendingEmail && (
          <div className="p-3.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] space-y-2 text-xs text-[#1E40AF]">
            <div className="flex items-center gap-2 font-bold">
              <CheckCircle2 className="w-4 h-4 text-[#2563EB]" />
              <span>Verify your email to sign in</span>
            </div>
            <p className="leading-relaxed">
              We sent a verification link to <strong>{verificationPendingEmail}</strong>. Open the link in your inbox before signing in.
            </p>
            <button
              type="button"
              onClick={async () => {
                const res = await api.resendVerification(verificationPendingEmail);
                setResendInfo(res?.message || 'Verification email sent.');
              }}
              className="font-bold text-[#2563EB] hover:underline cursor-pointer"
            >
              Resend Verification Email
            </button>
            {resendInfo && <p className="font-semibold text-[#065F46]">{resendInfo}</p>}
          </div>
        )}

        {/* Error Alert */}
        {error && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] flex items-start gap-2 text-xs text-[#DC2626]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <span className="leading-relaxed block">{error}</span>
              {needsVerificationOnLogin && email.trim() && (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await api.resendVerification(email.trim().toLowerCase());
                    setResendInfo(res?.message || 'Verification link sent.');
                  }}
                  className="font-bold text-[#2563EB] hover:underline cursor-pointer block"
                >
                  Resend Verification Email →
                </button>
              )}
              {resendInfo && <p className="font-semibold text-[#065F46]">{resendInfo}</p>}
            </div>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'register' && (
            <>
              <Input
                label="Full Name"
                placeholder="Alex Rivera"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                disabled={isLoading}
              />
              <Input
                label="Username (optional)"
                placeholder="alex_rivera"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={isLoading}
              />
            </>
          )}

          <Input
            label="Email Address"
            type="email"
            placeholder="name@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            disabled={isLoading}
          />

          <div className="relative">
            <Input
              label="Password"
              type={showPassword ? 'text' : 'password'}
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              disabled={isLoading}
              rightIcon={
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="text-[#9CA3AF] hover:text-[#374151] focus:outline-none"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              }
            />
          </div>

          {mode === 'login' && onNavigateForgotPassword && (
            <div className="flex justify-end -mt-1">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateForgotPassword();
                }}
                className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
          )}

          {mode === 'register' && (
            <Input
              label="Confirm Password"
              type={showPassword ? 'text' : 'password'}
              placeholder="••••••••"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              disabled={isLoading}
            />
          )}

          <Button
            type="submit"
            variant="primary"
            size="md"
            className="w-full font-bold shadow-xs mt-2"
            isLoading={isLoading}
          >
            {mode === 'login' ? 'Sign In to Studio' : 'Create Account'}
          </Button>
        </form>
      </div>
    </Modal>
  );
};

export default AuthModal;

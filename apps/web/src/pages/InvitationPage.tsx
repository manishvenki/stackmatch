import React, { useEffect, useState } from 'react';
import {
  Users,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Loader2,
  ArrowRight,
  MailCheck,
  Shield,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { StackMatchLogo } from '../components/brand/StackMatchLogo';
import { api } from '../services/api';
import { User } from '../types';

export interface InvitationPageProps {
  token?: string;
  currentUser: User | null;
  onAccepted: (projectId?: string) => void;
  onNavigateSignIn: () => void;
  onNavigateDashboard: () => void;
  onNavigateVerify: () => void;
}

export const InvitationPage: React.FC<InvitationPageProps> = ({
  token,
  currentUser,
  onAccepted,
  onNavigateSignIn,
  onNavigateDashboard,
  onNavigateVerify,
}) => {
  const [state, setState] = useState<'loading' | 'ready' | 'accepted' | 'rejected' | 'invalid'>(
    token ? 'loading' : 'invalid'
  );
  const [inviteInfo, setInviteInfo] = useState<{
    projectName: string;
    inviterName: string;
    role: string;
    inviteeEmailHint: string;
    expiresAt: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!token) {
      setState('invalid');
      setErrorMsg('No invitation token was provided.');
      return;
    }

    let cancelled = false;
    const load = async () => {
      setState('loading');
      try {
        const res = await api.validateInvitation(token);
        if (!cancelled) {
          setInviteInfo(res);
          setState('ready');
        }
      } catch (err: any) {
        if (!cancelled) {
          setErrorMsg(err?.message || 'This invitation link is invalid, expired, or has already been used.');
          setState('invalid');
        }
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleAccept = async () => {
    if (!token || isSubmitting) return;
    if (!currentUser) {
      onNavigateSignIn();
      return;
    }
    setErrorMsg('');
    setIsSubmitting(true);
    try {
      const res = await api.acceptInvitation(token);
      setState('accepted');
      setTimeout(() => {
        onAccepted(res?.projectId);
      }, 900);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to accept invitation.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!token || isSubmitting) return;
    setErrorMsg('');
    setIsSubmitting(true);
    try {
      await api.rejectInvitation(token);
      setState('rejected');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to decline invitation.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F9FAFB] flex flex-col justify-center px-4 py-12 text-[#111827]">
      <div className="w-full max-w-md mx-auto bg-white rounded-2xl border border-[#E5E7EB] shadow-sm p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between border-b border-[#F3F4F6] pb-4">
          <div className="flex items-center gap-2.5">
            <StackMatchLogo variant="mark" size="sm" />
            <div>
              <span className="font-extrabold text-sm text-[#111827] block">StackMatch</span>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#687280] block">
                Team Collaboration
              </span>
            </div>
          </div>
          <Badge variant="highlight">Invitation</Badge>
        </div>

        {state === 'loading' && (
          <div className="py-8 text-center space-y-3" role="status">
            <Loader2 className="w-10 h-10 text-[#2563EB] animate-spin mx-auto" />
            <h1 className="text-lg font-extrabold text-[#111827]">Loading invitation...</h1>
          </div>
        )}

        {state === 'invalid' && (
          <div className="space-y-5 text-center py-2">
            <div className="w-12 h-12 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-extrabold text-[#111827]">Invitation Unavailable</h1>
              <p className="text-xs sm:text-sm text-[#4B5563] leading-relaxed">{errorMsg}</p>
            </div>
            <Button
              variant="primary"
              size="md"
              className="w-full justify-center"
              onClick={currentUser ? onNavigateDashboard : onNavigateSignIn}
            >
              {currentUser ? 'Return to Dashboard' : 'Go to Sign In'}
            </Button>
          </div>
        )}

        {state === 'accepted' && (
          <div className="space-y-5 text-center py-2">
            <div className="w-12 h-12 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-extrabold text-[#111827]">Invitation Accepted</h1>
              <p className="text-xs sm:text-sm text-[#4B5563]">
                You now have access to <strong>{inviteInfo?.projectName}</strong>. Redirecting to workspace...
              </p>
            </div>
          </div>
        )}

        {state === 'rejected' && (
          <div className="space-y-5 text-center py-2">
            <div className="w-12 h-12 rounded-2xl bg-[#F3F4F6] border border-[#E5E7EB] text-[#687280] flex items-center justify-center mx-auto">
              <XCircle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-extrabold text-[#111827]">Invitation Declined</h1>
              <p className="text-xs sm:text-sm text-[#4B5563]">
                You declined the invitation to collaborate on <strong>{inviteInfo?.projectName}</strong>.
              </p>
            </div>
            <Button
              variant="outline"
              size="md"
              className="w-full justify-center"
              onClick={currentUser ? onNavigateDashboard : onNavigateSignIn}
            >
              {currentUser ? 'Back to Dashboard' : 'Sign In'}
            </Button>
          </div>
        )}

        {state === 'ready' && inviteInfo && (
          <div className="space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[#2563EB] flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg font-extrabold text-[#111827]">
                  You&apos;re invited to collaborate
                </h1>
                <p className="text-xs text-[#4B5563] mt-0.5">
                  <strong>{inviteInfo.inviterName}</strong> invited{' '}
                  <span className="font-mono">{inviteInfo.inviteeEmailHint}</span> to join a project plan.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#687280] font-semibold">Project Blueprint</span>
                <span className="font-bold text-[#111827]">{inviteInfo.projectName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#687280] font-semibold">Assigned Role</span>
                <span className="font-bold text-[#2563EB] capitalize">{inviteInfo.role}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#687280] font-semibold">Expires</span>
                <span className="font-medium text-[#374151]">
                  {new Date(inviteInfo.expiresAt).toLocaleDateString()}
                </span>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-start gap-2 text-xs text-[#DC2626]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {!currentUser ? (
              <div className="p-3.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-xs text-[#1E40AF] space-y-2">
                <div className="flex items-center gap-2 font-semibold">
                  <Shield className="w-4 h-4 text-[#2563EB]" />
                  <span>Sign in required to accept</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  Please sign in with the invited email account ({inviteInfo.inviteeEmailHint}) to accept and join this project.
                </p>
              </div>
            ) : !currentUser.emailVerified ? (
              <div className="p-3.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] space-y-2">
                <div className="flex items-center gap-2 font-semibold">
                  <MailCheck className="w-4 h-4 text-[#D97706]" />
                  <span>Verify your email first</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  Your account ({currentUser.email}) must be verified before joining collaborative workspaces.
                </p>
                <button
                  type="button"
                  onClick={onNavigateVerify}
                  className="font-bold text-[#2563EB] hover:underline cursor-pointer"
                >
                  Open Email Verification →
                </button>
              </div>
            ) : null}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <Button
                variant="accent"
                size="md"
                className="flex-1 justify-center font-bold"
                isLoading={isSubmitting}
                rightIcon={<ArrowRight className="w-4 h-4" />}
                onClick={handleAccept}
              >
                {currentUser ? 'Accept Invitation' : 'Sign In to Accept'}
              </Button>
              <Button
                variant="outline"
                size="md"
                className="sm:w-32 justify-center"
                disabled={isSubmitting}
                onClick={handleReject}
              >
                Decline
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

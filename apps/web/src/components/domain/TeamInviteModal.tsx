import React, { useEffect, useState } from 'react';
import { Users, Mail, Send, Trash2, AlertCircle, CheckCircle2, Clock, MailWarning } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { api } from '../../services/api';
import { Project, ProjectCollaborator, TeamInvitation, User } from '../../types';

export interface TeamInviteModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: Project;
  currentUser: User | null;
  onNavigateVerifyEmail?: () => void;
}

export const TeamInviteModal: React.FC<TeamInviteModalProps> = ({
  isOpen,
  onClose,
  project,
  currentUser,
  onNavigateVerifyEmail,
}) => {
  const [inviteEmail, setInviteEmail] = useState('');
  const [role, setRole] = useState<'editor' | 'viewer'>('editor');
  const [invitations, setInvitations] = useState<TeamInvitation[]>([]);
  const [collaborators, setCollaborators] = useState<ProjectCollaborator[]>(project.collaborators || []);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const isOwner = Boolean(currentUser && project.userId === currentUser.id);
  const isVerified = Boolean(currentUser?.emailVerified);

  const loadInvitations = async () => {
    if (!currentUser) return;
    setIsLoadingList(true);
    try {
      const res = await api.getProjectInvitations(project.id);
      setInvitations(res?.invitations || []);
      setCollaborators(res?.collaborators || []);
    } catch (_) {
      // May fail on non-backend sample projects when offline
    } finally {
      setIsLoadingList(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setFeedback(null);
      loadInvitations();
    }
  }, [isOpen, project.id]);

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const clean = inviteEmail.trim().toLowerCase();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setFeedback({ type: 'error', text: 'Please enter a valid collaborator email address.' });
      return;
    }

    setIsSending(true);
    try {
      const res = await api.createProjectInvitation(project.id, clean, role);
      setInviteEmail('');
      setFeedback({
        type: 'success',
        text: res?.message || `Invitation created for ${clean}.`,
      });
      await loadInvitations();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Unable to send invitation.',
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleRevoke = async (inviteId: string) => {
    try {
      await api.revokeProjectInvitation(project.id, inviteId);
      setInvitations((prev) =>
        prev.map((i) => (i.id === inviteId ? { ...i, status: 'revoked' } : i))
      );
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to revoke invitation.' });
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Invite Team & Collaborators"
      description={`Manage collaborator access for "${project.name}".`}
      maxWidth="md"
    >
      <div className="space-y-5">
        {!currentUser ? (
          <div className="p-4 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs text-[#4B5563]">
            Please sign in to your StackMatch account to invite collaborators or view project team members.
          </div>
        ) : !isVerified ? (
          <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] space-y-2">
            <div className="flex items-center gap-2 font-bold">
              <MailWarning className="w-4 h-4 text-[#D97706]" />
              <span>Email Verification Required</span>
            </div>
            <p className="leading-relaxed">
              For security and anti-spam protection, verify your email address ({currentUser.email}) before sending team invitations.
            </p>
            {onNavigateVerifyEmail && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateVerifyEmail();
                }}
                className="font-bold text-[#2563EB] hover:underline cursor-pointer"
              >
                Verify Email Now →
              </button>
            )}
          </div>
        ) : !isOwner ? (
          <div className="p-4 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs text-[#4B5563]">
            Only the project owner can send or revoke team invitations for this workspace.
          </div>
        ) : (
          <form onSubmit={handleSendInvite} className="space-y-3">
            {feedback && (
              <div
                role={feedback.type === 'error' ? 'alert' : 'status'}
                className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                  feedback.type === 'success'
                    ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                    : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
                }`}
              >
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Mail className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  disabled={isSending}
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="teammate@company.com"
                  aria-label="Collaborator email address"
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#D1D5DB] text-xs sm:text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                />
              </div>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as 'editor' | 'viewer')}
                aria-label="Collaborator role"
                disabled={isSending}
                className="px-3 py-2 rounded-lg border border-[#D1D5DB] bg-white text-xs font-semibold text-[#374151] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              >
                <option value="editor">Editor</option>
                <option value="viewer">Viewer</option>
              </select>
              <Button
                type="submit"
                variant="accent"
                size="sm"
                isLoading={isSending}
                leftIcon={<Send className="w-3.5 h-3.5" />}
                className="h-9.5 px-4 font-bold"
              >
                Invite
              </Button>
            </div>
          </form>
        )}

        {/* Active Collaborators */}
        {collaborators.length > 0 && (
          <div className="space-y-2 border-t border-[#F3F4F6] pt-4">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#687280] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              <span>Active Collaborators ({collaborators.length})</span>
            </h4>
            <div className="space-y-1.5">
              {collaborators.map((c, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] text-xs"
                >
                  <div>
                    <span className="font-semibold text-[#111827]">{c.name || c.email}</span>
                    {c.name && <span className="text-[#687280] ml-1.5">({c.email})</span>}
                  </div>
                  <Badge variant="success">{c.role}</Badge>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Sent Invitations History */}
        <div className="space-y-2 border-t border-[#F3F4F6] pt-4">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#687280] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            <span>Invitations</span>
          </h4>
          {isLoadingList ? (
            <p className="text-xs text-[#687280]">Loading invitations...</p>
          ) : invitations.length === 0 ? (
            <p className="text-xs text-[#687280]">No invitations sent for this project yet.</p>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {invitations.map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-white border border-[#E5E7EB] text-xs gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#111827] truncate">{inv.inviteeEmail}</p>
                    <p className="text-[10px] text-[#687280] capitalize">
                      Role: {inv.role} &middot; Status: {inv.status}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge
                      variant={
                        inv.status === 'accepted'
                          ? 'success'
                          : inv.status === 'pending'
                          ? 'highlight'
                          : 'neutral'
                      }
                    >
                      {inv.status}
                    </Badge>
                    {isOwner && inv.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => handleRevoke(inv.id)}
                        aria-label={`Revoke invitation for ${inv.inviteeEmail}`}
                        className="p-1 text-[#687280] hover:text-[#DC2626] rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

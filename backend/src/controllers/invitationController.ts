import { Request, Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { store } from '../services/store';
import { emailService } from '../services/emailService';
import { emailTemplates } from '../services/emailTemplates';
import {
  generateSecureToken,
  getTrustedAppBaseUrl,
  hashToken,
  redactEmail,
} from '../services/tokenService';

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export const createInvitation = async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, error: 'Authentication required.' });
    }

    const { id: projectId } = req.params;
    const { email, role = 'editor' } = req.body;

    if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({
        success: false,
        error: 'Please enter a valid collaborator email address.',
      });
    }

    if (role !== 'editor' && role !== 'viewer') {
      return res.status(400).json({
        success: false,
        error: 'Role must be either "editor" or "viewer".',
      });
    }

    const project = await store.getProjectById(projectId);
    if (!project) {
      return res.status(404).json({
        success: false,
        error: 'Project not found.',
      });
    }

    // Strict authorization check: only the project owner can send workspace invitations
    if (project.userId !== req.user.id) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        error: 'Only the project owner can invite collaborators to this project.',
      });
    }

    const inviteeEmail = email.trim().toLowerCase();
    if (inviteeEmail === req.user.email.toLowerCase()) {
      return res.status(400).json({
        success: false,
        error: 'You are already the owner of this project.',
      });
    }

    const inviter = await store.findUserById(req.user.id);
    const inviterName = inviter?.name || 'StackMatch Owner';

    const rawToken = generateSecureToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);

    const result = await store.createInvitation({
      projectId: project.id,
      projectName: project.name,
      inviterId: req.user.id,
      inviterName,
      inviteeEmail,
      role,
      tokenHash,
      expiresAt,
    });

    if (!result.created || !result.invitation) {
      const msg =
        result.reason === 'ALREADY_COLLABORATOR'
          ? 'This user is already a collaborator on this project.'
          : 'An active pending invitation has already been sent to this email address.';
      return res.status(409).json({
        success: false,
        code: result.reason,
        error: msg,
      });
    }

    const appBaseUrl = getTrustedAppBaseUrl();
    const inviteUrl = `${appBaseUrl}/?view=invitation&token=${encodeURIComponent(rawToken)}`;
    const template = emailTemplates.teamInvitationEmail({
      inviterName,
      projectName: project.name,
      role,
      inviteUrl,
      expiresInDays: 7,
    });

    const delivery = await emailService.sendEmail({
      to: inviteeEmail,
      email: template,
      dedupeKey: `invite:${project.id}:${inviteeEmail}`,
      dedupeWindowMs: 30_000,
    });

    return res.status(201).json({
      success: true,
      data: {
        invitation: result.invitation,
        emailDelivery: {
          delivered: delivery.delivered,
          status: delivery.status,
          note: delivery.note,
        },
      },
      message: delivery.delivered
        ? `Invitation sent to ${inviteeEmail}.`
        : 'Invitation created, though live SMTP dispatch is unconfigured.',
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to send team invitation.',
    });
  }
};

export const listProjectInvitations = async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, error: 'Authentication required.' });
    }

    const { id: projectId } = req.params;
    const project = await store.getProjectById(projectId);
    if (!project) {
      return res.status(404).json({ success: false, error: 'Project not found.' });
    }

    const isOwner = project.userId === req.user.id;
    const isCollaborator = Boolean(
      project.collaborators?.some(
        (c) => c.userId === req.user?.id || c.email.toLowerCase() === req.user?.email.toLowerCase()
      )
    );
    if (!isOwner && !isCollaborator) {
      return res.status(403).json({
        success: false,
        error: 'You do not have permission to view invitations for this project.',
      });
    }

    const invitations = await store.getInvitationsByProject(projectId);
    return res.json({
      success: true,
      data: {
        invitations,
        collaborators: project.collaborators || [],
      },
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to list project invitations.',
    });
  }
};

export const revokeProjectInvitation = async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, error: 'Authentication required.' });
    }

    const { id: projectId, inviteId } = req.params;
    const project = await store.getProjectById(projectId);
    if (!project) {
      return res.status(404).json({ success: false, error: 'Project not found.' });
    }

    if (project.userId !== req.user.id) {
      return res.status(403).json({
        success: false,
        error: 'Only the project owner can revoke invitations.',
      });
    }

    const revoked = await store.revokeInvitation(projectId, inviteId);
    if (!revoked) {
      return res.status(404).json({
        success: false,
        error: 'Pending invitation not found or already closed.',
      });
    }

    return res.json({
      success: true,
      message: 'Invitation revoked successfully.',
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to revoke invitation.',
    });
  }
};

export const validateInvitation = async (req: Request, res: Response) => {
  try {
    const rawToken = typeof req.query?.token === 'string' ? req.query.token.trim() : '';
    if (!rawToken) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_TOKEN',
        error: 'Invitation token is required.',
      });
    }

    const result = await store.validateInvitationToken(rawToken);
    if (!result.valid || !result.invitation) {
      const statusMap: Record<string, { code: string; msg: string }> = {
        expired: { code: 'TOKEN_EXPIRED', msg: 'This invitation has expired.' },
        revoked: { code: 'INVITATION_REVOKED', msg: 'This invitation was revoked by the project owner.' },
        already_responded: { code: 'ALREADY_RESPONDED', msg: 'This invitation has already been used.' },
        invalid: { code: 'INVALID_TOKEN', msg: 'This invitation link is invalid.' },
      };
      const detail = statusMap[result.reason || 'invalid'];
      return res.status(400).json({
        success: false,
        code: detail.code,
        error: detail.msg,
      });
    }

    // Return only non-sensitive preview metadata (never leak private project architecture or requirements)
    const inv = result.invitation;
    return res.json({
      success: true,
      data: {
        id: inv.id,
        projectName: inv.projectName,
        inviterName: inv.inviterName,
        role: inv.role,
        inviteeEmailHint: redactEmail(inv.inviteeEmail),
        expiresAt: inv.expiresAt,
        status: inv.status,
      },
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to validate invitation.',
    });
  }
};

export const acceptInvitation = async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: 'Please sign in with the invited email account to accept this invitation.',
      });
    }

    const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!rawToken) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_TOKEN',
        error: 'Invitation token is required.',
      });
    }

    const currentUser = await store.findUserById(req.user.id);
    if (!currentUser) {
      return res.status(401).json({ success: false, error: 'Account not found.' });
    }

    if (!currentUser.emailVerified) {
      return res.status(403).json({
        success: false,
        code: 'EMAIL_NOT_VERIFIED',
        error: 'Please verify your email address before accepting a team invitation.',
      });
    }

    const result = await store.acceptInvitation(rawToken, currentUser);
    if (result.status === 'email_mismatch') {
      return res.status(403).json({
        success: false,
        code: 'EMAIL_MISMATCH',
        error: 'This invitation was issued for a different email address.',
      });
    }

    if (result.status !== 'accepted') {
      return res.status(400).json({
        success: false,
        code: result.status.toUpperCase(),
        error: `Unable to accept invitation (${result.status.replace('_', ' ')}).`,
      });
    }

    // Notify inviter via email
    if (result.invitation) {
      const inviter = await store.findUserById(result.invitation.inviterId);
      if (inviter?.email) {
        const appBaseUrl = getTrustedAppBaseUrl();
        const noticeTemplate = emailTemplates.accountNotificationEmail({
          name: inviter.name,
          title: `${currentUser.name} joined "${result.invitation.projectName}"`,
          message: `${currentUser.name} (${currentUser.email}) accepted your team invitation and joined "${result.invitation.projectName}" as ${result.invitation.role}.`,
          actionLabel: 'Open Project Workspace',
          actionUrl: `${appBaseUrl}/?view=overview`,
        });
        await emailService.sendEmail({
          to: inviter.email,
          email: noticeTemplate,
          dedupeKey: `invite-accepted:${result.invitation.id}`,
          dedupeWindowMs: 60_000,
        });
      }
    }

    return res.json({
      success: true,
      message: `You have joined "${result.invitation?.projectName || 'the project'}"!`,
      data: {
        invitation: result.invitation,
        projectId: result.invitation?.projectId,
      },
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to accept invitation.',
    });
  }
};

export const rejectInvitation = async (req: Request, res: Response) => {
  try {
    const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!rawToken) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_TOKEN',
        error: 'Invitation token is required.',
      });
    }

    const result = await store.rejectInvitation(rawToken);
    if (result.status !== 'rejected') {
      return res.status(400).json({
        success: false,
        code: result.status.toUpperCase(),
        error: `Unable to reject invitation (${result.status.replace('_', ' ')}).`,
      });
    }

    return res.json({
      success: true,
      message: 'Invitation declined.',
      data: { invitation: result.invitation },
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to reject invitation.',
    });
  }
};

import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { store } from '../services/store';
import { emailService } from '../services/emailService';
import { emailTemplates } from '../services/emailTemplates';
import { getTrustedAppBaseUrl } from '../services/tokenService';
import { ProjectReport, User } from '../types/index';

/**
 * Shared helper that dispatches a report completion email strictly once for a
 * completed, persisted report and updates notification state safely without
 * threatening the persisted report if SMTP fails.
 */
export async function sendReportCompletionNotification(
  report: ProjectReport,
  owner: User
): Promise<{ report: ProjectReport; emailDelivered: boolean; note: string }> {
  if (report.status !== 'completed') {
    return {
      report,
      emailDelivered: false,
      note: 'Report is not in completed state; skipped notification.',
    };
  }

  if (report.notificationStatus === 'sent') {
    return {
      report,
      emailDelivered: true,
      note: 'Report completion email was already sent (duplicate prevented).',
    };
  }

  if (!owner.emailVerified) {
    const updated =
      (await store.updateReportNotificationStatus(
        report.id,
        'failed',
        'Recipient email address is not verified.'
      )) || report;
    return {
      report: updated,
      emailDelivered: false,
      note: 'Skipped email because report owner email is not verified.',
    };
  }

  const lockAcquired = store.claimReportNotificationLock(report.id);
  if (!lockAcquired) {
    const latest = (await store.getReportById(report.id)) || report;
    return {
      report: latest,
      emailDelivered: latest.notificationStatus === 'sent',
      note: 'Notification already dispatched or in progress (duplicate prevented).',
    };
  }

  try {
    const appBaseUrl = getTrustedAppBaseUrl();
    const reportUrl = `${appBaseUrl}/?view=report&reportId=${encodeURIComponent(report.id)}`;
    const completedDisplay = report.completedAt
      ? new Date(report.completedAt).toUTCString()
      : new Date().toUTCString();

    const template = emailTemplates.reportReadyEmail({
      userName: owner.name,
      reportTitle: report.title,
      completedAt: completedDisplay,
      reportUrl,
    });

    const delivery = await emailService.sendEmail({
      to: owner.email,
      email: template,
      dedupeKey: `report-ready:${report.id}`,
      dedupeWindowMs: 60_000,
    });

    if (delivery.delivered && delivery.status === 'accepted') {
      const updated =
        (await store.updateReportNotificationStatus(report.id, 'sent')) || report;
      return {
        report: updated,
        emailDelivered: true,
        note: delivery.note,
      };
    }

    const updated =
      (await store.updateReportNotificationStatus(
        report.id,
        'failed',
        delivery.errorMessage || delivery.note
      )) || report;

    return {
      report: updated,
      emailDelivered: false,
      note: delivery.note,
    };
  } finally {
    store.releaseReportNotificationLock(report.id);
  }
}

export const listUserReports = async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, error: 'Authentication required.' });
    }
    const reports = await store.getReportsByUser(req.user.id);
    return res.json({ success: true, data: reports });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to fetch reports.',
    });
  }
};

export const listProjectReports = async (req: AuthenticatedRequest, res: Response) => {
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
        code: 'FORBIDDEN',
        error: 'You do not have permission to view reports for this project.',
      });
    }

    const reports = await store.getReportsByProject(projectId);
    return res.json({ success: true, data: reports });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to list project reports.',
    });
  }
};

export const getReportById = async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, error: 'Authentication required to view private reports.' });
    }

    const { reportId } = req.params;
    const report = await store.getReportById(reportId);
    if (!report) {
      return res.status(404).json({
        success: false,
        code: 'REPORT_NOT_FOUND',
        error: 'This report could not be found or has been deleted.',
      });
    }

    const project = await store.getProjectById(report.projectId);
    if (!project) {
      return res.status(404).json({
        success: false,
        code: 'REPORT_NOT_FOUND',
        error: 'The project associated with this report has been deleted.',
      });
    }

    const isOwner = report.userId === req.user.id || project.userId === req.user.id;
    const isCollaborator = Boolean(
      project.collaborators?.some(
        (c) => c.userId === req.user?.id || c.email.toLowerCase() === req.user?.email.toLowerCase()
      )
    );

    if (!isOwner && !isCollaborator) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        error: 'Access denied. You do not have permission to view another user\'s report.',
      });
    }

    return res.json({
      success: true,
      data: {
        report,
        project,
      },
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to retrieve report.',
    });
  }
};

export const retryReportNotification = async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, error: 'Authentication required.' });
    }

    const { reportId } = req.params;
    const report = await store.getReportById(reportId);
    if (!report) {
      return res.status(404).json({
        success: false,
        code: 'REPORT_NOT_FOUND',
        error: 'Report not found or has been deleted.',
      });
    }

    if (report.userId !== req.user.id) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        error: 'Only the report owner can retry completion notification delivery.',
      });
    }

    if (report.status !== 'completed') {
      return res.status(400).json({
        success: false,
        error: 'Notification retry is only available for completed reports.',
      });
    }

    if (report.notificationStatus === 'sent') {
      return res.json({
        success: true,
        alreadySent: true,
        message: 'Completion notification was already delivered.',
        data: { report },
      });
    }

    const owner = await store.findUserById(req.user.id);
    if (!owner) {
      return res.status(404).json({ success: false, error: 'User account not found.' });
    }

    // Clear short dedupe cache so manual retry proceeds cleanly while preserving duplicate lock
    emailService.clearRecentSendCache();
    const outcome = await sendReportCompletionNotification(report, owner);

    return res.json({
      success: true,
      emailDelivered: outcome.emailDelivered,
      message: outcome.emailDelivered
        ? `Report completion email sent to ${owner.email}.`
        : 'Report remains saved, but email notification could not be sent yet.',
      data: {
        report: outcome.report,
        note: outcome.note,
      },
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to retry report notification.',
    });
  }
};

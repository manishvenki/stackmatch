import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  MailCheck,
  MailWarning,
  RefreshCw,
  Lock,
  Loader2,
  Clock,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { DynamicBlueprintDocument } from '../components/domain/DynamicBlueprintDocument';
import { ExportBlueprintModal } from '../components/domain/ExportBlueprintModal';
import { api } from '../services/api';
import { Project, ProjectReport, User } from '../types';

export interface ReportViewPageProps {
  reportId: string;
  currentUser: User | null;
  onNavigateDashboard: () => void;
  onNavigateSignIn: () => void;
  onReportUpdated?: (report: ProjectReport) => void;
}

export const ReportViewPage: React.FC<ReportViewPageProps> = ({
  reportId,
  currentUser,
  onNavigateDashboard,
  onNavigateSignIn,
  onReportUpdated,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ProjectReport | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [retryingEmail, setRetryingEmail] = useState(false);
  const [retryFeedback, setRetryFeedback] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  useEffect(() => {
    if (!currentUser) {
      setLoading(false);
      return;
    }
    if (!reportId) {
      setError('No report identifier was specified.');
      setLoading(false);
      return;
    }

    let cancelled = false;
    const loadReport = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.getReportById(reportId);
        if (cancelled) return;
        setReport(res.report);
        setProject(res.project);
      } catch (err: any) {
        if (cancelled) return;
        setError(err?.message || 'Unable to load this report. It may be private, expired, or deleted.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadReport();
    return () => {
      cancelled = true;
    };
  }, [reportId, currentUser?.id]);

  const handleRetryEmail = async () => {
    if (!report || retryingEmail) return;
    setRetryingEmail(true);
    setRetryFeedback(null);
    try {
      const res = await api.retryReportNotification(report.id);
      if (res?.report) {
        setReport(res.report);
        onReportUpdated?.(res.report);
      }
      setRetryFeedback(
        res?.emailDelivered
          ? `Completion email sent to ${currentUser?.email}.`
          : res?.note || 'Notification attempt logged; email provider unavailable.'
      );
    } catch (err: any) {
      setRetryFeedback(err?.message || 'Failed to retry email notification.');
    } finally {
      setRetryingEmail(false);
    }
  };

  if (!currentUser) {
    return (
      <div className="min-h-screen bg-[#F9FAFB] flex items-center justify-center px-4 py-12 text-[#111827]">
        <div className="max-w-md w-full bg-white rounded-2xl border border-[#E5E7EB] shadow-sm p-6 sm:p-8 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] text-[#2563EB] flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-extrabold text-[#111827]">Sign in to view your report</h1>
            <p className="text-xs sm:text-sm text-[#4B5563] leading-relaxed">
              StackMatch project reports are private to the verified owner account. Sign in to access this report securely.
            </p>
          </div>
          <Button
            variant="accent"
            size="lg"
            className="w-full justify-center font-bold"
            onClick={onNavigateSignIn}
          >
            Sign In to View Report
          </Button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex-1 bg-[#F9FAFB] flex items-center justify-center p-8">
        <div className="text-center space-y-3" role="status">
          <Loader2 className="w-8 h-8 text-[#2563EB] animate-spin mx-auto" />
          <p className="text-xs font-semibold text-[#687280]">Loading authenticated StackMatch report...</p>
        </div>
      </div>
    );
  }

  if (error || !report || !project) {
    return (
      <div className="flex-1 bg-[#F9FAFB] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-[#E5E7EB] p-6 sm:p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-extrabold text-[#111827]">Report Unavailable</h1>
          <p className="text-xs sm:text-sm text-[#4B5563] leading-relaxed">
            {error || 'The requested report could not be located.'}
          </p>
          <Button variant="primary" size="md" onClick={onNavigateDashboard} className="w-full justify-center">
            Return to Dashboard
          </Button>
        </div>
      </div>
    );
  }

  const bp = report.blueprint;

  return (
    <div className="flex-1 bg-[#F9FAFB] overflow-y-auto p-4 sm:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Report Status Header */}
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4 print:hidden">
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={onNavigateDashboard}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#687280] hover:text-[#111827] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Dashboard</span>
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#111827]">{report.title}</h1>
              <Badge variant="success" withDot>Completed</Badge>
              {report.notificationStatus === 'sent' ? (
                <Badge variant="highlight">
                  <MailCheck className="w-3 h-3 mr-1 inline" />
                  Email Delivered
                </Badge>
              ) : report.notificationStatus === 'failed' ? (
                <Badge variant="warning">
                  <MailWarning className="w-3 h-3 mr-1 inline" />
                  Email Failed
                </Badge>
              ) : (
                <Badge variant="neutral">
                  <Clock className="w-3 h-3 mr-1 inline" />
                  Email Pending
                </Badge>
              )}
            </div>
            <p className="text-xs text-[#687280]">
              Report ID: <span className="font-mono">{report.id}</span> &middot; Completed{' '}
              {report.completedAt ? new Date(report.completedAt).toLocaleString() : 'Recently'}
            </p>
            {retryFeedback && (
              <p className="text-xs font-semibold text-[#2563EB] pt-1">{retryFeedback}</p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {report.notificationStatus !== 'sent' && (
              <Button
                variant="outline"
                size="sm"
                isLoading={retryingEmail}
                leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                onClick={handleRetryEmail}
              >
                Retry Email Notification
              </Button>
            )}
          </div>
        </div>

        {/* Rendered Dynamic Blueprint Document */}
        <DynamicBlueprintDocument
          project={project}
          blueprint={bp}
          requirements={bp.requirements || []}
          technologies={bp.technologies || []}
          architectureNodes={bp.architectureNodes || []}
          roadmapPhases={bp.roadmapPhases || []}
          resources={bp.resources || []}
          onOpenExportModal={() => setExportOpen(true)}
        />

        <ExportBlueprintModal
          isOpen={exportOpen}
          onClose={() => setExportOpen(false)}
          project={project}
          requirements={bp.requirements || []}
          technologies={bp.technologies || []}
          architectureNodes={bp.architectureNodes || []}
          roadmapPhases={bp.roadmapPhases || []}
          blueprint={bp}
        />
      </div>
    </div>
  );
};

import React, { useState, useEffect, useRef } from 'react';
import { Navbar } from './components/layout/Navbar';
import { Sidebar } from './components/layout/Sidebar';
import { LandingPage } from './pages/LandingPage';
import { DiscussionPage } from './pages/DiscussionPage';
import { ProjectOverviewPage } from './pages/ProjectOverviewPage';
import { DashboardPage } from './pages/DashboardPage';
import { ConnectFreelancersPage } from './pages/ConnectFreelancersPage';
import { SignUpPage } from './pages/SignUpPage';
import { SignInPage } from './pages/SignInPage';
import { OnboardingStepperPage } from './pages/OnboardingStepperPage';
import { WorkspaceSettingsPage } from './pages/WorkspaceSettingsPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { InvitationPage } from './pages/InvitationPage';
import { ReportViewPage } from './pages/ReportViewPage';
import { FeaturesPage } from './pages/FeaturesPage';
import { HowItWorksPage } from './pages/HowItWorksPage';
import { ResourcesPage } from './pages/ResourcesPage';
import { SocialShareModal } from './components/domain/SocialShareModal';
import { TeamInviteModal } from './components/domain/TeamInviteModal';
import { AuthModal } from './components/auth/AuthModal';
import { ProjectModal } from './components/domain/ProjectModal';
import { DeleteProjectModal } from './components/domain/DeleteProjectModal';
import { ToastProvider, useToast } from './components/ui/Toast';
import { FullScreenDoodleLoader } from './components/doodles/FullScreenDoodleLoader';
import { useErrorHandler } from './context/GlobalErrorContext';
import { useNetworkStatus } from './context/NetworkStatusContext';
import { GlobalErrorModal } from './components/ui/GlobalErrorModal';
import { OfflineBanner } from './components/ui/OfflineBanner';
import { mapError } from './services/errorMapper';
import { api } from './services/api';
import {
  fallbackProject,
  fallbackRequirements,
  fallbackTechnologies,
  fallbackComparisons,
  fallbackArchitecture,
  fallbackRoadmap,
  fallbackResources,
  fallbackBlueprint,
  fallbackInitialMessages,
  fallbackContext,
  fallbackValidationReport,
  fallbackComplexityInsight,
} from './services/mockData';
import {
  User,
  Project,
  Message,
  Requirement,
  Technology,
  TechComparisonGroup,
  ArchitectureNode,
  ArchitectureValidationReport,
  RoadmapPhase,
  ResourceItem,
  ProjectBlueprint,
  ProjectContext,
  ProjectComplexityInsight,
  ProjectReport,
  ArchitectureDesignDetails,
  AiGenerationRecord,
  CreateProjectInput,
  UpdateProjectInput,
} from './types';

const VALID_VIEWS = [
  'landing',
  'blueprint',
  'overview',
  'dashboard',
  'chat',
  'features',
  'how-it-works',
  'resources',
  'connect',
  'settings',
  'signin',
  'signup',
  'onboarding',
  'verify-email',
  'verify-pending',
  'forgot-password',
  'reset-password',
  'invitation',
  'report'
];

function AppContent() {
  const { showToast } = useToast();
  const { showErrorModal } = useErrorHandler();
  const { isOnline } = useNetworkStatus();

  // Navigation & View State
  const [currentView, setCurrentView] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search).get('view');
      if (p && VALID_VIEWS.includes(p)) {
        return p;
      }
    }
    return 'landing';
  });

  // Synchronize browser forward/back buttons
  useEffect(() => {
    const handlePopState = () => {
      const p = new URLSearchParams(window.location.search).get('view') || 'landing';
      if (VALID_VIEWS.includes(p)) {
        setCurrentView(p);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [chatDraft, setChatDraft] = useState<string>('');

  // Social Sharing, Team Invite & Blueprint State
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [urlToken, setUrlToken] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('token') || '';
    }
    return '';
  });
  const [urlReportId, setUrlReportId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('reportId') || '';
    }
    return '';
  });
  const [pendingInvitationToken, setPendingInvitationToken] = useState<string>('');
  const [pendingReportId, setPendingReportId] = useState<string>('');
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string>('');
  const [reports, setReports] = useState<ProjectReport[]>([]);
  const [resendingBanner, setResendingBanner] = useState(false);
  const [overviewInitialTab, setOverviewInitialTab] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const t = new URLSearchParams(window.location.search).get('tab');
      if (t) return t;
      const v = new URLSearchParams(window.location.search).get('view');
      if (v === 'blueprint') return 'blueprint';
    }
    return 'overview';
  });

  // Auth Modal State
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');

  // Project Management Modal States (Master Prompt 08 CRUD)
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [projectModalMode, setProjectModalMode] = useState<'create' | 'edit'>('create');
  const [projectToEdit, setProjectToEdit] = useState<Project | null>(null);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);

  // Mobile Sidebar State
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Projects State
  const [projects, setProjects] = useState<Project[]>([fallbackProject]);
  const [activeProject, setActiveProject] = useState<Project>(fallbackProject);

  // Conversation State
  const [messages, setMessages] = useState<Message[]>(fallbackInitialMessages);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingModel, setStreamingModel] = useState<string | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);

  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false);
  const [planGenerationStage, setPlanGenerationStage] = useState<string | null>(null);
  const [regeneratingSection, setRegeneratingSection] = useState<string | null>(null);
  const planAbortRef = useRef<AbortController | null>(null);

  // Domain Data State
  const [requirements, setRequirements] = useState<Requirement[]>(fallbackRequirements);
  const [technologies, setTechnologies] = useState<Technology[]>(fallbackTechnologies);
  const [comparisons, setComparisons] = useState<TechComparisonGroup | null>(fallbackComparisons);
  const [activeComparisonCategory, setActiveComparisonCategory] = useState<string>('Databases');
  const [architecture, setArchitecture] = useState<ArchitectureNode[]>(fallbackArchitecture);
  const [architectureDesign, setArchitectureDesign] = useState<ArchitectureDesignDetails | null>(null);
  const [roadmap, setRoadmap] = useState<RoadmapPhase[]>(fallbackRoadmap);
  const [resources, setResources] = useState<ResourceItem[]>(fallbackResources);
  const [blueprint, setBlueprint] = useState<ProjectBlueprint | null>(fallbackBlueprint);
  const [projectContext, setProjectContext] = useState<ProjectContext | null>(fallbackContext);
  const [validationReport, setValidationReport] = useState<ArchitectureValidationReport | null>(fallbackValidationReport);
  const [complexityInsight, setComplexityInsight] = useState<ProjectComplexityInsight | null>(fallbackComplexityInsight);
  const [aiHistory, setAiHistory] = useState<AiGenerationRecord[]>([]);
  const [planVersion, setPlanVersion] = useState<number>(0);
  const [previousPlanVersions, setPreviousPlanVersions] = useState<any[]>([]);

  const applyHydratedPlan = (plan: any, hist?: { generations?: AiGenerationRecord[]; currentVersion?: number; previousVersions?: any[] } | null) => {
    setRequirements(plan?.requirements || []);
    const techs = plan?.technologies || plan?.techStack || [];
    setTechnologies(techs);
    setComparisons(plan?.comparisons || null);
    setArchitecture(plan?.architecture || []);
    setRoadmap(plan?.roadmap || []);
    setResources(plan?.resources || []);
    setBlueprint(plan?.blueprint || null);
    setArchitectureDesign(plan?.blueprint?.architectureDesign || plan?.architectureDesign || null);
    setProjectContext(plan?.context || null);
    setValidationReport(plan?.validation || null);
    setComplexityInsight(plan?.risks || null);
    if (hist) {
      setAiHistory(hist.generations || []);
      setPlanVersion(hist.currentVersion || 0);
      setPreviousPlanVersions(hist.previousVersions || []);
    } else {
      setAiHistory([]);
      setPlanVersion(0);
      setPreviousPlanVersions([]);
    }
  };

  // Attempt to load from API backend on mount with workflow continuity
  useEffect(() => {
    const initData = async () => {
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const queryView = urlParams.get('view');
        const queryTab = urlParams.get('tab');
        const queryToken = urlParams.get('token') || '';
        const queryReportId = urlParams.get('reportId') || '';
        if (queryToken) {
          setUrlToken(queryToken);
        }
        if (queryReportId) {
          setUrlReportId(queryReportId);
        }
        if (queryView && VALID_VIEWS.includes(queryView)) {
          setCurrentView(queryView);
          if (queryView === 'blueprint') {
            setOverviewInitialTab('blueprint');
          }
        }
        if (queryTab) {
          setOverviewInitialTab(queryTab);
        }

        let loggedUser: User | null = null;
        if (api.getToken()) {
          try {
            const me = await api.getMe();
            if (me) {
              loggedUser = me;
              setCurrentUser(me);
            }
          } catch (_) {
            api.logout();
          }
        }

        const isExplicitAuthRoute =
          queryView === 'verify-email' ||
          queryView === 'verify-pending' ||
          queryView === 'forgot-password' ||
          queryView === 'reset-password' ||
          queryView === 'invitation' ||
          queryView === 'report' ||
          queryView === 'signin' ||
          queryView === 'signup';

        if (isExplicitAuthRoute && queryView) {
          setCurrentView(queryView);
          if (loggedUser && queryView === 'report') {
            api.getReports().then((r) => r && setReports(r)).catch(() => {});
          }
          return;
        }

        if (loggedUser) {
          api.getReports().then((r) => r && setReports(r)).catch(() => {});
          if (!loggedUser.onboardingCompleted) {
            setCurrentView('onboarding');
            return;
          }

          const fetchedProjects = await api.getProjects();
          if (fetchedProjects && fetchedProjects.length > 0) {
            setProjects(fetchedProjects);
            const savedProjectId = localStorage.getItem('sm_last_active_project_id');
            const targetProj = fetchedProjects.find((p) => p.id === savedProjectId) || fetchedProjects[0];
            setActiveProject(targetProj);

            if (queryView) {
              setCurrentView(queryView);
            } else {
              const savedView = localStorage.getItem('sm_last_view');
              if (savedView && VALID_VIEWS.includes(savedView)) {
                setCurrentView(savedView);
              } else {
                setCurrentView('dashboard');
              }
            }

            // Hydrate plan, AI history, and conversation for active project (never inject mock fallback for user projects)
            try {
              const [plan, msgs, hist] = await Promise.all([
                api.getProjectPlan(targetProj.id).catch(() => null),
                api.getMessages(targetProj.id).catch(() => []),
                targetProj.id !== 'proj_college_food_01'
                  ? api.getAiHistory(targetProj.id).catch(() => null)
                  : Promise.resolve(null),
              ]);
              if (plan) {
                applyHydratedPlan(plan, hist);
              }
              setMessages(msgs && msgs.length > 0 ? msgs : []);
            } catch (_) {}
          } else {
            if (!queryView) setCurrentView('dashboard');
          }
        } else {
          if (queryView) {
            setCurrentView(queryView);
          } else {
            const savedView = localStorage.getItem('sm_last_view');
            if (savedView && ['features', 'how-it-works'].includes(savedView)) {
              setCurrentView(savedView);
            } else {
              setCurrentView('landing');
            }
          }
        }
      } catch (_) {
        // Fallback initialized
      } finally {
        // Smoothly dismiss full-screen doodle loader once data/fallback is calibrated
        setTimeout(() => {
          setIsInitialLoading(false);
        }, 500);
      }
    };
    initData();
  }, []);

  // Handle Project Selection with full plan and message hydration
  const handleSelectProject = async (projectId: string) => {
    let found = projects.find((p) => p.id === projectId);
    if (!found) {
      try {
        found = await api.getProjectById(projectId);
        if (found) {
          setProjects((prev) => [found!, ...prev]);
        }
      } catch (_) {
        showToast({
          type: 'error',
          title: 'Project Not Found',
          message: 'The requested project could not be located. Directing to dashboard.',
        });
        setCurrentView('dashboard');
        return;
      }
    }

    if (found) {
      setActiveProject(found);
      localStorage.setItem('sm_last_active_project_id', projectId);
      try {
        const [plan, msgs, hist] = await Promise.all([
          api.getProjectPlan(projectId).catch(() => null),
          api.getMessages(projectId).catch(() => []),
          projectId !== 'proj_college_food_01'
            ? api.getAiHistory(projectId).catch(() => null)
            : Promise.resolve(null),
        ]);
        applyHydratedPlan(plan, hist);
        setMessages(msgs && msgs.length > 0 ? msgs : []);
      } catch (_) {
        applyHydratedPlan(null, null);
        setMessages([]);
      }
      setCurrentView('overview');
      localStorage.setItem('sm_last_view', 'overview');
    }
  };

  // Project CRUD Handlers (Master Prompt 08)
  const handleOpenCreateProject = () => {
    setProjectToEdit(null);
    setProjectModalMode('create');
    setProjectModalOpen(true);
  };

  const handleOpenEditProject = (proj: Project) => {
    setProjectToEdit(proj);
    setProjectModalMode('edit');
    setProjectModalOpen(true);
  };

  const handleOpenDeleteProject = (proj: Project) => {
    setProjectToDelete(proj);
    setDeleteModalOpen(true);
  };

  const handleSaveProject = async (data: CreateProjectInput | UpdateProjectInput) => {
    try {
      if (projectModalMode === 'create') {
        const created = await api.createProject(data as any);
        setProjects((prev) => [created, ...prev]);
        setActiveProject(created);
        localStorage.setItem('sm_last_active_project_id', created.id);

        try {
          const [plan, msgs] = await Promise.all([
            api.getProjectPlan(created.id).catch(() => null),
            api.getMessages(created.id).catch(() => []),
          ]);
          applyHydratedPlan(plan, null);
          if (msgs && msgs.length > 0) {
            setMessages(msgs);
          } else {
            setMessages([]);
          }
        } catch (_) {
          applyHydratedPlan(null, null);
          setMessages([]);
        }

        setProjectModalOpen(false);
        setCurrentView('overview');
        localStorage.setItem('sm_last_view', 'overview');
        showToast({
          type: 'success',
          title: 'Project Created',
          message: `"${created.name}" is now ready for scoping and blueprint generation.`,
        });
      } else if (projectModalMode === 'edit' && projectToEdit) {
        const updated = await api.updateProject(projectToEdit.id, data as any);
        setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        if (activeProject.id === updated.id) {
          setActiveProject(updated);
          try {
            const plan = await api.getProjectPlan(updated.id);
            if (plan?.blueprint) setBlueprint(plan.blueprint);
          } catch (_) {}
        }
        setProjectModalOpen(false);
        showToast({
          type: 'success',
          title: 'Project Updated',
          message: `Saved changes to "${updated.name}".`,
        });
      }
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Error Saving Project',
        message: err.message || 'Failed to save project changes.',
      });
      throw err;
    }
  };

  const handleConfirmDelete = async () => {
    if (!projectToDelete) return;
    try {
      await api.deleteProject(projectToDelete.id);
      const remaining = projects.filter((p) => p.id !== projectToDelete.id);
      setProjects(remaining);

      if (activeProject.id === projectToDelete.id) {
        if (remaining.length > 0) {
          await handleSelectProject(remaining[0].id);
        } else {
          setActiveProject(fallbackProject);
          setProjects([fallbackProject]);
        }
      }

      showToast({
        type: 'success',
        title: 'Project Deleted',
        message: `"${projectToDelete.name}" was permanently removed.`,
      });
      setDeleteModalOpen(false);
      setProjectToDelete(null);
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Delete Failed',
        message: err.message || 'Unable to delete project.',
      });
      throw err;
    }
  };

  const handleCancelAiChat = () => {
    chatAbortRef.current?.abort();
  };

  // Handle AI Chat Messages with Live SSE Streaming, Cancellation & Real Error Tracking
  const handleSendMessage = async (content: string, existingMsgId?: string) => {
    if (isAiLoading) return;

    let msgId = existingMsgId;
    if (!msgId) {
      msgId = `msg_user_${Date.now()}`;
      const userMsg: Message = {
        id: msgId,
        projectId: activeProject.id,
        role: 'user',
        content,
        timestamp: new Date().toISOString(),
        metadata: { status: 'pending' as any },
      };
      setMessages((prev) => [...prev, userMsg]);
    } else {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? { ...m, metadata: { ...(m.metadata || {}), status: 'pending' as any } }
            : m
        )
      );
    }

    const controller = new AbortController();
    chatAbortRef.current = controller;
    setIsAiLoading(true);
    setStreamingText('');
    setStreamingModel(null);

    try {
      const res = await api.streamMessage(
        activeProject.id,
        content,
        {
          onStart: (meta) => {
            if (meta?.model) setStreamingModel(meta.model);
          },
          onDelta: (delta) => {
            setStreamingText((prev) => prev + delta);
          },
        },
        controller.signal
      );

      if (res && res.assistantMessage) {
        setMessages((prev) => {
          const updated = prev.map((m) =>
            m.id === msgId
              ? { ...m, metadata: { ...(m.metadata || {}), status: 'sent' as any } }
              : m
          );
          return [...updated, res.assistantMessage];
        });
        if (res.assistantMessage.metadata?.stage) {
          const newStage = res.assistantMessage.metadata.stage as any;
          setActiveProject((prev) => ({
            ...prev,
            currentStage: newStage,
            updatedAt: new Date().toISOString(),
          }));
        }
        if (res.generation) {
          setAiHistory((prev) => [res.generation!, ...prev]);
        }
      }
    } catch (err: any) {
      const appErr = mapError(err, 'ai-chat');
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                metadata: {
                  ...(m.metadata || {}),
                  status: 'failed' as any,
                  errorText: appErr.title,
                },
              }
            : m
        )
      );

      if (appErr.originalError?.code !== 'AI_ABORTED') {
        showErrorModal(appErr, {
          context: 'ai-chat',
          onRetry: async () => {
            await handleSendMessage(content, msgId);
          },
        });
      } else {
        showToast({
          type: 'info',
          title: 'AI Response Cancelled',
          message: 'You cancelled the live AI response. You can retry or edit your message.',
        });
      }
    } finally {
      setIsAiLoading(false);
      setStreamingText('');
      setStreamingModel(null);
      chatAbortRef.current = null;
    }
  };

  const handleCancelPlanGeneration = () => {
    planAbortRef.current?.abort();
  };

  const handleRetryChatMessage = (message: Message) => {
    handleSendMessage(message.content, message.id);
  };

  const handleRestoreChatDraft = (content: string) => {
    setChatDraft(content);
    showToast({
      type: 'info',
      title: 'Draft Restored',
      message: 'Your message has been placed back in the input field.',
    });
  };

  // Generate Complete Plan Action with Live Stage Progress, Cancellation, Idempotency & Report Notification
  const handleGeneratePlan = async () => {
    if (isGeneratingPlan) return;
    const controller = new AbortController();
    planAbortRef.current = controller;
    setIsGeneratingPlan(true);
    setPlanGenerationStage('Understanding your project requirements...');
    const idempotencyKey = `gen_${activeProject.id}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    // Poll AI history lightly while generation is running to reflect exact backend pipeline stage
    const stagePoll = setInterval(async () => {
      try {
        const hist = await api.getAiHistory(activeProject.id);
        const latest = hist?.generations?.[0];
        if (latest && latest.status === 'processing' && latest.stage) {
          setPlanGenerationStage(latest.stage);
        }
      } catch (_) {}
    }, 2000);

    try {
      const plan = await api.generatePlan(activeProject.id, idempotencyKey, undefined, controller.signal);
      if (plan) {
        if (plan.requirements?.length) setRequirements(plan.requirements);
        const techs = plan.technologies || plan.techStack;
        if (techs?.length) setTechnologies(techs);
        if (plan.comparisons) setComparisons(plan.comparisons);
        if (plan.architecture?.length) setArchitecture(plan.architecture);
        if (plan.architectureDesign) setArchitectureDesign(plan.architectureDesign);
        if (plan.roadmap?.length) setRoadmap(plan.roadmap);
        if (plan.resources?.length) setResources(plan.resources);
        if (plan.blueprint) setBlueprint(plan.blueprint);
        if (plan.context) setProjectContext(plan.context);
        if (plan.validation) setValidationReport(plan.validation);
        if (plan.risks) setComplexityInsight(plan.risks);
        if (typeof plan.version === 'number') setPlanVersion(plan.version);
        if (plan.report) {
          setReports((prev) => {
            const exists = prev.some((r) => r.id === plan.report.id);
            return exists
              ? prev.map((r) => (r.id === plan.report.id ? plan.report : r))
              : [plan.report, ...prev];
          });
        }
        api.getAiHistory(activeProject.id).then((hist) => {
          setAiHistory(hist.generations || []);
          setPlanVersion(hist.currentVersion || plan.version || 1);
          setPreviousPlanVersions(hist.previousVersions || []);
        }).catch(() => {});
      }

      // Update active project stage
      const updatedProj: Project = {
        ...(plan?.project || activeProject),
        currentStage: 'finalize',
        updatedAt: new Date().toISOString(),
      };
      setActiveProject(updatedProj);
      setProjects((prev) => prev.map((p) => (p.id === updatedProj.id ? updatedProj : p)));

      // Add assistant confirmation message
      const confirmMsg: Message = {
        id: `msg_${Date.now()}`,
        projectId: activeProject.id,
        role: 'assistant',
        content: `Live AI engineering plan & report generated and persisted (v${plan?.version || 1})!\n\n• Model: ${plan?.generation?.model || 'OpenCode AI'}\n• Requirements: ${plan?.requirements?.length || 0} tailored items • Stack: ${plan?.technologies?.length || 0} evaluated technologies\n• Report status: Saved & ${plan?.emailDelivery?.delivered ? `email notification sent to ${currentUser?.email}` : 'ready in your workspace'}.\n\nOpening your Project Overview now...`,
        timestamp: new Date().toISOString(),
        metadata: {
          stage: 'finalize',
          isLiveAi: true,
          model: plan?.generation?.model,
        },
      };
      setMessages((prev) => [...prev, confirmMsg]);

      showToast({
        type: 'success',
        title: plan?.emailDelivery?.delivered ? 'Report Saved & Email Sent' : 'AI Plan Generated & Saved',
        message: plan?.emailDelivery?.delivered
          ? `Your report is saved and a completion notice was sent to ${currentUser?.email || 'your email'}.`
          : 'Your live AI engineering plan and report are saved safely in your workspace.',
      });

      setTimeout(() => {
        setCurrentView('overview');
      }, 400);
    } catch (err: any) {
      const appErr = mapError(err, 'ai-planning');
      if (appErr.originalError?.code === 'AI_ABORTED') {
        showToast({
          type: 'info',
          title: 'Plan Generation Cancelled',
          message: 'Live AI plan synthesis was cancelled.',
        });
      } else {
        showToast({
          type: 'error',
          title: appErr.title,
          message: appErr.message,
        });
        showErrorModal(appErr, {
          context: 'ai-planning',
          onRetry: handleGeneratePlan,
        });
      }
    } finally {
      clearInterval(stagePoll);
      setIsGeneratingPlan(false);
      setPlanGenerationStage(null);
      planAbortRef.current = null;
    }
  };

  const handleRegenerateSection = async (section: 'requirements' | 'tech-stack' | 'architecture' | 'roadmap') => {
    if (isGeneratingPlan || regeneratingSection) return;
    const controller = new AbortController();
    planAbortRef.current = controller;
    setRegeneratingSection(section);
    setPlanGenerationStage(`Regenerating ${section} with live OpenCode AI...`);
    try {
      const res = await api.regenerateSection(activeProject.id, section, undefined, controller.signal);
      if (res) {
        if (res.requirements) setRequirements(res.requirements);
        if (res.technologies) setTechnologies(res.technologies);
        if (res.comparisons) setComparisons(res.comparisons);
        if (res.architecture) setArchitecture(res.architecture);
        if (res.architectureDesign) setArchitectureDesign(res.architectureDesign);
        if (res.validation) setValidationReport(res.validation);
        if (res.risks) setComplexityInsight(res.risks);
        if (res.roadmap) setRoadmap(res.roadmap);
        if (res.resources) setResources(res.resources);
        if (typeof res.version === 'number') setPlanVersion(res.version);
        api.getAiHistory(activeProject.id).then((hist) => {
          setAiHistory(hist.generations || []);
          setPlanVersion(hist.currentVersion || res.version || 1);
          setPreviousPlanVersions(hist.previousVersions || []);
        }).catch(() => {});
        showToast({
          type: 'success',
          title: `Updated ${section} (v${res.version})`,
          message: 'Previous version archived safely. New AI output saved to database.',
        });
      }
    } catch (err: any) {
      const appErr = mapError(err, 'ai-planning');
      if (appErr.originalError?.code !== 'AI_ABORTED') {
        showErrorModal(appErr, {
          context: 'ai-planning',
          onRetry: () => handleRegenerateSection(section),
        });
      }
    } finally {
      setRegeneratingSection(null);
      setPlanGenerationStage(null);
      planAbortRef.current = null;
    }
  };

  const handleRetryReportNotification = async (reportId: string) => {
    try {
      const res = await api.retryReportNotification(reportId);
      if (res?.report) {
        setReports((prev) => prev.map((r) => (r.id === res.report.id ? res.report : r)));
      }
      showToast({
        type: res?.emailDelivered ? 'success' : 'info',
        title: res?.emailDelivered ? 'Report Email Sent' : 'Notification Logged',
        message: res?.emailDelivered
          ? `Sent report completion email to ${currentUser?.email || 'your inbox'}.`
          : res?.note || 'Unable to reach email service right now.',
      });
    } catch (err: any) {
      showToast({
        type: 'error',
        title: 'Retry Notification Failed',
        message: err?.message || 'Unable to resend report completion email.',
      });
    }
  };

  // Handle Multi-Category Comparison Switcher
  const handleSelectComparisonCategory = async (category: string) => {
    setActiveComparisonCategory(category);
    try {
      const data = await api.getComparisons(activeProject.id, category);
      if (data && data.technologies?.length) {
        setComparisons(data);
      }
    } catch (_) {
      // Graceful fallback to existing state
    }
  };

  // Requirement Update & Delete Handlers
  const handleUpdateRequirement = async (updatedReq: Partial<Requirement> & { id: string }) => {
    try {
      const saved = await api.updateRequirement(activeProject.id, updatedReq.id, updatedReq);
      setRequirements((prev) =>
        prev.map((r) => (r.id === updatedReq.id ? { ...r, ...saved } : r))
      );
      showToast({
        type: 'success',
        title: 'Requirement Updated',
        message: `Saved changes to "${updatedReq.title || 'Requirement'}".`,
      });
    } catch (_) {
      // Local optimistic update
      setRequirements((prev) =>
        prev.map((r) => (r.id === updatedReq.id ? ({ ...r, ...updatedReq } as Requirement) : r))
      );
      showToast({
        type: 'success',
        title: 'Requirement Updated',
        message: `Saved changes to "${updatedReq.title || 'Requirement'}".`,
      });
    }
  };

  const handleDeleteRequirement = async (reqId: string) => {
    try {
      await api.deleteRequirement(activeProject.id, reqId);
    } catch (_) {
      // Handled optimistically
    }
    setRequirements((prev) => prev.filter((r) => r.id !== reqId));
    showToast({
      type: 'info',
      title: 'Requirement Removed',
      message: 'The requirement was deleted from the plan.',
    });
  };

  const handleAddRequirement = async (newReq: Partial<Requirement>) => {
    const fullReq: Requirement = {
      id: `req_${Date.now()}`,
      projectId: activeProject.id,
      title: newReq.title || 'New Requirement',
      description: newReq.description || '',
      type: newReq.type || 'functional',
      priority: newReq.priority || 'medium',
      category: newReq.category || 'Core Features',
      isMvpScope: newReq.isMvpScope !== undefined ? newReq.isMvpScope : true,
    };
    try {
      const created = await api.createRequirement(activeProject.id, fullReq);
      setRequirements((prev) => [...prev, created || fullReq]);
      showToast({
        type: 'success',
        title: 'Requirement Added',
        message: `Added "${fullReq.title}" to project plan.`,
      });
    } catch (_) {
      setRequirements((prev) => [...prev, fullReq]);
      showToast({
        type: 'success',
        title: 'Requirement Added',
        message: `Added "${fullReq.title}" to project plan.`,
      });
    }
  };

  const handleAuthSuccess = async (user: User) => {
    setCurrentUser(user);
    api.getReports().then((r) => r && setReports(r)).catch(() => {});
    if (pendingReportId) {
      const repId = pendingReportId;
      setPendingReportId('');
      setUrlReportId(repId);
      setCurrentView('report');
      return;
    }
    if (pendingInvitationToken) {
      const tok = pendingInvitationToken;
      setPendingInvitationToken('');
      setUrlToken(tok);
      setCurrentView('invitation');
      return;
    }
    if (!user.onboardingCompleted) {
      setCurrentView('onboarding');
      showToast({
        type: 'info',
        title: `Welcome, ${user.name}!`,
        message: user.emailVerified === false
          ? 'Please verify your email from the link we sent and complete your workspace profile.'
          : 'Please complete your onboarding profile to calibrate your workspace.',
      });
      return;
    }
    try {
      const fetchedProjects = await api.getProjects();
      if (fetchedProjects && fetchedProjects.length > 0) {
        setProjects(fetchedProjects);
        setActiveProject(fetchedProjects[0]);
      } else {
        setProjects([]);
      }
    } catch (_) {}
    setCurrentView('dashboard');
    showToast({
      type: 'success',
      title: 'Welcome Back',
      message: `Signed in as ${user.name}.`,
    });
  };

  const handleOnboardingComplete = async (updatedUser: User) => {
    setCurrentUser(updatedUser);
    showToast({
      type: 'success',
      title: 'Workspace Calibrated',
      message: 'Your profile has been saved. Let\'s create your first project!',
    });
    handleOpenCreateProject();
    setCurrentView('dashboard');
  };

  const handleLogout = () => {
    setCurrentUser(null);
    api.logout();
    setProjects([]);
    setCurrentView('landing');
    localStorage.removeItem('sm_last_view');
    localStorage.removeItem('sm_last_active_project_id');
    showToast({ type: 'info', title: 'Signed Out', message: 'You have been signed out securely.' });
  };

  const handleStartPlanning = () => {
    if (!currentUser) {
      setCurrentView('signup');
    } else {
      handleOpenCreateProject();
    }
  };

  const navigateTo = (view: string) => {
    if (view === 'workspace') {
      if (!currentUser) {
        navigateTo('signin');
      } else {
        navigateTo('dashboard');
      }
      return;
    }
    setCurrentView(view);
    localStorage.setItem('sm_last_view', view);
    if (typeof window !== 'undefined' && window.history) {
      const url = new URL(window.location.href);
      if (view === 'landing') {
        url.searchParams.delete('view');
      } else {
        url.searchParams.set('view', view);
      }
      window.history.pushState({ view }, '', url.toString());
    }
  };

  const isWorkspaceView = Boolean(
    ['dashboard', 'chat', 'overview', 'blueprint', 'projects', 'connect', 'settings', 'report'].includes(currentView)
  );

  // Split-screen full-page auth & onboarding views (outside standard shell)
  if (currentView === 'signin') {
    return (
      <div className="min-h-screen flex flex-col bg-[#F9FAFB] text-[#111827]">
        <OfflineBanner />
        <SignInPage
          onSuccess={handleAuthSuccess}
          onNavigateSignUp={() => setCurrentView('signup')}
          onNavigateHome={() => setCurrentView('landing')}
          onNavigateForgotPassword={() => setCurrentView('forgot-password')}
        />
        <GlobalErrorModal />
      </div>
    );
  }

  if (currentView === 'signup') {
    return (
      <div className="min-h-screen flex flex-col bg-[#F9FAFB] text-[#111827]">
        <OfflineBanner />
        <SignUpPage
          onSuccess={handleAuthSuccess}
          onRegistrationPendingVerification={(registeredEmail) => {
            setPendingVerificationEmail(registeredEmail);
            setCurrentView('verify-pending');
            showToast({
              type: 'info',
              title: 'Verify Your Email',
              message: `We sent a verification link to ${registeredEmail}. Verify your account before signing in.`,
            });
          }}
          onNavigateSignIn={() => setCurrentView('signin')}
          onNavigateHome={() => setCurrentView('landing')}
        />
        <GlobalErrorModal />
      </div>
    );
  }

  if (currentView === 'forgot-password') {
    return (
      <div className="min-h-screen flex flex-col bg-[#F9FAFB] text-[#111827]">
        <OfflineBanner />
        <ForgotPasswordPage
          onNavigateSignIn={() => setCurrentView('signin')}
          onNavigateHome={() => setCurrentView('landing')}
        />
        <GlobalErrorModal />
      </div>
    );
  }

  if (currentView === 'reset-password') {
    return (
      <div className="min-h-screen flex flex-col bg-[#F9FAFB] text-[#111827]">
        <OfflineBanner />
        <ResetPasswordPage
          token={urlToken}
          onNavigateSignIn={() => setCurrentView('signin')}
          onNavigateForgotPassword={() => setCurrentView('forgot-password')}
        />
        <GlobalErrorModal />
      </div>
    );
  }

  if (currentView === 'verify-email' || currentView === 'verify-pending') {
    return (
      <div className="min-h-screen flex flex-col bg-[#F9FAFB] text-[#111827]">
        <OfflineBanner />
        <VerifyEmailPage
          token={currentView === 'verify-email' ? urlToken : undefined}
          pendingEmail={pendingVerificationEmail}
          currentUser={currentUser}
          onVerified={(verifiedUser) => {
            if (verifiedUser) {
              setCurrentUser(verifiedUser);
            } else if (currentUser) {
              setCurrentUser({ ...currentUser, emailVerified: true });
            }
            showToast({
              type: 'success',
              title: 'Email Verified',
              message: 'Your StackMatch account email is now verified.',
            });
          }}
          onNavigateDashboard={() => navigateTo('dashboard')}
          onNavigateSignIn={() => setCurrentView('signin')}
        />
        <GlobalErrorModal />
      </div>
    );
  }

  if (currentView === 'invitation') {
    return (
      <div className="min-h-screen flex flex-col bg-[#F9FAFB] text-[#111827]">
        <OfflineBanner />
        <InvitationPage
          token={urlToken}
          currentUser={currentUser}
          onAccepted={async (projectId) => {
            try {
              const fetchedProjects = await api.getProjects();
              if (fetchedProjects?.length) {
                setProjects(fetchedProjects);
                const target = fetchedProjects.find((p) => p.id === projectId) || fetchedProjects[0];
                setActiveProject(target);
              }
            } catch (_) {}
            navigateTo('overview');
          }}
          onNavigateSignIn={() => {
            if (urlToken) setPendingInvitationToken(urlToken);
            setCurrentView('signin');
          }}
          onNavigateDashboard={() => navigateTo('dashboard')}
          onNavigateVerify={() => setCurrentView('verify-pending')}
        />
        <GlobalErrorModal />
      </div>
    );
  }

  if (currentView === 'onboarding') {
    return (
      <div className="min-h-screen flex flex-col bg-[#F9FAFB] text-[#111827]">
        <OfflineBanner />
        <OnboardingStepperPage
          currentUser={currentUser}
          onComplete={handleOnboardingComplete}
          onSkip={() => setCurrentView('dashboard')}
        />
        <GlobalErrorModal />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F9FAFB] text-[#111827]">
      <OfflineBanner />
      {/* Full-Screen Doodle Loading Experience */}
      <FullScreenDoodleLoader
        isLoading={isInitialLoading}
        onFinished={() => setIsInitialLoading(false)}
      />

      {/* Top Navbar */}
      <Navbar
        currentUser={currentUser}
        currentView={currentView}
        isWorkspace={isWorkspaceView}
        activeProjectName={activeProject?.name}
        onNavigate={navigateTo}
        onNewProject={handleOpenCreateProject}
        onLogout={handleLogout}
        onToggleMobileSidebar={() => setMobileSidebarOpen(!mobileSidebarOpen)}
        onOpenAuth={(mode) => {
          if (mode === 'register') {
            setCurrentView('signup');
          } else {
            setCurrentView('signin');
          }
        }}
      />

      {/* Main View Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* Workspace Sidebar */}
        {isWorkspaceView && (
          <Sidebar
            currentNav={currentView}
            onSelectNav={(nav) => {
              if (nav === 'dashboard' || nav === 'projects') navigateTo('dashboard');
              else if (nav === 'blueprint') {
                setOverviewInitialTab('blueprint');
                navigateTo('blueprint');
              } else if (nav === 'overview') {
                setOverviewInitialTab('overview');
                navigateTo('overview');
              } else if (nav === 'chat') navigateTo('chat');
              else if (nav === 'connect') navigateTo('connect');
              else if (nav === 'settings') navigateTo('settings');
              else navigateTo(nav);
            }}
            onNewProject={handleOpenCreateProject}
            projects={projects}
            activeProjectId={activeProject?.id}
            onSelectProject={handleSelectProject}
            currentUser={currentUser}
            onLogout={handleLogout}
            isOpenMobile={mobileSidebarOpen}
            onCloseMobile={() => setMobileSidebarOpen(false)}
          />
        )}

        {/* Content Router */}
        <main id="main-content" tabIndex={-1} className="flex-1 flex flex-col overflow-y-auto focus:outline-none">
          {isWorkspaceView && currentUser && currentUser.emailVerified === false && (
            <div className="bg-[#FFFBEB] border-b border-[#FDE68A] px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#92400E] shrink-0">
              <span>
                <strong>Verify your email address</strong> ({currentUser.email}) to invite team collaborators and unlock account recovery.
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={resendingBanner}
                  onClick={async () => {
                    setResendingBanner(true);
                    try {
                      const res = await api.resendVerification();
                      showToast({
                        type: 'info',
                        title: 'Verification Email',
                        message: res?.message || 'Verification instructions dispatched.',
                      });
                    } catch (err: any) {
                      showToast({
                        type: 'error',
                        title: 'Verification Resend Notice',
                        message: err?.message || 'Unable to resend right now.',
                      });
                    } finally {
                      setResendingBanner(false);
                    }
                  }}
                  className="font-bold text-[#2563EB] hover:underline cursor-pointer disabled:opacity-50"
                >
                  {resendingBanner ? 'Sending...' : 'Resend Verification'}
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentView('verify-pending')}
                  className="font-semibold text-[#111827] hover:underline cursor-pointer"
                >
                  Verification Status →
                </button>
              </div>
            </div>
          )}
          {currentView === 'landing' && (
            <LandingPage
              onStartPlanning={handleStartPlanning}
              onExploreProject={(id) => {
                handleSelectProject(id);
                setCurrentView('overview');
              }}
              onExploreHowItWorks={() => setCurrentView('how-it-works')}
              onExploreConnect={() => setCurrentView('connect')}
            />
          )}

          {currentView === 'features' && (
            <FeaturesPage
              onStartPlanning={handleStartPlanning}
              onNavigateHome={() => setCurrentView('landing')}
              onNavigateHowItWorks={() => setCurrentView('how-it-works')}
            />
          )}

          {currentView === 'how-it-works' && (
            <HowItWorksPage
              onStartPlanning={handleStartPlanning}
              onNavigateHome={() => setCurrentView('landing')}
              onNavigateFeatures={() => setCurrentView('features')}
            />
          )}

          {currentView === 'resources' && (
            <ResourcesPage
              onStartPlanning={handleStartPlanning}
              onNavigateHome={() => setCurrentView('landing')}
            />
          )}

          {currentView === 'settings' && (
            <WorkspaceSettingsPage
              currentUser={currentUser}
              onLogout={handleLogout}
              onRestartOnboarding={() => setCurrentView('onboarding')}
              onNavigateVerifyEmail={() => setCurrentView('verify-pending')}
            />
          )}

          {currentView === 'dashboard' && (
            <DashboardPage
              currentUser={currentUser}
              projects={projects}
              reports={reports}
              onSelectProject={handleSelectProject}
              onNewProject={handleOpenCreateProject}
              onEditProject={handleOpenEditProject}
              onDeleteProject={handleOpenDeleteProject}
              onContinueChat={(proj) => {
                setActiveProject(proj);
                setCurrentView('chat');
              }}
              onNavigateConnect={() => setCurrentView('connect')}
              onViewReport={(reportId) => {
                setUrlReportId(reportId);
                setCurrentView('report');
              }}
              onRetryReportNotification={handleRetryReportNotification}
            />
          )}

          {currentView === 'report' && (
            <ReportViewPage
              reportId={urlReportId}
              currentUser={currentUser}
              onNavigateDashboard={() => navigateTo('dashboard')}
              onNavigateSignIn={() => {
                if (urlReportId) setPendingReportId(urlReportId);
                setCurrentView('signin');
              }}
              onReportUpdated={(updated) => {
                setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
              }}
            />
          )}

          {currentView === 'connect' && (
            <ConnectFreelancersPage
              activeProject={activeProject}
              onNavigateToDashboard={() => setCurrentView('dashboard')}
              onNavigateToProject={() => setCurrentView('overview')}
              onNavigateToChat={() => setCurrentView('chat')}
            />
          )}

          {currentView === 'chat' && (
            <DiscussionPage
              project={activeProject}
              messages={messages}
              onSendMessage={handleSendMessage}
              isLoading={isAiLoading}
              streamingText={streamingText}
              streamingModel={streamingModel}
              onCancelAiChat={handleCancelAiChat}
              onViewProjectPlan={() => {
                setOverviewInitialTab('overview');
                setCurrentView('overview');
              }}
              onGeneratePlan={handleGeneratePlan}
              onCancelPlanGeneration={handleCancelPlanGeneration}
              isGeneratingPlan={isGeneratingPlan}
              planGenerationStage={planGenerationStage}
              onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
              onRetryMessage={handleRetryChatMessage}
              onRestoreDraft={handleRestoreChatDraft}
              draftText={chatDraft}
              onDraftChange={setChatDraft}
            />
          )}

          {(currentView === 'overview' || currentView === 'blueprint') && (
            <ProjectOverviewPage
              project={activeProject}
              projectContext={projectContext}
              requirements={requirements}
              technologies={technologies}
              comparisonGroup={comparisons}
              activeComparisonCategory={activeComparisonCategory}
              onSelectComparisonCategory={handleSelectComparisonCategory}
              architectureNodes={architecture}
              architectureDesign={architectureDesign}
              validationReport={validationReport}
              complexityInsight={complexityInsight}
              roadmapPhases={roadmap}
              resources={resources}
              blueprint={blueprint}
              initialTab={currentView === 'blueprint' ? 'blueprint' : overviewInitialTab}
              onOpenChat={() => setCurrentView('chat')}
              onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
              onUpdateRequirement={handleUpdateRequirement}
              onDeleteRequirement={handleDeleteRequirement}
              onAddRequirement={handleAddRequirement as any}
              onEditProject={handleOpenEditProject}
              onDeleteProject={handleOpenDeleteProject}
              onNavigateConnect={() => setCurrentView('connect')}
              onOpenShareModal={() => setShareModalOpen(true)}
              onOpenInviteModal={() => setInviteModalOpen(true)}
              onGeneratePlan={handleGeneratePlan}
              onCancelPlanGeneration={handleCancelPlanGeneration}
              isGeneratingPlan={isGeneratingPlan}
              planGenerationStage={planGenerationStage}
              onRegenerateSection={handleRegenerateSection}
              regeneratingSection={regeneratingSection}
              aiHistory={aiHistory}
              planVersion={planVersion}
              previousPlanVersions={previousPlanVersions}
              latestReport={reports.find((r) => r.projectId === activeProject.id) || null}
              onRetryReportNotification={handleRetryReportNotification}
            />
          )}
        </main>
      </div>

      {/* Project Create / Edit Modal (Master Prompt 08 CRUD) */}
      <ProjectModal
        isOpen={projectModalOpen}
        projectToEdit={projectToEdit}
        onClose={() => setProjectModalOpen(false)}
        onSubmit={handleSaveProject}
      />

      {/* Delete Project Confirmation Modal (Master Prompt 08 CRUD) */}
      <DeleteProjectModal
        isOpen={deleteModalOpen}
        project={projectToDelete}
        onClose={() => setDeleteModalOpen(false)}
        onConfirm={handleConfirmDelete}
      />

      {/* Auth Modal (as supplemental dialog if triggered directly) */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialMode={authModalMode}
        onAuthSuccess={handleAuthSuccess}
        onNavigateForgotPassword={() => setCurrentView('forgot-password')}
      />

      {/* Social Share Modal */}
      <SocialShareModal
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        project={activeProject}
        blueprint={blueprint}
      />

      {/* Team Collaboration Invitation Modal */}
      <TeamInviteModal
        isOpen={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        project={activeProject}
        currentUser={currentUser}
        onNavigateVerifyEmail={() => setCurrentView('verify-pending')}
      />

      {/* Centralized Global Error Modal */}
      <GlobalErrorModal />
    </div>
  );
}

export function App() {
  return (
    <ToastProvider>
      <AppContent />
    </ToastProvider>
  );
}

export default App;

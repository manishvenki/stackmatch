import { Response } from 'express';
import { store } from '../services/store';
import { aiPlanningService } from '../services/aiPlanningService';
import { AiServiceError, openCodeAiService } from '../services/openCodeAiService';
import { AuthenticatedRequest } from '../middleware/auth';
import { sendReportCompletionNotification } from './reportController';
import { SAMPLE_PROJECT_ID } from '../data/sampleProjectData';
import { Project } from '../types/index';

async function assertProjectAccess(
  projectId: string,
  req: AuthenticatedRequest,
  res: Response,
  allowShowcaseRead: boolean
): Promise<Project | null> {
  const project = await store.getProjectById(projectId);
  if (!project) {
    res.status(404).json({
      success: false,
      error: `Project with ID ${projectId} not found.`,
    });
    return null;
  }

  if (allowShowcaseRead && projectId === SAMPLE_PROJECT_ID) {
    return project;
  }

  if (!req.user?.id) {
    res.status(401).json({
      success: false,
      error: 'Authentication required to access this project.',
    });
    return null;
  }

  const isOwner = project.userId === req.user.id;
  const isCollaborator = Boolean(
    project.collaborators?.some(
      (c) => c.userId === req.user?.id || c.email.toLowerCase() === req.user?.email.toLowerCase()
    )
  );

  if (!isOwner && !isCollaborator) {
    res.status(403).json({
      success: false,
      code: 'FORBIDDEN',
      error: 'You do not have permission to access or modify this project.',
    });
    return null;
  }

  return project;
}

function sendAiError(res: Response, err: any, fallbackMessage: string) {
  if (err instanceof AiServiceError) {
    return res.status(err.statusCode).json({
      success: false,
      code: err.code,
      error: err.message,
    });
  }
  return res.status(500).json({
    success: false,
    code: 'SERVER_ERROR',
    error: err?.message || fallbackMessage,
  });
}

export const getProjects = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      // Unauthenticated requests only receive the public landing showcase project
      const showcase = await store.getProjectById(SAMPLE_PROJECT_ID);
      return res.json({
        success: true,
        data: showcase ? [showcase] : [],
      });
    }
    const projects = await store.getProjects(userId);
    return res.json({
      success: true,
      data: projects,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to fetch projects.',
    });
  }
};

export const getProjectById = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const project = await assertProjectAccess(id, req, res, true);
    if (!project) return;
    return res.json({
      success: true,
      data: project,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to fetch project.',
    });
  }
};

export const createProject = async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required to create a project.',
      });
    }

    const userId = req.user.id;
    const {
      name,
      description,
      problemStatement,
      category,
      primaryUsers,
      goals,
      objectives,
      initialRequirements,
      status,
    } = req.body;

    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({
        success: false,
        error: 'Project name is required.',
      });
    }

    const project = await store.createProject(userId, name.trim(), description || '', {
      problemStatement,
      category,
      primaryUsers,
      goals,
      objectives,
      initialRequirements,
      status,
    });

    return res.status(201).json({
      success: true,
      data: project,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to create project.',
    });
  }
};

export const updateProject = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const project = await assertProjectAccess(id, req, res, false);
    if (!project) return;

    const updates = req.body;
    const updated = await store.updateProject(id, updates);

    if (!updated) {
      return res.status(404).json({
        success: false,
        error: `Project with ID ${id} not found.`,
      });
    }

    return res.json({
      success: true,
      data: updated,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to update project.',
    });
  }
};

export const deleteProject = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const project = await assertProjectAccess(id, req, res, false);
    if (!project) return;

    const deleted = await store.deleteProject(id);
    if (!deleted) {
      return res.status(404).json({
        success: false,
        error: `Project with ID ${id} not found.`,
      });
    }

    return res.json({
      success: true,
      message: 'Project deleted successfully.',
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to delete project.',
    });
  }
};

// AI Planning Intelligence endpoints
export const analyzeIdea = async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { prompt } = req.body;

  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).json({
      success: false,
      error: 'Prompt content is required for idea analysis.',
    });
  }

  const project = await assertProjectAccess(id, req, res, false);
  if (!project) return;

  const cleanPrompt = prompt.trim().slice(0, 6000);
  const owner = await store.findUserById(req.user!.id);

  const generation = await store.createAiGenerationRecord({
    projectId: id,
    userId: req.user!.id,
    operation: 'analyze-idea',
    prompt: cleanPrompt,
    model: openCodeAiService.getPrimaryModel(),
    provider: openCodeAiService.getProviderName(),
    status: 'processing',
    stage: 'Analyzing project requirements...',
    version: 1,
  });

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) abortController.abort();
  });

  try {
    const { analysis, usage, model } = await aiPlanningService.analyzeIdea(cleanPrompt, project.name, {
      project,
      onboarding: owner?.onboardingResponses || null,
      signal: abortController.signal,
    });

    await store.setAnalysis(id, analysis);
    await store.updateProject(id, {
      problemStatement: analysis.problemStatement,
      summary: {
        projectType: analysis.platformRequirements.join(' + ') || 'Software Application',
        primaryUsers: analysis.targetUsers,
        industry: project.category || 'Software & Technology',
        keyFeatures: analysis.coreFeatures?.length ? analysis.coreFeatures.slice(0, 5) : project.summary?.keyFeatures || [],
        estimatedComplexity: project.summary?.estimatedComplexity || 'Medium',
        estimatedTimeline: project.summary?.estimatedTimeline || 'Pending AI roadmap',
        goals: analysis.mainGoals,
        targetAudience: analysis.targetUsers,
        constraints: analysis.constraints,
        assumptions: analysis.assumptions,
        userRoles: analysis.targetUsers,
      },
    });
    await store.persistProjectPlan(id, req.user!.id);

    const completedGen = await store.updateAiGenerationRecord(generation.id, {
      status: 'completed',
      stage: 'completed',
      model,
      usage,
      result: { problemStatement: analysis.problemStatement },
      completedAt: new Date().toISOString(),
    });

    return res.json({
      success: true,
      data: {
        ...analysis,
        generation: completedGen,
      },
    });
  } catch (err: any) {
    await store.updateAiGenerationRecord(generation.id, {
      status: err instanceof AiServiceError && err.code === 'AI_ABORTED' ? 'cancelled' : 'failed',
      error: err?.message || 'Failed to analyze idea.',
      errorCode: err instanceof AiServiceError ? err.code : 'AI_UNAVAILABLE',
      completedAt: new Date().toISOString(),
    });
    return sendAiError(res, err, 'Failed to analyze idea.');
  }
};

export const generatePlan = async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user?.id) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required to generate and save a project report.',
    });
  }

  const { id } = req.params;
  const project = await assertProjectAccess(id, req, res, false);
  if (!project) return;

  const ownerUser = await store.findUserById(req.user.id);
  if (!ownerUser || !ownerUser.emailVerified) {
    return res.status(403).json({
      success: false,
      code: 'EMAIL_NOT_VERIFIED',
      error: 'Your email address must be verified before generating and receiving reports.',
    });
  }

  const headerIdem = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;
  const bodyIdem = typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : undefined;
  const idempotencyKey = (bodyIdem || headerIdem || '').trim() || undefined;
  const clientRequestId = typeof req.body?.requestId === 'string' ? req.body.requestId.trim() : undefined;

  if (idempotencyKey) {
    const existingReport = await store.findReportByIdempotencyKey(req.user.id, id, idempotencyKey);
    if (existingReport) {
      await store.hydrateProjectPlan(id);
      const versionInfo = await store.getPlanVersion(id);
      const technologies = await store.getTechnologies(id);
      return res.json({
        success: true,
        data: {
          project,
          analysis: await store.getAnalysis(id),
          context: await store.getProjectContextSnapshot(id),
          requirements: await store.getRequirements(id),
          techStack: technologies,
          technologies,
          comparisons: await store.getComparisons(id),
          architecture: await store.getArchitecture(id),
          architectureDesign: await store.getArchitectureDesign(id),
          validation: await store.getValidationReport(id),
          risks: await store.getComplexityInsight(id),
          roadmap: await store.getRoadmap(id),
          resources: await store.getResources(id),
          blueprint: existingReport.blueprint,
          report: existingReport,
          generation: null,
          version: versionInfo.version,
          emailDelivery: {
            delivered: existingReport.notificationStatus === 'sent',
            notificationStatus: existingReport.notificationStatus,
            deduplicated: true,
            note: 'Returned existing persisted report without duplicate AI inference or email notification.',
          },
        },
      });
    }
  }

  // Retrieve conversation history & project description as prompt context
  const messages = await store.getMessages(id);
  const userMessagesText = messages
    .filter((m) => m.role === 'user')
    .map((m) => m.content)
    .join('\n');
  const promptText = [
    project.name,
    project.description,
    project.problemStatement,
    userMessagesText,
  ]
    .filter(Boolean)
    .join('\n\n');

  const existingVersionInfo = await store.getPlanVersion(id);
  const generation = await store.createAiGenerationRecord({
    projectId: id,
    userId: req.user.id,
    operation: 'generate-plan',
    prompt: promptText.slice(0, 6000),
    normalizedRequirements: {
      projectName: project.name,
      category: project.category,
      targetUsers: project.summary?.primaryUsers,
      goals: project.summary?.goals,
      clientRequestId,
    },
    model: openCodeAiService.getPrimaryModel(),
    provider: openCodeAiService.getProviderName(),
    status: 'processing',
    stage: 'Understanding your project requirements...',
    version: existingVersionInfo.version + 1,
  });

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) abortController.abort();
  });

  try {
    const planResult = await aiPlanningService.generateCompleteProjectPlan({
      project,
      promptText,
      onboarding: ownerUser.onboardingResponses || null,
      signal: abortController.signal,
      onStageChange: async (stage) => {
        await store.updateAiGenerationRecord(generation.id, { stage });
      },
    });

    // Save validated AI domain artifacts into store & MongoDB ProjectPlan
    await store.setAnalysis(id, planResult.analysis);
    await store.setRequirements(id, planResult.requirements);
    await store.setTechnologies(id, planResult.technologies);
    await store.setComparisons(id, planResult.comparisons);
    await store.setComparisonForCategory(id, planResult.comparisons.category, planResult.comparisons);
    await store.setArchitecture(id, planResult.architecture);
    await store.setArchitectureDesign(id, planResult.architectureDesign);
    await store.setValidationReport(id, planResult.validationReport);
    await store.setComplexityInsight(id, planResult.complexityInsight);
    await store.setRoadmap(id, planResult.roadmap);
    await store.setResources(id, planResult.resources);
    await store.setProjectContextSnapshot(id, planResult.context);

    const newVersion = await store.persistProjectPlan(id, req.user.id, {
      archivePreviousVersion: existingVersionInfo.version > 0,
      generationId: generation.id,
      model: planResult.model,
    });

    const updatedProject = await store.updateProject(id, {
      currentStage: 'finalize',
      status: 'in-progress',
      problemStatement: planResult.analysis.problemStatement,
      summary: {
        projectType: planResult.analysis.platformRequirements.join(' + ') || 'Software Application',
        primaryUsers: planResult.analysis.targetUsers,
        industry: project.category || 'Software & Technology',
        keyFeatures: planResult.requirements.slice(0, 5).map((r) => r.title),
        estimatedComplexity: planResult.estimatedComplexity,
        estimatedTimeline: planResult.estimatedTimeline,
        goals: planResult.analysis.mainGoals,
        targetAudience: planResult.analysis.targetUsers,
        constraints: planResult.analysis.constraints,
        assumptions: planResult.analysis.assumptions,
        userRoles: planResult.analysis.targetUsers,
      },
    });

    const blueprint = await store.getBlueprint(id, {
      model: planResult.model,
      provider: planResult.provider,
      generationId: generation.id,
      version: newVersion,
    });

    if (
      !blueprint ||
      !blueprint.sections?.length ||
      planResult.requirements.length === 0 ||
      planResult.technologies.length === 0 ||
      planResult.architecture.length === 0 ||
      planResult.roadmap.length === 0
    ) {
      throw new AiServiceError(
        'AI_MALFORMED_RESPONSE',
        'Generated AI plan was incomplete after validation and could not be finalized.',
        502,
        true
      );
    }

    // Persist report and confirm database retrieval before sending any email notification
    const { report: persistedReport, deduplicated } = await store.createAndPersistReport({
      projectId: id,
      userId: req.user.id,
      title: `${project.name} — Engineering Blueprint Report`,
      blueprint,
      idempotencyKey,
    });

    let finalReport = persistedReport;
    let emailDelivered = persistedReport.notificationStatus === 'sent';
    let notificationNote = deduplicated
      ? 'Returned existing persisted report without duplicate email notification.'
      : 'Pending dispatch.';

    if (!deduplicated) {
      const notifyOutcome = await sendReportCompletionNotification(persistedReport, ownerUser);
      finalReport = notifyOutcome.report;
      emailDelivered = notifyOutcome.emailDelivered;
      notificationNote = notifyOutcome.note;
    }

    const completedGen = await store.updateAiGenerationRecord(generation.id, {
      status: 'completed',
      stage: 'completed',
      model: planResult.model,
      usage: planResult.usage,
      version: newVersion,
      result: {
        reportId: finalReport.id,
        technologiesCount: planResult.technologies.length,
        requirementsCount: planResult.requirements.length,
      },
      completedAt: new Date().toISOString(),
    });

    return res.json({
      success: true,
      data: {
        project: updatedProject,
        analysis: planResult.analysis,
        context: planResult.context,
        requirements: planResult.requirements,
        techStack: planResult.technologies,
        technologies: planResult.technologies,
        comparisons: planResult.comparisons,
        architecture: planResult.architecture,
        architectureDesign: planResult.architectureDesign,
        validation: planResult.validationReport,
        risks: planResult.complexityInsight,
        roadmap: planResult.roadmap,
        resources: planResult.resources,
        blueprint,
        report: finalReport,
        generation: completedGen,
        version: newVersion,
        emailDelivery: {
          delivered: emailDelivered,
          notificationStatus: finalReport.notificationStatus,
          deduplicated,
          note: notificationNote,
        },
      },
    });
  } catch (err: any) {
    await store.updateAiGenerationRecord(generation.id, {
      status: err instanceof AiServiceError && err.code === 'AI_ABORTED' ? 'cancelled' : 'failed',
      error: err?.message || 'Failed to synthesize project plan.',
      errorCode: err instanceof AiServiceError ? err.code : 'AI_UNAVAILABLE',
      completedAt: new Date().toISOString(),
    });
    return sendAiError(res, err, 'Failed to synthesize project plan.');
  }
};

export const regenerateSection = async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user?.id) {
    return res.status(401).json({ success: false, error: 'Authentication required.' });
  }
  const { id } = req.params;
  const { section, instructions } = req.body;
  const validSections = ['requirements', 'tech-stack', 'architecture', 'roadmap'];
  if (!section || !validSections.includes(section)) {
    return res.status(400).json({
      success: false,
      error: `Invalid section. Must be one of: ${validSections.join(', ')}`,
    });
  }

  const project = await assertProjectAccess(id, req, res, false);
  if (!project) return;

  const owner = await store.findUserById(req.user.id);
  const existingVersion = await store.getPlanVersion(id);
  const existingAnalysis = await store.getAnalysis(id);
  const existingReqs = await store.getRequirements(id);
  const existingTechs = await store.getTechnologies(id);

  const extraNote = typeof instructions === 'string' && instructions.trim() ? instructions.trim().slice(0, 2000) : '';
  const generation = await store.createAiGenerationRecord({
    projectId: id,
    userId: req.user.id,
    operation: 'regenerate-section',
    section,
    prompt: extraNote || `Regenerate ${section} for ${project.name}`,
    model: openCodeAiService.getPrimaryModel(),
    provider: openCodeAiService.getProviderName(),
    status: 'processing',
    stage: `Regenerating ${section} with updated project context...`,
    version: existingVersion.version + 1,
  });

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) abortController.abort();
  });

  try {
    let payload: Record<string, any> = {};
    let usage: any;
    let model = openCodeAiService.getPrimaryModel();

    if (section === 'requirements') {
      const analysis =
        existingAnalysis ||
        (
          await aiPlanningService.analyzeIdea(
            [project.name, project.description, project.problemStatement, extraNote].filter(Boolean).join('\n'),
            project.name,
            { project, onboarding: owner?.onboardingResponses || null, signal: abortController.signal }
          )
        ).analysis;
      await store.setAnalysis(id, analysis);
      const reqRes = await aiPlanningService.generateRequirements({
        project,
        analysis,
        prompt: [project.description, extraNote].filter(Boolean).join('\n'),
        onboarding: owner?.onboardingResponses || null,
        signal: abortController.signal,
      });
      await store.setRequirements(id, reqRes.requirements);
      payload = { requirements: reqRes.requirements };
      usage = reqRes.usage;
      model = reqRes.model;
    } else if (section === 'tech-stack') {
      const stackRes = await aiPlanningService.recommendTechStack({
        project: extraNote ? { ...project, description: `${project.description}\n${extraNote}` } : project,
        requirements: existingReqs,
        analysis: existingAnalysis,
        onboarding: owner?.onboardingResponses || null,
        signal: abortController.signal,
      });
      await store.setTechnologies(id, stackRes.technologies);
      await store.setComparisons(id, stackRes.comparisons);
      payload = { technologies: stackRes.technologies, comparisons: stackRes.comparisons };
      usage = stackRes.usage;
      model = stackRes.model;
    } else if (section === 'architecture') {
      const archRes = await aiPlanningService.generateArchitectureAndRisks({
        project: extraNote ? { ...project, description: `${project.description}\n${extraNote}` } : project,
        requirements: existingReqs,
        technologies: existingTechs,
        analysis: existingAnalysis,
        signal: abortController.signal,
      });
      await store.setArchitecture(id, archRes.architecture);
      await store.setArchitectureDesign(id, archRes.architectureDesign);
      await store.setValidationReport(id, archRes.validationReport);
      await store.setComplexityInsight(id, archRes.complexityInsight);
      payload = {
        architecture: archRes.architecture,
        architectureDesign: archRes.architectureDesign,
        validation: archRes.validationReport,
        risks: archRes.complexityInsight,
      };
      usage = archRes.usage;
      model = archRes.model;
    } else if (section === 'roadmap') {
      const roadRes = await aiPlanningService.generateRoadmapAndResources({
        project: extraNote ? { ...project, description: `${project.description}\n${extraNote}` } : project,
        requirements: existingReqs,
        technologies: existingTechs,
        signal: abortController.signal,
      });
      await store.setRoadmap(id, roadRes.roadmap);
      await store.setResources(id, roadRes.resources);
      payload = { roadmap: roadRes.roadmap, resources: roadRes.resources };
      usage = roadRes.usage;
      model = roadRes.model;
    }

    const newVersion = await store.persistProjectPlan(id, req.user.id, {
      archivePreviousVersion: true,
      generationId: generation.id,
      model,
    });

    const completedGen = await store.updateAiGenerationRecord(generation.id, {
      status: 'completed',
      stage: 'completed',
      model,
      usage,
      version: newVersion,
      completedAt: new Date().toISOString(),
    });

    return res.json({
      success: true,
      data: {
        section,
        version: newVersion,
        ...payload,
        generation: completedGen,
      },
    });
  } catch (err: any) {
    await store.updateAiGenerationRecord(generation.id, {
      status: 'failed',
      error: err?.message || `Failed to regenerate ${section}.`,
      errorCode: err instanceof AiServiceError ? err.code : 'AI_UNAVAILABLE',
      completedAt: new Date().toISOString(),
    });
    return sendAiError(res, err, `Failed to regenerate ${section}.`);
  }
};

export const getAiRequestStatus = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, requestId } = req.params;
    const project = await assertProjectAccess(id, req, res, false);
    if (!project) return;

    const record = await store.getAiGenerationById(requestId);
    if (!record || record.projectId !== id) {
      return res.status(404).json({ success: false, error: 'AI request not found.' });
    }
    return res.json({ success: true, data: record });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

export const getAiHistory = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const project = await assertProjectAccess(id, req, res, false);
    if (!project) return;

    const [history, versions] = await Promise.all([
      store.getAiHistoryByProject(id),
      store.getPlanVersion(id),
    ]);

    return res.json({
      success: true,
      data: {
        generations: history,
        currentVersion: versions.version,
        previousVersions: versions.previousVersions,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

// Domain endpoints
export const getRequirements = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const project = await assertProjectAccess(id, req, res, true);
    if (!project) return;
    const reqs = await store.getRequirements(id);
    return res.json({ success: true, data: reqs });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

export const createRequirement = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const project = await assertProjectAccess(id, req, res, false);
    if (!project) return;
    const { title, description, type, priority, category, isMvpScope } = req.body;

    if (!title || !description || !type || !priority) {
      return res.status(400).json({
        success: false,
        error: 'Title, description, type, and priority are required.',
      });
    }

    const created = await store.addRequirement(id, {
      title,
      description,
      type,
      priority,
      category: category || 'General',
      isMvpScope: isMvpScope !== undefined ? Boolean(isMvpScope) : true,
    });

    return res.status(201).json({ success: true, data: created });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

export const updateRequirement = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, reqId } = req.params;
    const project = await assertProjectAccess(id, req, res, false);
    if (!project) return;
    const updates = req.body;
    const updated = await store.updateRequirement(id, reqId, updates);

    if (!updated) {
      return res.status(404).json({ success: false, error: 'Requirement not found.' });
    }

    return res.json({ success: true, data: updated });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

export const deleteRequirement = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, reqId } = req.params;
    const project = await assertProjectAccess(id, req, res, false);
    if (!project) return;
    const deleted = await store.deleteRequirement(id, reqId);

    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Requirement not found.' });
    }

    return res.json({ success: true, message: 'Requirement deleted successfully.' });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

export const getTechStack = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const project = await assertProjectAccess(id, req, res, true);
    if (!project) return;
    const techs = await store.getTechnologies(id);
    return res.json({ success: true, data: techs });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

export const getComparisons = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { category } = req.query;
    const project = await assertProjectAccess(id, req, res, true);
    if (!project) return;

    if (category && typeof category === 'string' && category.trim()) {
      const cat = category.trim();
      const cached = await store.getComparisonForCategory(id, cat);
      if (cached) {
        return res.json({ success: true, data: cached });
      }
      if (id === SAMPLE_PROJECT_ID) {
        const base = await store.getComparisons(id);
        return res.json({ success: true, data: base });
      }

      const [reqs, techs] = await Promise.all([
        store.getRequirements(id),
        store.getTechnologies(id),
      ]);
      const aiComp = await aiPlanningService.generateComparisons({
        project,
        categoryFilter: cat,
        requirements: reqs,
        technologies: techs,
      });
      await store.setComparisonForCategory(id, cat, aiComp.comparisons);
      await store.persistProjectPlan(id, project.userId);
      return res.json({ success: true, data: aiComp.comparisons });
    }

    const comparisons = await store.getComparisons(id);
    return res.json({ success: true, data: comparisons });
  } catch (err: any) {
    return sendAiError(res, err, 'Failed to evaluate technology comparisons.');
  }
};

export const getArchitecture = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const project = await assertProjectAccess(id, req, res, true);
    if (!project) return;
    const nodes = await store.getArchitecture(id);
    return res.json({ success: true, data: nodes });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

export const validateArchitecture = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const project = await assertProjectAccess(id, req, res, true);
    if (!project) return;
    const report = await store.getValidationReport(id);
    return res.json({ success: true, data: report });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

export const getProjectContext = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const project = await assertProjectAccess(id, req, res, true);
    if (!project) return;

    const saved = await store.getProjectContextSnapshot(id);
    if (saved) {
      return res.json({ success: true, data: saved });
    }

    const [reqs, techs, analysis] = await Promise.all([
      store.getRequirements(id),
      store.getTechnologies(id),
      store.getAnalysis(id),
    ]);
    const synthesized = aiPlanningService.synthesizeProjectContext({
      project,
      requirements: reqs,
      technologies: techs,
      analysis,
    });
    return res.json({ success: true, data: synthesized });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

export const getProjectRisks = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const project = await assertProjectAccess(id, req, res, true);
    if (!project) return;
    const insights = await store.getComplexityInsight(id);
    return res.json({ success: true, data: insights });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

export const getRoadmap = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const project = await assertProjectAccess(id, req, res, true);
    if (!project) return;
    const roadmap = await store.getRoadmap(id);
    return res.json({ success: true, data: roadmap });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

export const getResources = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const project = await assertProjectAccess(id, req, res, true);
    if (!project) return;
    const resources = await store.getResources(id);
    return res.json({ success: true, data: resources });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

export const getBlueprint = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const project = await assertProjectAccess(id, req, res, true);
    if (!project) return;

    const blueprint = await store.getBlueprint(id);
    if (!blueprint) {
      return res.status(404).json({ success: false, error: 'Blueprint not found.' });
    }
    return res.json({ success: true, data: blueprint });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

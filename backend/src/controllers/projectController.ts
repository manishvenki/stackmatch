import { Response } from 'express';
import { store } from '../services/store';
import { aiPlanningService, sumUsage } from '../services/aiPlanningService';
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
  let timedOutByServerBudget = false;
  const budgetTimer = setTimeout(() => {
    timedOutByServerBudget = true;
    abortController.abort();
  }, 48000);
  res.on('close', () => {
    clearTimeout(budgetTimer);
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
    const effectiveErr =
      timedOutByServerBudget && err instanceof AiServiceError && err.code === 'AI_ABORTED'
        ? new AiServiceError(
            'AI_TIMEOUT',
            'Idea analysis exceeded the serverless time budget. Please retry.',
            504,
            true
          )
        : err;
    await store.updateAiGenerationRecord(generation.id, {
      status: effectiveErr instanceof AiServiceError && effectiveErr.code === 'AI_ABORTED' ? 'cancelled' : 'failed',
      error: effectiveErr?.message || 'Failed to analyze idea.',
      errorCode: effectiveErr instanceof AiServiceError ? effectiveErr.code : 'AI_UNAVAILABLE',
      completedAt: new Date().toISOString(),
    });
    return sendAiError(res, effectiveErr, 'Failed to analyze idea.');
  } finally {
    clearTimeout(budgetTimer);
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
  const rawStep = typeof req.body?.step === 'string' ? req.body.step.trim().toLowerCase() : 'full';
  const step: 'analyze' | 'requirements' | 'tech-stack' | 'foundation' | 'design' | 'finalize' | 'full' = (
    ['analyze', 'requirements', 'tech-stack', 'foundation', 'design', 'finalize', 'full'].includes(rawStep) ? rawStep : 'full'
  ) as any;

  if (
    idempotencyKey &&
    (step === 'full' || step === 'analyze' || step === 'requirements' || step === 'foundation' || step === 'finalize')
  ) {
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
  const foundGen =
    clientRequestId &&
    (step === 'requirements' || step === 'tech-stack' || step === 'foundation' || step === 'design' || step === 'finalize')
      ? await store.getAiGenerationById(clientRequestId)
      : null;
  const existingGen = foundGen && foundGen.projectId === id ? foundGen : null;

  const generation =
    existingGen ||
    (await store.createAiGenerationRecord({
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
      stage:
        step === 'requirements'
          ? 'Scoping functional and non-functional requirements...'
          : step === 'tech-stack' || step === 'foundation'
          ? 'Evaluating requirements and comparing suitable technologies...'
          : step === 'design'
          ? 'Designing application architecture & AI delivery roadmap...'
          : step === 'finalize'
          ? 'Validating generated output and saving blueprint...'
          : 'Understanding your project requirements...',
      version: existingVersionInfo.version + 1,
    }));

  const abortController = new AbortController();
  let timedOutByServerBudget = false;
  const budgetTimer =
    step !== 'full'
      ? setTimeout(() => {
          timedOutByServerBudget = true;
          abortController.abort();
        }, 48000)
      : null;
  res.on('close', () => {
    if (budgetTimer) clearTimeout(budgetTimer);
    if (!res.writableEnded) abortController.abort();
  });

  try {
    if (step === 'analyze') {
      await store.hydrateProjectPlan(id);
      const { analysis, usage, model } = await aiPlanningService.analyzeIdea(promptText, project.name, {
        project,
        onboarding: ownerUser.onboardingResponses || null,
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
      await store.persistProjectPlan(id, req.user.id, {
        archivePreviousVersion: false,
        generationId: generation.id,
        model,
      });
      await store.updateAiGenerationRecord(generation.id, {
        stage: 'Evaluating requirements and comparing suitable technologies...',
        model,
        usage,
      });

      return res.json({
        success: true,
        data: {
          step: 'analyze',
          generationId: generation.id,
          analysis,
        },
      });
    }

    if (step === 'requirements') {
      await store.hydrateProjectPlan(id);
      const existingAnalysis = await store.getAnalysis(id);
      const reqRes = await aiPlanningService.generateRequirements({
        project,
        analysis: existingAnalysis || undefined,
        prompt: promptText,
        onboarding: ownerUser.onboardingResponses || null,
        signal: abortController.signal,
      });

      await store.setRequirements(id, reqRes.requirements);
      await store.updateProject(id, {
        summary: {
          projectType: project.summary?.projectType || 'Software Application',
          primaryUsers: existingAnalysis?.targetUsers || project.summary?.primaryUsers || [],
          industry: project.category || 'Software & Technology',
          keyFeatures: reqRes.requirements.slice(0, 5).map((r) => r.title),
          estimatedComplexity: project.summary?.estimatedComplexity || 'Medium',
          estimatedTimeline: project.summary?.estimatedTimeline || 'Pending AI roadmap',
          goals: existingAnalysis?.mainGoals || project.summary?.goals || [],
          targetAudience: existingAnalysis?.targetUsers || project.summary?.targetAudience || [],
          constraints: existingAnalysis?.constraints || project.summary?.constraints || [],
          assumptions: existingAnalysis?.assumptions || project.summary?.assumptions || [],
          userRoles: existingAnalysis?.targetUsers || project.summary?.userRoles || [],
        },
      });
      await store.persistProjectPlan(id, req.user.id, {
        archivePreviousVersion: false,
        generationId: generation.id,
        model: reqRes.model,
      });

      const mergedUsage = existingGen?.usage ? sumUsage([existingGen.usage, reqRes.usage]) : reqRes.usage;
      await store.updateAiGenerationRecord(generation.id, {
        stage: 'Evaluating requirements and comparing suitable technologies...',
        model: mergedUsage.model,
        usage: mergedUsage,
      });

      return res.json({
        success: true,
        data: {
          step: 'requirements',
          generationId: generation.id,
          requirements: reqRes.requirements,
        },
      });
    }

    if (step === 'tech-stack') {
      await store.hydrateProjectPlan(id);
      const existingAnalysis = await store.getAnalysis(id);
      const existingRequirements = await store.getRequirements(id);
      const stackRes = await aiPlanningService.recommendTechStack({
        project,
        requirements: existingRequirements,
        analysis: existingAnalysis || undefined,
        onboarding: ownerUser.onboardingResponses || null,
        signal: abortController.signal,
      });

      await store.setTechnologies(id, stackRes.technologies);
      await store.setComparisons(id, stackRes.comparisons);
      await store.setComparisonForCategory(id, stackRes.comparisons.category, stackRes.comparisons);
      await store.updateProject(id, {
        summary: {
          projectType: project.summary?.projectType || 'Software Application',
          primaryUsers: existingAnalysis?.targetUsers || project.summary?.primaryUsers || [],
          industry: project.category || 'Software & Technology',
          keyFeatures: existingRequirements.length
            ? existingRequirements.slice(0, 5).map((r) => r.title)
            : project.summary?.keyFeatures || [],
          estimatedComplexity: stackRes.estimatedComplexity,
          estimatedTimeline: stackRes.estimatedTimeline,
          goals: existingAnalysis?.mainGoals || project.summary?.goals || [],
          targetAudience: existingAnalysis?.targetUsers || project.summary?.targetAudience || [],
          constraints: existingAnalysis?.constraints || project.summary?.constraints || [],
          assumptions: existingAnalysis?.assumptions || project.summary?.assumptions || [],
          userRoles: existingAnalysis?.targetUsers || project.summary?.userRoles || [],
        },
      });
      await store.persistProjectPlan(id, req.user.id, {
        archivePreviousVersion: false,
        generationId: generation.id,
        model: stackRes.model,
      });

      const mergedUsage = existingGen?.usage ? sumUsage([existingGen.usage, stackRes.usage]) : stackRes.usage;
      await store.updateAiGenerationRecord(generation.id, {
        stage: 'Designing application architecture & AI delivery roadmap...',
        model: mergedUsage.model,
        usage: mergedUsage,
      });

      return res.json({
        success: true,
        data: {
          step: 'tech-stack',
          generationId: generation.id,
          techStack: stackRes.technologies,
          technologies: stackRes.technologies,
          comparisons: stackRes.comparisons,
          estimatedComplexity: stackRes.estimatedComplexity,
          estimatedTimeline: stackRes.estimatedTimeline,
          budgetEstimate: stackRes.budgetEstimate,
        },
      });
    }

    if (step === 'foundation') {
      await store.hydrateProjectPlan(id);
      const existingAnalysis = await store.getAnalysis(id);
      const foundation = await aiPlanningService.generatePlanFoundation({
        project,
        promptText,
        onboarding: ownerUser.onboardingResponses || null,
        existingAnalysis,
        signal: abortController.signal,
      });

      await store.setAnalysis(id, foundation.analysis);
      await store.setRequirements(id, foundation.requirements);
      await store.setTechnologies(id, foundation.technologies);
      await store.setComparisons(id, foundation.comparisons);
      await store.setComparisonForCategory(id, foundation.comparisons.category, foundation.comparisons);
      await store.updateProject(id, {
        problemStatement: foundation.analysis.problemStatement,
        summary: {
          projectType: foundation.analysis.platformRequirements.join(' + ') || 'Software Application',
          primaryUsers: foundation.analysis.targetUsers,
          industry: project.category || 'Software & Technology',
          keyFeatures: foundation.requirements.slice(0, 5).map((r) => r.title),
          estimatedComplexity: foundation.estimatedComplexity,
          estimatedTimeline: foundation.estimatedTimeline,
          goals: foundation.analysis.mainGoals,
          targetAudience: foundation.analysis.targetUsers,
          constraints: foundation.analysis.constraints,
          assumptions: foundation.analysis.assumptions,
          userRoles: foundation.analysis.targetUsers,
        },
      });
      await store.persistProjectPlan(id, req.user.id, {
        archivePreviousVersion: false,
        generationId: generation.id,
        model: foundation.model,
      });
      const mergedUsage = existingGen?.usage ? sumUsage([existingGen.usage, foundation.usage]) : foundation.usage;
      await store.updateAiGenerationRecord(generation.id, {
        stage: 'Designing application architecture & AI delivery roadmap...',
        model: mergedUsage.model,
        usage: mergedUsage,
      });

      return res.json({
        success: true,
        data: {
          step: 'foundation',
          generationId: generation.id,
          analysis: foundation.analysis,
          requirements: foundation.requirements,
          techStack: foundation.technologies,
          technologies: foundation.technologies,
          comparisons: foundation.comparisons,
          estimatedComplexity: foundation.estimatedComplexity,
          estimatedTimeline: foundation.estimatedTimeline,
          budgetEstimate: foundation.budgetEstimate,
        },
      });
    }

    if (step === 'design') {
      await store.hydrateProjectPlan(id);
      const analysis = await store.getAnalysis(id);
      const requirements = await store.getRequirements(id);
      const technologies = await store.getTechnologies(id);
      if (!requirements.length || !technologies.length) {
        throw new AiServiceError(
          'AI_MALFORMED_RESPONSE',
          'Requirements and technology stack must be generated before architecture synthesis.',
          400,
          false
        );
      }

      const design = await aiPlanningService.generatePlanDesign({
        project,
        analysis,
        requirements,
        technologies,
        estimatedComplexity: project.summary?.estimatedComplexity,
        estimatedTimeline: project.summary?.estimatedTimeline,
        signal: abortController.signal,
      });

      await store.setArchitecture(id, design.architecture);
      await store.setArchitectureDesign(id, design.architectureDesign);
      await store.setValidationReport(id, design.validationReport);
      await store.setComplexityInsight(id, design.complexityInsight);
      await store.setRoadmap(id, design.roadmap);
      await store.setResources(id, design.resources);
      await store.setProjectContextSnapshot(id, design.context);
      await store.persistProjectPlan(id, req.user.id, {
        archivePreviousVersion: false,
        generationId: generation.id,
        model: design.model,
      });

      const mergedUsage = existingGen?.usage ? sumUsage([existingGen.usage, design.usage]) : design.usage;
      await store.updateAiGenerationRecord(generation.id, {
        stage: 'Validating generated output and saving blueprint...',
        model: mergedUsage.model,
        usage: mergedUsage,
      });

      return res.json({
        success: true,
        data: {
          step: 'design',
          generationId: generation.id,
          architecture: design.architecture,
          architectureDesign: design.architectureDesign,
          validation: design.validationReport,
          risks: design.complexityInsight,
          roadmap: design.roadmap,
          resources: design.resources,
          context: design.context,
        },
      });
    }

    if (step === 'full') {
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
      await store.updateAiGenerationRecord(generation.id, {
        model: planResult.model,
        usage: planResult.usage,
      });
      await store.updateProject(id, {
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
    } else {
      await store.hydrateProjectPlan(id);
    }

    const analysis = await store.getAnalysis(id);
    const context = await store.getProjectContextSnapshot(id);
    const requirements = await store.getRequirements(id);
    const technologies = await store.getTechnologies(id);
    const comparisons = await store.getComparisons(id);
    const architecture = await store.getArchitecture(id);
    const architectureDesign = await store.getArchitectureDesign(id);
    const validationReport = await store.getValidationReport(id);
    const complexityInsight = await store.getComplexityInsight(id);
    const roadmap = await store.getRoadmap(id);
    const resources = await store.getResources(id);
    const foundActiveGen = await store.getAiGenerationById(generation.id);
    const activeGen = foundActiveGen && foundActiveGen.projectId === id ? foundActiveGen : null;
    const finalModel = activeGen?.model || openCodeAiService.getPrimaryModel();
    const finalProvider = activeGen?.provider || openCodeAiService.getProviderName();
    const finalUsage = activeGen?.usage;

    const newVersion = await store.persistProjectPlan(id, req.user.id, {
      archivePreviousVersion: existingVersionInfo.version > 0,
      generationId: generation.id,
      model: finalModel,
    });

    const latestProj = (await store.getProjectById(id)) || project;
    const updatedProject = await store.updateProject(id, {
      currentStage: 'finalize',
      status: 'in-progress',
      ...(analysis?.problemStatement ? { problemStatement: analysis.problemStatement } : {}),
      ...(latestProj.summary ? { summary: latestProj.summary } : {}),
    });

    const blueprint = await store.getBlueprint(id, {
      model: finalModel,
      provider: finalProvider,
      generationId: generation.id,
      version: newVersion,
    });

    if (
      !blueprint ||
      !blueprint.sections?.length ||
      requirements.length === 0 ||
      technologies.length === 0 ||
      architecture.length === 0 ||
      roadmap.length === 0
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
      model: finalModel,
      usage: finalUsage,
      version: newVersion,
      result: {
        reportId: finalReport.id,
        technologiesCount: technologies.length,
        requirementsCount: requirements.length,
      },
      completedAt: new Date().toISOString(),
    });

    return res.json({
      success: true,
      data: {
        project: updatedProject,
        analysis,
        context,
        requirements,
        techStack: technologies,
        technologies,
        comparisons,
        architecture,
        architectureDesign,
        validation: validationReport,
        risks: complexityInsight,
        roadmap,
        resources,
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
    if (budgetTimer) clearTimeout(budgetTimer);
    const effectiveErr =
      timedOutByServerBudget && err instanceof AiServiceError && err.code === 'AI_ABORTED'
        ? new AiServiceError(
            'AI_TIMEOUT',
            `Plan generation step "${step}" exceeded the serverless time budget. Please retry.`,
            504,
            true
          )
        : err;
    await store.updateAiGenerationRecord(generation.id, {
      status: effectiveErr instanceof AiServiceError && effectiveErr.code === 'AI_ABORTED' ? 'cancelled' : 'failed',
      error: effectiveErr?.message || 'Failed to synthesize project plan.',
      errorCode: effectiveErr instanceof AiServiceError ? effectiveErr.code : 'AI_UNAVAILABLE',
      completedAt: new Date().toISOString(),
    });
    return sendAiError(res, effectiveErr, 'Failed to synthesize project plan.');
  } finally {
    if (budgetTimer) clearTimeout(budgetTimer);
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
  let timedOutByServerBudget = false;
  const budgetTimer = setTimeout(() => {
    timedOutByServerBudget = true;
    abortController.abort();
  }, 48000);
  res.on('close', () => {
    clearTimeout(budgetTimer);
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

    clearTimeout(budgetTimer);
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
    clearTimeout(budgetTimer);
    const effectiveErr =
      timedOutByServerBudget && err instanceof AiServiceError && err.code === 'AI_ABORTED'
        ? new AiServiceError(
            'AI_TIMEOUT',
            `Regenerating ${section} exceeded the serverless time budget. Please retry.`,
            504,
            true
          )
        : err;
    await store.updateAiGenerationRecord(generation.id, {
      status: effectiveErr instanceof AiServiceError && effectiveErr.code === 'AI_ABORTED' ? 'cancelled' : 'failed',
      error: effectiveErr?.message || `Failed to regenerate ${section}.`,
      errorCode: effectiveErr instanceof AiServiceError ? effectiveErr.code : 'AI_UNAVAILABLE',
      completedAt: new Date().toISOString(),
    });
    return sendAiError(res, effectiveErr, `Failed to regenerate ${section}.`);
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

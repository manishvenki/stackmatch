import { Response } from 'express';
import { store } from '../services/store';
import { aiPlanningService } from '../services/aiPlanningService';
import { AiServiceError, openCodeAiService } from '../services/openCodeAiService';
import { AuthenticatedRequest } from '../middleware/auth';
import { SAMPLE_PROJECT_ID } from '../data/sampleProjectData';
import { Project } from '../types/index';

async function verifyProjectAccess(
  projectId: string,
  req: AuthenticatedRequest,
  res: Response,
  allowShowcaseRead: boolean
): Promise<Project | null> {
  const project = await store.getProjectById(projectId);
  if (!project) {
    res.status(404).json({ success: false, error: `Project with ID ${projectId} not found.` });
    return null;
  }
  if (allowShowcaseRead && projectId === SAMPLE_PROJECT_ID) {
    return project;
  }
  if (!req.user?.id) {
    res.status(401).json({ success: false, error: 'Authentication required to access this project.' });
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
      error: 'You do not have permission to access this project conversation.',
    });
    return null;
  }
  return project;
}

export const getMessages = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const project = await verifyProjectAccess(id, req, res, true);
    if (!project) return;

    const messages = await store.getMessages(id);
    return res.json({
      success: true,
      data: messages,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to fetch messages.',
    });
  }
};

export const postMessage = async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { content } = req.body;

  if (!content || typeof content !== 'string' || !content.trim()) {
    return res.status(400).json({
      success: false,
      error: 'Message content is required.',
    });
  }

  if (content.trim().length > 6000) {
    return res.status(400).json({
      success: false,
      error: 'Message exceeds maximum allowed length (6000 characters).',
    });
  }

  const project = await verifyProjectAccess(id, req, res, false);
  if (!project) return;

  const userId = req.user!.id;
  const cleanContent = content.trim();
  const existingMessages = await store.getMessages(id);
  const owner = await store.findUserById(userId);
  const onboarding = owner?.onboardingResponses || null;

  const generation = await store.createAiGenerationRecord({
    projectId: id,
    userId,
    operation: 'chat',
    prompt: cleanContent,
    model: openCodeAiService.getFastModel(),
    provider: openCodeAiService.getProviderName(),
    status: 'processing',
    stage: 'Understanding your project requirements...',
    version: 1,
  });

  try {
    const aiResult = await aiPlanningService.generatePlanningChat({
      userMessage: cleanContent,
      project,
      history: existingMessages.map((m) => ({ role: m.role, content: m.content })),
      onboarding,
    });

    const userMsg = await store.addMessage(id, 'user', cleanContent, { status: 'sent' });
    const assistantMsg = await store.addMessage(id, 'assistant', aiResult.content, {
      stage: aiResult.stage,
      suggestedResponses: aiResult.suggestedResponses,
      followUpQuestion: aiResult.followUpQuestion,
      isLiveAi: true,
      model: aiResult.model,
      provider: aiResult.provider,
      generationId: generation.id,
      usage: aiResult.usage,
    });

    await store.updateProject(id, {
      currentStage: aiResult.stage,
    });

    const completedGen = await store.updateAiGenerationRecord(generation.id, {
      status: 'completed',
      stage: 'completed',
      model: aiResult.model,
      usage: aiResult.usage,
      result: { stage: aiResult.stage, messageId: assistantMsg.id },
      completedAt: new Date().toISOString(),
    });

    return res.status(201).json({
      success: true,
      data: {
        userMessage: userMsg,
        assistantMessage: assistantMsg,
        generation: completedGen,
      },
    });
  } catch (err: any) {
    const isAiErr = err instanceof AiServiceError;
    const statusCode = isAiErr ? err.statusCode : 500;
    const errorCode = isAiErr ? err.code : 'AI_UNAVAILABLE';
    const message = err?.message || 'Live AI service failed to respond.';

    await store.updateAiGenerationRecord(generation.id, {
      status: 'failed',
      error: message,
      errorCode,
      completedAt: new Date().toISOString(),
    });

    return res.status(statusCode).json({
      success: false,
      code: errorCode,
      error: message,
      generationId: generation.id,
    });
  }
};

export const streamMessage = async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { content } = req.body;

  if (!content || typeof content !== 'string' || !content.trim()) {
    return res.status(400).json({
      success: false,
      error: 'Message content is required.',
    });
  }

  if (content.trim().length > 6000) {
    return res.status(400).json({
      success: false,
      error: 'Message exceeds maximum allowed length (6000 characters).',
    });
  }

  const project = await verifyProjectAccess(id, req, res, false);
  if (!project) return;

  const userId = req.user!.id;
  const cleanContent = content.trim();
  const existingMessages = await store.getMessages(id);
  const owner = await store.findUserById(userId);
  const onboarding = owner?.onboardingResponses || null;

  const generation = await store.createAiGenerationRecord({
    projectId: id,
    userId,
    operation: 'chat',
    prompt: cleanContent,
    model: openCodeAiService.getFastModel(),
    provider: openCodeAiService.getProviderName(),
    status: 'processing',
    stage: 'Understanding your project requirements...',
    version: 1,
  });

  // Configure SSE headers
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const abortController = new AbortController();
  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
      abortController.abort();
    }
  });

  const sendEvent = (event: string, data: any) => {
    if (clientClosed || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent('start', {
    generationId: generation.id,
    model: generation.model,
    provider: generation.provider,
    stage: 'Understanding your project requirements...',
  });

  try {
    const aiResult = await aiPlanningService.streamPlanningChat({
      userMessage: cleanContent,
      project,
      history: existingMessages.map((m) => ({ role: m.role, content: m.content })),
      onboarding,
      signal: abortController.signal,
      onTextDelta: (delta) => {
        sendEvent('delta', { text: delta });
      },
    });

    const userMsg = await store.addMessage(id, 'user', cleanContent, { status: 'sent' });
    const assistantMsg = await store.addMessage(id, 'assistant', aiResult.content, {
      stage: aiResult.stage,
      suggestedResponses: aiResult.suggestedResponses,
      followUpQuestion: aiResult.followUpQuestion,
      isLiveAi: true,
      model: aiResult.model,
      provider: aiResult.provider,
      generationId: generation.id,
      usage: aiResult.usage,
    });

    await store.updateProject(id, {
      currentStage: aiResult.stage,
    });

    const completedGen = await store.updateAiGenerationRecord(generation.id, {
      status: 'completed',
      stage: 'completed',
      model: aiResult.model,
      usage: aiResult.usage,
      result: { stage: aiResult.stage, messageId: assistantMsg.id },
      completedAt: new Date().toISOString(),
    });

    sendEvent('complete', {
      userMessage: userMsg,
      assistantMessage: assistantMsg,
      generation: completedGen,
    });
    res.end();
  } catch (err: any) {
    const isAborted = err instanceof AiServiceError && err.code === 'AI_ABORTED';
    const statusCode = err instanceof AiServiceError ? err.statusCode : 500;
    const errorCode = err instanceof AiServiceError ? err.code : 'AI_UNAVAILABLE';
    const message = err?.message || 'Live AI streaming failed.';

    await store.updateAiGenerationRecord(generation.id, {
      status: isAborted ? 'cancelled' : 'failed',
      error: message,
      errorCode,
      completedAt: new Date().toISOString(),
    });

    sendEvent('error', {
      code: errorCode,
      error: message,
      statusCode,
      generationId: generation.id,
    });
    if (!res.writableEnded) {
      res.end();
    }
  }
};

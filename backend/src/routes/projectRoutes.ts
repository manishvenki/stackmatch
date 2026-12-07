import { Router } from 'express';
import {
  getProjects,
  getProjectById,
  createProject,
  updateProject,
  deleteProject,
  analyzeIdea,
  generatePlan,
  regenerateSection,
  getAiRequestStatus,
  getAiHistory,
  getRequirements,
  createRequirement,
  updateRequirement,
  deleteRequirement,
  getTechStack,
  getComparisons,
  getArchitecture,
  validateArchitecture,
  getProjectContext,
  getProjectRisks,
  getRoadmap,
  getResources,
  getBlueprint
} from '../controllers/projectController';
import { getMessages, postMessage, streamMessage } from '../controllers/messageController';
import { listProjectReports } from '../controllers/reportController';
import {
  createInvitation,
  listProjectInvitations,
  revokeProjectInvitation,
} from '../controllers/invitationController';
import { optionalAuth, requireAuth, requireVerifiedEmail } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';

const router = Router();

const inviteLimiter = createRateLimiter({
  keyPrefix: 'project-invite',
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
  message: 'Too many team invitations sent. Please wait before sending more.',
});

const aiLimiter = createRateLimiter({
  keyPrefix: 'ai-inference',
  windowMs: 15 * 60 * 1000,
  maxRequests: 45,
  message: 'AI rate limit reached for this session. Please wait a short moment before retrying.',
});

// Apply optionalAuth across project routes to identify authenticated requests
router.use(optionalAuth);

// Project collection & item routes
router.get('/', getProjects);
router.post('/', requireAuth, createProject);
router.get('/:id', getProjectById);
router.patch('/:id', requireAuth, updateProject);
router.delete('/:id', requireAuth, deleteProject);

// Live AI Planning Intelligence endpoints
router.post('/:id/analyze-idea', requireAuth, aiLimiter, analyzeIdea);
router.post('/:id/generate-plan', requireAuth, requireVerifiedEmail, aiLimiter, generatePlan);
router.post('/:id/regenerate-section', requireAuth, aiLimiter, regenerateSection);
router.get('/:id/ai-requests/:requestId', requireAuth, getAiRequestStatus);
router.get('/:id/ai-history', requireAuth, getAiHistory);
router.get('/:id/reports', requireAuth, listProjectReports);

// Conversation & message routes (including SSE streaming)
router.get('/:id/messages', getMessages);
router.post('/:id/messages', requireAuth, aiLimiter, postMessage);
router.post('/:id/messages/stream', requireAuth, aiLimiter, streamMessage);

// Project domain details
router.get('/:id/requirements', getRequirements);
router.post('/:id/requirements', requireAuth, createRequirement);
router.put('/:id/requirements/:reqId', requireAuth, updateRequirement);
router.delete('/:id/requirements/:reqId', requireAuth, deleteRequirement);

router.get('/:id/tech-stack', getTechStack);
router.get('/:id/comparisons', getComparisons);
router.get('/:id/architecture', getArchitecture);
router.get('/:id/architecture/validate', validateArchitecture);
router.get('/:id/context', getProjectContext);
router.get('/:id/insights/risks', getProjectRisks);
router.get('/:id/roadmap', getRoadmap);
router.get('/:id/resources', getResources);
router.get('/:id/blueprint', getBlueprint);

// Team invitations (requires authenticated + verified account)
router.get('/:id/invitations', requireAuth, listProjectInvitations);
router.post('/:id/invitations', requireAuth, requireVerifiedEmail, inviteLimiter, createInvitation);
router.delete('/:id/invitations/:inviteId', requireAuth, revokeProjectInvitation);

export default router;

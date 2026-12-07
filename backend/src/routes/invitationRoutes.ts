import { Router } from 'express';
import {
  validateInvitation,
  acceptInvitation,
  rejectInvitation,
} from '../controllers/invitationController';
import { requireAuth } from '../middleware/auth';

const router = Router();

router.get('/validate', validateInvitation);
router.post('/accept', requireAuth, acceptInvitation);
router.post('/reject', rejectInvitation);

export default router;

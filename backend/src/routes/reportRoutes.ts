import { Router } from 'express';
import {
  listUserReports,
  getReportById,
  retryReportNotification,
} from '../controllers/reportController';
import { requireAuth, requireVerifiedEmail } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';

const router = Router();

const retryLimiter = createRateLimiter({
  keyPrefix: 'retry-report-email',
  windowMs: 5 * 60 * 1000,
  maxRequests: 5,
  message: 'Too many notification retries. Please wait a few minutes before retrying.',
});

router.get('/', requireAuth, listUserReports);
router.get('/:reportId', requireAuth, getReportById);
router.post('/:reportId/retry-notification', requireAuth, requireVerifiedEmail, retryLimiter, retryReportNotification);

export default router;

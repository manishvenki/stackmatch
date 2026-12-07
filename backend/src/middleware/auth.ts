import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/environment';
import { store } from '../services/store';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    role?: string;
    tokenVersion?: number;
  };
}

export const requireAuth = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      error: 'Authentication token required. Please sign in.'
    });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as {
      id: string;
      email: string;
      role?: string;
      tokenVersion?: number;
    };

    // Enforce session invalidation after password resets via tokenVersion check
    const currentVersion = await store.getUserTokenVersion(decoded.id);
    if (
      currentVersion !== null &&
      typeof decoded.tokenVersion === 'number' &&
      decoded.tokenVersion !== currentVersion
    ) {
      return res.status(401).json({
        success: false,
        code: 'SESSION_REVOKED',
        error: 'Your session has been invalidated after a security update. Please sign in again.'
      });
    }

    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      error: 'Invalid or expired token. Please sign in again.'
    });
  }
};

export const optionalAuth = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next();
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as {
      id: string;
      email: string;
      role?: string;
      tokenVersion?: number;
    };
    const currentVersion = await store.getUserTokenVersion(decoded.id);
    if (
      currentVersion === null ||
      typeof decoded.tokenVersion !== 'number' ||
      decoded.tokenVersion === currentVersion
    ) {
      req.user = decoded;
    }
  } catch (_) {
    // Guest or expired token, proceed without attaching user
  }
  next();
};

export const requireVerifiedEmail = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  if (!req.user?.id) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required.'
    });
  }

  const user = await store.findUserById(req.user.id);
  if (!user) {
    return res.status(401).json({
      success: false,
      error: 'Account not found. Please sign in again.'
    });
  }

  if (!user.emailVerified) {
    return res.status(403).json({
      success: false,
      code: 'EMAIL_NOT_VERIFIED',
      error: 'Please verify your email address before accessing team invitations or collaborative actions.'
    });
  }

  next();
};

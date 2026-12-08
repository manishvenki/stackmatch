import express, { Express } from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import authRoutes from './routes/authRoutes';
import projectRoutes from './routes/projectRoutes';
import invitationRoutes from './routes/invitationRoutes';
import reportRoutes from './routes/reportRoutes';
import { errorHandler } from './middleware/errorHandler';
import { config } from './config/environment';
import { emailService } from './services/emailService';
import { openCodeAiService } from './services/openCodeAiService';

// Cached database connection promise for serverless environments (e.g. Vercel)
let dbConnectionPromise: Promise<typeof mongoose> | null = null;

const ensureDatabaseConnected = async (): Promise<void> => {
  if (mongoose.connection.readyState === 1) {
    return;
  }
  if (!config.mongodbUri) {
    return;
  }
  if (!dbConnectionPromise) {
    dbConnectionPromise = mongoose.connect(config.mongodbUri, {
      serverSelectionTimeoutMS: 8000,
      dbName: 'stackmatch',
    }).catch((err: any) => {
      dbConnectionPromise = null;
      console.warn(`[Database] MongoDB Atlas connection notice (${err.message})`);
      return mongoose;
    });
  }
  await dbConnectionPromise;
};

export const createApp = (): Express => {
  const app = express();

  // Normalize rewritten Vercel internal paths to preserve the real requested route
  app.use((req, res, next) => {
    let routeParam = req.query.__route as string | undefined;
    const matchedPath = (req.headers['x-matched-path'] || req.headers['x-vercel-matched-path'] || req.headers['x-forwarded-uri']) as string;

    if (routeParam !== undefined) {
      delete req.query.__route;
      if (!routeParam || routeParam === '' || routeParam === '/') {
        routeParam = '/';
      } else if (!routeParam.startsWith('/')) {
        routeParam = '/' + routeParam;
      }
      const params = new URLSearchParams();
      for (const [key, val] of Object.entries(req.query)) {
        if (Array.isArray(val)) {
          for (const item of val) {
            if (typeof item === 'string') params.append(key, item);
          }
        } else if (typeof val === 'string') {
          params.append(key, val);
        }
      }
      const qs = params.toString();
      req.url = qs ? `${routeParam}?${qs}` : routeParam;
    } else if (matchedPath && (req.url.startsWith('/backend/src/app') || req.url.startsWith('/src/app') || req.url.startsWith('/api/index'))) {
      req.url = matchedPath;
    }
    next();
  });

  // Production CORS Configuration (executed BEFORE database and route middleware)
  const normalizeOrigin = (url: string): string => url.trim().replace(/\/+$/, '');

  const allowedOrigins = Array.from(
    new Set(
      [
        'https://stackmatch-frontend.vercel.app',
        'https://stackmatch-six.vercel.app',
        'https://stackmatch.vercel.app',
        'https://stackmatch-si37.vercel.app',
        'https://stackmatch-si37-jeb7mtz42-its2muchprojects.vercel.app',
        ...(config.publicStackMatchUrl ? [config.publicStackMatchUrl] : []),
        ...(config.clientUrl ? config.clientUrl.split(',') : []),
        ...(config.allowedOrigins || []),
        ...(config.nodeEnv !== 'production'
          ? [
              'http://localhost:5173',
              'http://localhost:5174',
              'http://localhost:3000',
              'http://127.0.0.1:5173',
              'http://127.0.0.1:5174',
            ]
          : []),
      ]
        .map(normalizeOrigin)
        .filter(Boolean)
    )
  );

  const isOriginAllowed = (rawOrigin: string): boolean => {
    const origin = normalizeOrigin(rawOrigin);
    if (allowedOrigins.includes(origin)) {
      return true;
    }
    // Allow StackMatch Vercel preview deployments
    if (/^https:\/\/stackmatch-[a-z0-9-]+\.vercel\.app$/i.test(origin)) {
      return true;
    }
    // Allow localhost with any port strictly outside production
    if (
      config.nodeEnv !== 'production' &&
      (/^https?:\/\/localhost(:\d+)?$/i.test(origin) || /^https?:\/\/127\.0\.0\.1(:\d+)?$/i.test(origin))
    ) {
      return true;
    }
    return false;
  };

  const corsOptions: cors.CorsOptions = {
    origin: (origin, callback) => {
      // Allow requests with no origin (mobile clients, curl, server-to-server)
      if (!origin) {
        return callback(null, true);
      }
      if (isOriginAllowed(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin', 'Idempotency-Key'],
    exposedHeaders: ['Content-Range', 'X-Content-Range'],
    maxAge: 86400,
    optionsSuccessStatus: 204,
  };

  // Ensure Vary: Origin and consistent CORS headers even if an early error occurs
  app.use((req, res, next) => {
    res.setHeader('Vary', 'Origin');
    (res as any).__applyCorsForError = () => {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
      if (origin && isOriginAllowed(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Vary', 'Origin');
      }
    };
    next();
  });

  // Global CORS + fast OPTIONS preflight BEFORE database initialization & routes
  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));

  // Lazy database connection middleware (skipped for preflight OPTIONS)
  app.use(async (req, res, next) => {
    if (req.method === 'OPTIONS') {
      return next();
    }
    try {
      await ensureDatabaseConnected();
    } catch (_) {}
    next();
  });

  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Basic request logger in development
  if (config.nodeEnv !== 'test') {
    app.use((req, res, next) => {
      const start = Date.now();
      res.on('finish', () => {
        const duration = Date.now() - start;
        if (req.path !== '/health') {
          console.log(`[${req.method}] ${req.path} -> ${res.statusCode} (${duration}ms)`);
        }
      });
      next();
    });
  }

  // Root route for deployment verification
  app.get('/', (req, res) => {
    res.json({
      service: 'StackMatch Backend API',
      status: 'online',
      version: '1.0.0',
      database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString(),
      endpoints: {
        health: '/health',
        apiHealth: '/api/v1/health',
        auth: '/api/v1/auth',
        projects: '/api/v1/projects',
        reports: '/api/v1/reports'
      }
    });
  });

  // Health checks
  app.get('/health', async (req, res) => {
    const verifySmtp = req.query.verifySmtp === 'true';
    const verifyAi = req.query.verifyAi === 'true';
    const emailHealth = verifySmtp ? await emailService.verifyConnection() : emailService.getHealthStatus();
    const aiHealth = verifyAi
      ? await openCodeAiService.checkHealth()
      : {
          configured: openCodeAiService.isConfigured(),
          provider: openCodeAiService.getProviderName(),
          primaryModel: openCodeAiService.getPrimaryModel(),
          fastModel: openCodeAiService.getFastModel(),
        };
    res.json({
      status: 'ok',
      service: 'stackmatch-backend',
      database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
      email: {
        configured: emailHealth.configured,
        provider: emailHealth.provider,
        verified: emailHealth.verified,
      },
      ai: aiHealth,
      timestamp: new Date().toISOString()
    });
  });

  app.get('/api/v1/health', async (req, res) => {
    const verifySmtp = req.query.verifySmtp === 'true';
    const verifyAi = req.query.verifyAi === 'true';
    const emailHealth = verifySmtp ? await emailService.verifyConnection() : emailService.getHealthStatus();
    const aiHealth = verifyAi
      ? await openCodeAiService.checkHealth()
      : {
          configured: openCodeAiService.isConfigured(),
          provider: openCodeAiService.getProviderName(),
          primaryModel: openCodeAiService.getPrimaryModel(),
          fastModel: openCodeAiService.getFastModel(),
        };
    res.json({
      status: 'ok',
      service: 'stackmatch-backend',
      version: '1.0.0',
      database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
      email: {
        configured: emailHealth.configured,
        provider: emailHealth.provider,
        verified: emailHealth.verified,
      },
      ai: aiHealth,
      timestamp: new Date().toISOString()
    });
  });

  // API Routes
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/projects', projectRoutes);
  app.use('/api/v1/invitations', invitationRoutes);
  app.use('/api/v1/reports', reportRoutes);

  // 404 Catch-all
  app.use((req, res) => {
    if (typeof (res as any).__applyCorsForError === 'function') {
      (res as any).__applyCorsForError();
    }
    res.status(404).json({
      success: false,
      error: `Route not found: ${req.method} ${req.originalUrl}`
    });
  });

  // Centralized Error Handler
  app.use(errorHandler);

  return app;
};

// Instantiate singleton Express application for serverless invocation
const app = createApp();

// Dual export for ES module and CommonJS compatibility with Vercel and local runners
export { app };
export default app;

if (typeof module !== 'undefined' && module.exports) {
  module.exports = app;
  (module.exports as any).default = app;
  (module.exports as any).app = app;
  (module.exports as any).createApp = createApp;
}


import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { pinoHttp } from 'pino-http';
import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import analyzeRouter from './routes/analyze.js';
import chatRouter from './routes/chat.js';
import weatherRouter from './routes/weather.js';
import authRouter from './routes/auth.js';
import fieldsRouter from './routes/fields.js';
import insightsRouter from './routes/insights.js';
import settingsRouter from './routes/settings.js';
import aiRouter from './routes/ai.js';
import { initDB, getScans } from './db.js';
import type { AuthedRequest } from './middleware/auth.js';
import { requireAuth } from './middleware/auth.js';
import { pool } from './db/pool.js';
import logger from './services/logger.js';
import { getRateLimitStore } from './services/rateLimitStore.js';
import { getReadinessState } from './services/readiness.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const IS_PROD = process.env.NODE_ENV === 'production';
let schemaReady = false;

// ── Security headers ──────────────────────────────────────────────────────────
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc:     ["'self'"],
        scriptSrc:      ["'self'"],
        styleSrc:       ["'self'", "'unsafe-inline'"],
        imgSrc:         ["'self'", 'data:', 'blob:'],
        connectSrc:     ["'self'"],
        fontSrc:        ["'self'"],
        objectSrc:      ["'none'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: IS_PROD ? [] : null,
      },
    },
  })
);

// ── CORS (dev only — same-origin in production) ───────────────────────────────
if (!IS_PROD) {
  app.use(cors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    credentials: true,
  }));
}

// ── Request-ID middleware ─────────────────────────────────────────────────────
// Assigns a unique ID to every inbound request. The ID is echoed in the
// X-Request-Id response header and bound into every pino log line for the
// request so errors can be correlated across log entries.
app.use((req: Request, res: Response, next: NextFunction) => {
  const id = (req.headers['x-request-id'] as string) || crypto.randomUUID();
  (req as Request & { id: string }).id = id;
  res.setHeader('X-Request-Id', id);
  next();
});

// ── Structured HTTP access log (pino-http) ────────────────────────────────────
// Emits one JSON log line per request containing: method, url, status, latency,
// request-id, and any error. Silenced in test to keep jest output clean.
app.use(
  pinoHttp({
    logger,
    // Attach the request-ID to every log line
    genReqId: (req) => (req as Request & { id?: string }).id ?? crypto.randomUUID(),
    // Don't log the health-check probe — it runs every few seconds and is noise
    autoLogging: {
      ignore: (req) => req.url === '/api/health',
    },
    // Redact sensitive headers before they reach the log collector
    redact: ['req.headers.authorization', 'req.headers.cookie'],
  })
);

app.use(express.json());

// ── Shared rate-limit store (Redis when REDIS_URL is set) ─────────────────────
const rateLimitStore = getRateLimitStore();

// ── Global rate limit — coarse backstop for all API routes ───────────────────
const globalRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  store: rateLimitStore,
  message: { error: 'Too many requests — please try again later.' },
});
app.use('/api', globalRateLimit);

// ── Weather rate limit — 60 req / 15 min per IP ───────────────────────────────
// Prevents unbounded Open-Meteo API usage and DB-connection-pool exhaustion
// caused by /api/insights/generate (which calls fetchWeather internally).
const weatherRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  store: rateLimitStore,
  message: { error: 'Too many weather requests — please try again later.' },
});

// ── Insights generate rate limit — 10 req / 15 min per IP ────────────────────
// Each generate call reads 200 scans + calls weather + writes to DB.
// A tight limit prevents both accidental loops and intentional DoS.
const insightsGenerateRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  store: rateLimitStore,
  message: { error: 'Too many insight-generation requests — please try again later.' },
});

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/api/health', async (_req, res) => {
  if (!process.env.DATABASE_URL) {
    const readiness = getReadinessState(false, false, false);
    return res.status(readiness.httpStatus).json(readiness.body);
  }
  try {
    await pool.query('SELECT 1');
    const readiness = getReadinessState(true, true, schemaReady);
    return res.status(readiness.httpStatus).json(readiness.body);
  } catch {
    const readiness = getReadinessState(true, false, schemaReady);
    return res.status(readiness.httpStatus).json(readiness.body);
  }
});

// ── Route mounts ──────────────────────────────────────────────────────────────
app.use('/api/analyze',  analyzeRouter);
app.use('/api/weather',  weatherRateLimit, weatherRouter);
app.use('/api/auth',     authRouter);
app.use('/api/chat',     chatRouter);
app.use('/api/fields',   fieldsRouter);
// /api/insights/generate gets the tight limit; GET /api/insights is fine under global
app.use('/api/insights/generate', insightsGenerateRateLimit);
app.use('/api/insights', insightsRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/ai',       aiRouter);

// GET /api/scans — hard-cap limit at 200 to prevent accidental full-table reads
const MAX_SCANS_LIMIT = 200;
app.get('/api/scans', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const fieldId = typeof req.query.fieldId === 'string' && req.query.fieldId.trim()
      ? req.query.fieldId.trim()
      : undefined;
    const limitRaw = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : NaN;
    const limit    = !isNaN(limitRaw) && limitRaw > 0
      ? Math.min(limitRaw, MAX_SCANS_LIMIT)
      : undefined;
    const scans = await getScans(req.user!.id, { fieldId, limit });
    res.json(scans);
  } catch (err) {
    logger.error({ err }, 'Error fetching scans');
    res.status(500).json({ error: 'Failed to fetch scan history' });
  }
});

// ── Static React build (production) ──────────────────────────────────────────
if (IS_PROD) {
  const clientDist = process.env.CLIENT_DIST_PATH || path.join(__dirname, '../../client/dist');
  app.use(express.static(clientDist));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// ── Global error handler ──────────────────────────────────────────────────────
app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
  const requestId = (req as Request & { id?: string }).id;
  logger.error({ err, requestId }, '[unhandled error]');
  if (res.headersSent) return;
  const message = IS_PROD ? 'An unexpected error occurred' : (err.message ?? 'An unexpected error occurred');
  res.status(500).json({ error: message });
});

// ── Start server ──────────────────────────────────────────────────────────────
const server = app.listen(PORT, async () => {
  logger.info({ port: PORT }, 'FarmLens AI server started');

  if (!process.env.DATABASE_URL) {
    logger.warn('DATABASE_URL not set — skipping DB init. Set it in .env to enable database features.');
    return;
  }

  try {
    await initDB();
    schemaReady = true;
    logger.info('Database schema is ready');
  } catch (err) {
    schemaReady = false;
    logger.error({ err }, 'Database init failed — check DATABASE_URL in .env');
  }
});

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    logger.error({ port: PORT }, `Port ${PORT} is already in use`);
    process.exit(1);
  }
  throw err;
});

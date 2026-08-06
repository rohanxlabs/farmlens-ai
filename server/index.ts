import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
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

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Security headers — applied before all routes
app.use(helmet());

// Middleware — CORS is only needed in development (production serves React from same origin)
if (process.env.NODE_ENV !== 'production') {
  app.use(cors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    credentials: true
  }));
}
app.use(express.json());

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    message: 'FarmLens API running' 
  });
});

// Mount analyze route
app.use('/api/analyze', analyzeRouter);
app.use('/api/weather', weatherRouter);
app.use('/api/auth', authRouter);
app.use('/api/chat', chatRouter);
app.use('/api/fields', fieldsRouter);
app.use('/api/insights', insightsRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/ai', aiRouter);

app.get('/api/scans', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const fieldId = typeof req.query.fieldId === 'string' && req.query.fieldId.trim()
      ? req.query.fieldId.trim()
      : undefined
    const limitRaw = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : NaN
    const limit = !isNaN(limitRaw) && limitRaw > 0 ? limitRaw : undefined
    const scans = await getScans(req.user!.id, { fieldId, limit });
    res.json(scans);
  } catch (err) {
    console.error('Error fetching scans:', err);
    res.status(500).json({ error: 'Failed to fetch scan history' });
  }
});

// Serve React build in production
if (process.env.NODE_ENV === 'production') {
  const clientDist = process.env.CLIENT_DIST_PATH || path.join(__dirname, '../../client/dist');
  app.use(express.static(clientDist));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// Start server
const server = app.listen(PORT, async () => {
  console.log(`🚀 FarmLens AI server running on http://localhost:${PORT}`);
  console.log(`📡 API endpoints available at http://localhost:${PORT}/api`);

  if (!process.env.DATABASE_URL) {
    console.warn('⚠️  DATABASE_URL not set — skipping DB init. Set it in .env to enable database features.');
    return;
  }

  try {
    await initDB();
  } catch (err) {
    console.error('❌ Database init failed:', (err as Error).message);
    console.error('   Check that DATABASE_URL in .env is correct and the database is reachable.');
  }
});

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`❌ Port ${PORT} is already in use. Kill the existing process and retry.`);
    console.error(`   Run: Get-NetTCPConnection -LocalPort ${PORT} | Select OwningProcess | Stop-Process`);
    process.exit(1);
  }
  throw err;
});
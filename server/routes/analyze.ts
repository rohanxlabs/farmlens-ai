import express from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import sharp from 'sharp';
import { analyzeImage } from '../services/groq';
import { saveScan } from '../db';
import { refreshHealthScore } from '../services/fieldRepository';
import { applySafetyFilter } from '../services/aiSafetyFilter';
import type { AuthedRequest } from '../middleware/auth';
import { requireAuth } from '../middleware/auth';
import logger from '../services/logger';
import { getRateLimitStore } from '../services/rateLimitStore';

const rateLimitStore = getRateLimitStore();
const scanRequestLimit = process.env.NODE_ENV === 'test' ? 100 : 10;

// 10 scan requests per IP per 15 minutes (unauthenticated layer)
const analyzeRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: scanRequestLimit,
  standardHeaders: true,
  legacyHeaders: false,
  store: rateLimitStore,
  message: { error: 'Too many scan requests — please wait before trying again.' }
});

// 10 scan requests per authenticated user per 15 minutes (authenticated layer)
// Uses user ID from the verified JWT so NAT/shared-IP scenarios don't block others.
const analyzeUserRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: scanRequestLimit,
  standardHeaders: true,
  legacyHeaders: false,
  store: rateLimitStore,
  keyGenerator: (req) => (req as AuthedRequest).user?.id ?? req.ip ?? 'unknown',
  // User ID is not an IP address — disable the IPv6 IP-based validation warning
  validate: { xForwardedForHeader: false, keyGeneratorIpFallback: false },
  message: { error: 'Too many scan requests — please wait before trying again.' }
});

const router = express.Router();

// Allowed image MIME types
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

// Configure multer with memory storage and MIME type allowlist
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('INVALID_MIME_TYPE'));
    }
  }
});

// POST /api/analyze — requires authentication
router.post('/', analyzeRateLimit, requireAuth, analyzeUserRateLimit, upload.single('image'), async (req: AuthedRequest, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }

    // Resize and compress image before sending to AI (reduces payload ~80%)
    let processedBuffer: Buffer;
    try {
      processedBuffer = await sharp(req.file.buffer)
        .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 85 })
        .toBuffer();
    } catch {
      return res.status(400).json({ error: 'Invalid or corrupt image file' });
    }

    // Call OpenRouter service to analyze the image (always jpeg after processing)
    const analysis = await analyzeImage(processedBuffer, 'image/jpeg', req.user!.id);
    const result = applySafetyFilter(analysis, req.user!.id);

    // Try to save scan to DB (don't block response)
    // fieldId is optional — sent as a FormData text field alongside the image
    const fieldId = typeof req.body.fieldId === 'string' && req.body.fieldId.trim()
      ? req.body.fieldId.trim()
      : undefined
    if (result.disease.trim().toLowerCase() !== 'not a crop image') {
      try {
        await saveScan(req.user!.id, result, fieldId);
        logger.info({ userId: req.user!.id, fieldId }, 'Scan saved to database');
        // Auto-refresh field health score from real crop scan data after every scan
        if (fieldId) {
          refreshHealthScore(req.user!.id, fieldId).catch(err =>
            logger.error({ err, fieldId }, 'Failed to refresh field health score after scan')
          );
        }
      } catch (err) {
        logger.error({ err }, 'Failed to save scan');
      }
    }

    res.json(result);
  } catch (error: unknown) {
    const err = error as { message?: string; rateLimited?: boolean }
    // Handle Multer file type rejection
    if (err.message === 'INVALID_MIME_TYPE') {
      return res.status(400).json({ error: 'Only JPEG, PNG, WebP, or GIF images are accepted' });
    }
    // All free vision models were rate-limited
    if (err.rateLimited) {
      return res.status(503).json({ error: err.message });
    }
    logger.error({ err: error }, 'Error analyzing image');
    res.status(500).json({ error: 'Failed to analyze image' });
  }
});

// Catch multer/busboy parse errors (e.g. missing multipart boundary, file too large)
// These are thrown synchronously by multer middleware before the route handler runs
// and bypass the try/catch inside the handler, so they need a dedicated error middleware.
router.use((err: { code?: string; message?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'File too large — maximum 10 MB allowed' });
  }
  if (err.message === 'INVALID_MIME_TYPE') {
    return res.status(400).json({ error: 'Only JPEG, PNG, WebP, or GIF images are accepted' });
  }
  // multer/busboy parse errors (malformed multipart, boundary not found, etc.)
  if (err.message && err.message.includes('Multipart')) {
    return res.status(400).json({ error: 'Invalid multipart request — include an image file' });
  }
  logger.error({ err }, 'Analyze route error');
  res.status(500).json({ error: 'Failed to analyze image' });
});

export default router;

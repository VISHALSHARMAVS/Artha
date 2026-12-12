import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Security } from './lib/security.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables if .env exists
try {
  process.loadEnvFile();
} catch {
  // .env is optional
}

import { router as apiRoutes } from './routes/index.js';
import { WhatsAppController } from './controllers/whatsapp.controller.js';
import { requestLogger } from './middleware/logger.js';
import { authMiddleware } from './middleware/auth.js';
import { errorHandler } from './middleware/error-handler.js';
import { securityHeaders } from './middleware/security-headers.js';
import { whatsappWebhookRateLimiter } from './middleware/rate-limit.js';
import { DatabaseService, getDb } from './database/db.js';
import { PostgresService } from './database/postgres.js';
import { runMigrations } from './database/migrations.js';
import { runSeed, seedSystemCategories } from './database/seed.js';

Security.assertConfiguration();

if (process.env.NODE_ENV === 'production' && !process.env.DATABASE_URL) {
  throw new Error('Set DATABASE_URL to the persistent PostgreSQL database before starting production.');
}

const app = express();
const PORT = process.env.PORT || 3001;

const defaultAllowedOrigins =
  process.env.NODE_ENV === 'production'
    ? ['https://artha-n39x.onrender.com']
    : ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:3000', 'http://localhost:3001'];

const configuredOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const allowedOrigins = new Set(configuredOrigins.length > 0 ? configuredOrigins : defaultAllowedOrigins);

// Global Middleware
app.set('trust proxy', 1);
app.use(securityHeaders);
app.use(cors({
  origin: (origin, callback) => {
    // Allow non-browser / same-origin requests without Origin header
    if (!origin || allowedOrigins.has(origin)) {
      callback(null, true);
      return;
    }
    callback(new Error('Not allowed by CORS policy'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'Idempotency-Key', 'X-Request-Id'],
}));
app.use(express.json({
  limit: '1mb',
  verify: (req, _res, body) => {
    (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(body);
  },
  type: (req) => {
    const expressReq = req as express.Request;
    return expressReq.path !== '/api/v1/statements/parse-pdf' && Boolean(expressReq.is('application/json'));
  },
}));
app.use('/api/v1/statements/parse-pdf', express.json({
  limit: '25mb',
  verify: (req, _res, body) => {
    (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(body);
  },
}));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(requestLogger);
app.use(authMiddleware);

// Health check endpoint
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'HEALTHY',
    service: 'Artha API Server',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// Readiness check endpoint (verifies live DB connectivity & pool status)
app.get('/api/ready', async (_req, res) => {
  try {
    const db = getDb();
    await db.queryOne('SELECT 1 as ok');
    res.json({
      status: 'READY',
      dialect: db.dialect,
      pool: db.dialect === 'postgres' ? PostgresService.getPoolMetrics() : null,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({
      status: 'UNAVAILABLE',
      error: err instanceof Error ? err.message : 'Database readiness check failed',
      timestamp: new Date().toISOString(),
    });
  }
});

// Mount modular API v1 router
app.use('/api/v1', apiRoutes);

// Root aliases for Meta WhatsApp Webhook configuration (supports both /webhooks/whatsapp and /api/v1/webhooks/whatsapp)
app.get('/webhooks/whatsapp', whatsappWebhookRateLimiter, WhatsAppController.verifyWebhook);
app.post('/webhooks/whatsapp', whatsappWebhookRateLimiter, WhatsAppController.handleWebhookMessage);
app.get('/whatsapp/test-connection', WhatsAppController.testConnection);

// Optional static frontend serving for unified single-service deployment
const candidateWebPaths = [
  path.resolve(__dirname, '../../web/dist'),
  path.resolve(process.cwd(), 'apps/web/dist'),
  path.resolve(process.cwd(), 'dist'),
];

for (const p of candidateWebPaths) {
  if (fs.existsSync(p) && fs.existsSync(path.join(p, 'index.html'))) {
    app.use(express.static(p));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/webhooks')) return next();
      res.sendFile(path.join(p, 'index.html'));
    });
    break;
  }
}

// Centralized Error Handling
app.use(errorHandler);

export async function initializeDatabase(): Promise<void> {
  await DatabaseService.ensureInitialized();
  await runMigrations();
  await seedSystemCategories();

  const db = getDb();
  const userCheck = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM users');
  const count = Number(userCheck?.cnt ?? 0);
  if (count === 0 && !process.env.DATABASE_URL && process.env.NODE_ENV !== 'production') {
    console.log('⚡ Initializing local demo data...');
    await runSeed();
  } else if (count === 0) {
    console.info('Production database is empty; demo financial records were not seeded.');
  }
}

const isTest = process.env.NODE_ENV === 'test' || process.argv.some((arg) => arg.includes('test'));
if (!isTest) {
  initializeDatabase()
    .then(() => {
      const server = app.listen(PORT, () => {
        console.log(`🏛️ Artha Financial API running at http://localhost:${PORT}`);
        console.log(`📊 Health check: http://localhost:${PORT}/api/health`);
        console.log(`💼 API v1 base: http://localhost:${PORT}/api/v1`);
      });

      const replyTimer = setInterval(() => {
        void WhatsAppController.drainReplies().catch(() => console.error('WhatsApp reply outbox drain failed'));
      }, 15_000);
      replyTimer.unref();
      void WhatsAppController.drainReplies().catch(() => console.error('WhatsApp reply outbox startup drain failed'));

      const shutdown = async (signal: string) => {
        clearInterval(replyTimer);
        console.log(`Received ${signal}; shutting down gracefully...`);
        server.close(async () => {
          await DatabaseService.close();
          process.exit(0);
        });
      };

      process.on('SIGTERM', () => void shutdown('SIGTERM'));
      process.on('SIGINT', () => void shutdown('SIGINT'));
    })
    .catch((err) => {
      console.error('Error initializing database state:', err);
      process.exit(1);
    });
}

export default app;

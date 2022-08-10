import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PGlite } from '@electric-sql/pglite';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { buildRestockCsv } from '../engine/csvSanitizer.js';
import {
  ensureNativeC17KernelCompiled,
  runNativeC17FifoAnalytics,
  type NativeSkuAnalytics,
} from '../engine/nativeFifoBridge.js';
import { CreateSkuSchema, RecordMovementSchema } from '../shared/contracts.js';
import { createStockSnapDb } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function hashPayload(val: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(val)).digest('hex');
}

export async function createApp(options: {
  seed?: boolean;
  rateLimitMax?: number;
} = {}): Promise<{ app: Express; db: PGlite }> {
  ensureNativeC17KernelCompiled();
  const db = await createStockSnapDb(options.seed ?? true);
  const app = express();

  const rateLimitMax = options.rateLimitMax ?? 120;
  const ipBuckets = new Map<string, { count: number; resetAt: number }>();

  app.disable('x-powered-by');

  app.use((req: Request, res: Response, next: NextFunction) => {
    const correlationId = `corr_${crypto.randomBytes(6).toString('hex')}`;
    (req as Request & { correlationId: string }).correlationId = correlationId;
    res.setHeader('X-Correlation-Id', correlationId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline';"
    );
    next();
  });

  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const correlationId = (req as Request & { correlationId: string }).correlationId;
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const bucket = ipBuckets.get(ip);
    if (!bucket || now >= bucket.resetAt) {
      ipBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > rateLimitMax) {
      res.setHeader('Retry-After', '60');
      res.status(429).json({ error: 'RATE_LIMITED', correlationId });
      return;
    }
    next();
  });

  app.use(
    express.json({
      limit: '24kb',
      verify: (_req, _res, buf) => {
        const raw = buf.toString('utf8');
        if (
          raw.includes('"__proto__"') ||
          raw.includes('"constructor"') ||
          raw.includes('"prototype"')
        ) {
          const err = new Error('DANGEROUS_JSON_KEY') as Error & { status?: number };
          err.status = 400;
          throw err;
        }
      },
    })
  );

  async function withIdempotency(
    req: Request,
    res: Response,
    parsedBody: unknown,
    handler: () => Promise<{ status: number; body: Record<string, unknown> }>
  ): Promise<void> {
    const correlationId = (req as Request & { correlationId: string }).correlationId;
    const key = req.header('Idempotency-Key')?.trim() ?? '';
    if (!/^[a-zA-Z0-9_-]{16,128}$/.test(key)) {
      res.status(400).json({ error: 'MISSING_IDEMPOTENCY_KEY', correlationId });
      return;
    }

    const reqHash = hashPayload(parsedBody);
    const existing = await db.query<{
      request_hash: string;
      response_json: string;
    }>(
      `SELECT request_hash, response_json FROM idempotency_ledger WHERE idempotency_key = $1`,
      [key]
    );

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

    if (existing.rows[0]) {
      if (existing.rows[0].request_hash !== reqHash) {
        res.status(422).json({ error: 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH', correlationId });
        return;
      }
      const cached = JSON.parse(existing.rows[0].response_json) as Record<string, unknown>;
      res.status(200).json({ ...cached, replayed: true });
      return;
    }

    const out = await handler();
    if (out.status >= 200 && out.status < 300) {
      await db.query(
        `INSERT INTO idempotency_ledger (idempotency_key, request_hash, status_code, response_json)
         VALUES ($1, $2, $3, $4)`,
        [key, reqHash, out.status, JSON.stringify(out.body)]
      );
    }
    res.status(out.status).json(out.body);
  }

  async function computeCatalogSnapshot() {
    const skuRes = await db.query<{
      id: string;
      sku_code: string;
      name: string;
      unit_label: string;
      reorder_threshold: string;
      lead_time_days: number;
      order_fixed_cost_rwf: string;
      holding_cost_bps: number;
      default_cost_rwf: string;
      selling_price_rwf: string;
      supplier_name: string;
      on_hand_units: string;
    }>(`SELECT * FROM skus ORDER BY sku_code ASC`);

    const movRes = await db.query<{
      id: string;
      sku_id: string;
      reason_code: string;
      signed_qty: string;
      unit_cost_rwf: string;
      unit_revenue_rwf: string;
      expiry_days_remaining: number;
      notes: string;
      created_at: string;
    }>(`SELECT * FROM stock_movements ORDER BY created_at ASC, id ASC`);

    const c17Out = await runNativeC17FifoAnalytics({
      skus: skuRes.rows.map((s) => ({
        skuId: s.id,
        reorderThreshold: Number(s.reorder_threshold),
        leadTimeDays: s.lead_time_days,
        orderFixedCostRwf: Number(s.order_fixed_cost_rwf),
        holdingCostBps: s.holding_cost_bps,
        defaultCostRwf: Number(s.default_cost_rwf),
        observedDays: 14,
      })),
      movements: movRes.rows.map((m) => ({
        skuId: m.sku_id,
        signedQty: Number(m.signed_qty),
        unitCostRwf: Number(m.unit_cost_rwf),
        unitRevenueRwf: Number(m.unit_revenue_rwf),
        expiryDaysRemaining: m.expiry_days_remaining,
        isSale: m.reason_code === 'SALE',
      })),
    });

    const analyticsBySku = new Map<string, NativeSkuAnalytics>(
      c17Out.items.map((item) => [item.skuId, item])
    );

    const catalog = skuRes.rows.map((s) => {
      const a = analyticsBySku.get(s.id);
      return {
        id: s.id,
        skuCode: s.sku_code,
        name: s.name,
        unitLabel: s.unit_label,
        supplierName: s.supplier_name,
        reorderThreshold: Number(s.reorder_threshold),
        leadTimeDays: s.lead_time_days,
        defaultCostRwf: Number(s.default_cost_rwf),
        sellingPriceRwf: Number(s.selling_price_rwf),
        onHandUnits: Number(s.on_hand_units),
        fifoValuationRwf: a?.fifoValuationRwf ?? 0,
        realizedCogsRwf: a?.realizedCogsRwf ?? 0,
        grossProfitRwf: a?.grossProfitRwf ?? 0,
        nearExpiryUnits: a?.nearExpiryUnits ?? 0,
        statisticalRopUnits: a?.statisticalRopUnits ?? Number(s.reorder_threshold),
        eoqUnits: a?.eoqUnits ?? 1,
        recommendedOrderUnits: a?.recommendedOrderUnits ?? 0,
        estimatedRestockCostRwf: a?.estimatedRestockCostRwf ?? 0,
        status: a?.status ?? 'HEALTHY',
      };
    });

    return {
      engine: c17Out.engine,
      catalog,
      recentMovements: movRes.rows
        .slice(-25)
        .reverse()
        .map((m) => ({
          id: m.id,
          skuId: m.sku_id,
          reasonCode: m.reason_code,
          signedQty: Number(m.signed_qty),
          unitCostRwf: Number(m.unit_cost_rwf),
          notes: m.notes,
          createdAt: m.created_at,
        })),
    };
  }

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'stocksnap',
      polyglotRuntime: 'typescript+postgresql+iso-c17',
    });
  });

  app.get('/api/catalog', async (_req: Request, res: Response) => {
    const snap = await computeCatalogSnapshot();
    const totalValuationRwf = snap.catalog.reduce((acc, s) => acc + s.fifoValuationRwf, 0);
    const totalGrossProfitRwf = snap.catalog.reduce((acc, s) => acc + s.grossProfitRwf, 0);
    const totalRestockCostRwf = snap.catalog.reduce((acc, s) => acc + s.estimatedRestockCostRwf, 0);

    res.json({
      engine: snap.engine,
      summary: {
        totalValuationRwf,
        totalGrossProfitRwf,
        totalRestockCostRwf,
        skuCount: snap.catalog.length,
      },
      catalog: snap.catalog,
      recentMovements: snap.recentMovements,
    });
  });

  app.post('/api/skus', async (req: Request, res: Response) => {
    const correlationId = (req as Request & { correlationId: string }).correlationId;
    const parsed = CreateSkuSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'VALIDATION_FAILED',
        issues: parsed.error.issues.map((i) => i.message),
        correlationId,
      });
      return;
    }

    await withIdempotency(req, res, parsed.data, async () => {
      const id = `sku_${crypto.randomBytes(5).toString('hex')}`;
      try {
        await db.query(
          `INSERT INTO skus (
            id, sku_code, name, unit_label, reorder_threshold,
            lead_time_days, default_cost_rwf, selling_price_rwf, supplier_name
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [
            id,
            parsed.data.skuCode,
            parsed.data.name,
            parsed.data.unitLabel,
            parsed.data.reorderThreshold,
            parsed.data.leadTimeDays,
            parsed.data.defaultCostRwf,
            parsed.data.sellingPriceRwf,
            parsed.data.supplierName,
          ]
        );
        return { status: 201, body: { skuId: id, correlationId } };
      } catch {
        return { status: 409, body: { error: 'DUPLICATE_SKU_CODE', correlationId } };
      }
    });
  });

  app.post('/api/movements', async (req: Request, res: Response) => {
    const correlationId = (req as Request & { correlationId: string }).correlationId;
    const parsed = RecordMovementSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_FAILED', correlationId });
      return;
    }

    await withIdempotency(req, res, parsed.data, async () => {
      const skuCheck = await db.query<{
        id: string;
        default_cost_rwf: string;
        selling_price_rwf: string;
      }>(`SELECT id, default_cost_rwf::text, selling_price_rwf::text FROM skus WHERE id = $1`, [
        parsed.data.skuId,
      ]);

      const sku = skuCheck.rows[0];
      if (!sku) {
        return { status: 404, body: { error: 'SKU_NOT_FOUND', correlationId } };
      }

      const signedQty =
        parsed.data.reasonCode === 'RESTOCK' ? parsed.data.quantity : -parsed.data.quantity;
      const unitCost = parsed.data.unitCostRwf ?? Number(sku.default_cost_rwf);
      const unitRev = parsed.data.reasonCode === 'SALE' ? Number(sku.selling_price_rwf) : 0;
      const movId = `mov_${crypto.randomBytes(6).toString('hex')}`;

      try {
        await db.query(
          `INSERT INTO stock_movements (
            id, sku_id, reason_code, signed_qty, unit_cost_rwf,
            unit_revenue_rwf, expiry_days_remaining, notes
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            movId,
            parsed.data.skuId,
            parsed.data.reasonCode,
            signedQty,
            unitCost,
            unitRev,
            parsed.data.expiryDaysRemaining,
            parsed.data.notes,
          ]
        );

        const updatedSku = await db.query<{ on_hand_units: string }>(
          `SELECT on_hand_units::text FROM skus WHERE id = $1`,
          [parsed.data.skuId]
        );

        return {
          status: 201,
          body: {
            movementId: movId,
            skuId: parsed.data.skuId,
            signedQty,
            onHandUnits: Number(updatedSku.rows[0]?.on_hand_units ?? 0),
            correlationId,
          },
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('ERR_NEGATIVE_STOCK_DB_CONSTRAINT') || msg.includes('23514')) {
          return {
            status: 409,
            body: {
              error: 'ERR_NEGATIVE_STOCK_FORBIDDEN',
              message: 'PostgreSQL constraint rejected stock depletion below zero units.',
              correlationId,
            },
          };
        }
        return { status: 400, body: { error: 'MOVEMENT_REJECTED', correlationId } };
      }
    });
  });

  app.get('/api/restock-list', async (req: Request, res: Response) => {
    const snap = await computeCatalogSnapshot();
    const needed = snap.catalog
      .filter((c) => c.recommendedOrderUnits > 0)
      .map((c) => ({
        skuCode: c.skuCode,
        name: c.name,
        supplierName: c.supplierName,
        unitLabel: c.unitLabel,
        onHandUnits: c.onHandUnits,
        statisticalRopUnits: c.statisticalRopUnits,
        recommendedOrderUnits: c.recommendedOrderUnits,
        unitCostRwf: c.defaultCostRwf,
        estimatedRestockCostRwf: c.estimatedRestockCostRwf,
        status: c.status,
      }));

    if (req.query.format === 'csv') {
      const csv = buildRestockCsv(needed);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="stocksnap-daily-restock-list.csv"'
      );
      res.send(csv);
      return;
    }

    res.json({ items: needed, count: needed.length });
  });

  const publicDir = path.resolve(__dirname, '../../public');
  app.use(express.static(publicDir));

  app.use(
    (err: Error & { status?: number; type?: string }, req: Request, res: Response, _next: NextFunction) => {
      const correlationId =
        (req as Request & { correlationId?: string }).correlationId ?? 'corr_unknown';
      if (err.type === 'entity.too.large' || err.status === 413) {
        res.status(413).json({ error: 'PAYLOAD_TOO_LARGE', correlationId });
        return;
      }
      res.status(400).json({ error: 'MALFORMED_REQUEST', correlationId });
    }
  );

  return { app, db };
}

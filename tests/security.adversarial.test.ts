import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.js';

describe('StockSnap Adversarial Security, C17 Analytics & CSV Injection Suite', () => {
  it('neutralizes spreadsheet formula injection (=CMD|...) in one-click CSV restock export', async () => {
    const { app } = await createApp({ seed: true });

    // Create a SKU with zero stock (so it needs restocking) and formula-injection strings in name & supplier
    const createRes = await request(app)
      .post('/api/skus')
      .set('Idempotency-Key', 'ss-csv-inj-sku-0001')
      .send({
        skuCode: 'INJ-TEST-01',
        name: '=HYPERLINK("http://evil.test","Steal")',
        unitLabel: 'box',
        reorderThreshold: 10,
        leadTimeDays: 3,
        defaultCostRwf: 1200,
        sellingPriceRwf: 1500,
        supplierName: '+SUM(1,1)*cmd|\' /C calc\'!A0',
      });
    expect(createRes.status).toBe(201);

    const csvRes = await request(app).get('/api/restock-list?format=csv');
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    // Leading '=' and '+' MUST be neutralized with a leading single quote inside RFC-4180 quotes
    expect(csvRes.text).toContain('"\'=HYPERLINK(""http://evil.test"",""Steal"")"');
    expect(csvRes.text).toContain('"\'+SUM(1,1)');
  });

  it('returns 409 on over-depletion, enforces Idempotency-Key SHA-256 locks, and blocks prototype pollution', async () => {
    const { app } = await createApp({ seed: true });

    // Cooking oil (sku_oil_03) starts at 0 units -> selling 1 unit MUST return 409
    const negAttempt = await request(app)
      .post('/api/movements')
      .set('Idempotency-Key', 'ss-neg-stock-attempt-0001')
      .send({
        skuId: 'sku_oil_03',
        reasonCode: 'SALE',
        quantity: 1,
      });
    expect(negAttempt.status).toBe(409);
    expect(negAttempt.body.error).toBe('ERR_NEGATIVE_STOCK_FORBIDDEN');

    // Valid restock + idempotent replay + 422 payload mismatch
    const key = 'ss-restock-idem-0002';
    const r1 = await request(app)
      .post('/api/movements')
      .set('Idempotency-Key', key)
      .send({
        skuId: 'sku_oil_03',
        reasonCode: 'RESTOCK',
        quantity: 12,
        unitCostRwf: 9900,
      });
    expect(r1.status).toBe(201);
    expect(r1.body.onHandUnits).toBe(12);

    const r2 = await request(app)
      .post('/api/movements')
      .set('Idempotency-Key', key)
      .send({
        skuId: 'sku_oil_03',
        reasonCode: 'RESTOCK',
        quantity: 12,
        unitCostRwf: 9900,
      });
    expect(r2.status).toBe(200);
    expect(r2.body.replayed).toBe(true);

    const mismatch = await request(app)
      .post('/api/movements')
      .set('Idempotency-Key', key)
      .send({
        skuId: 'sku_oil_03',
        reasonCode: 'RESTOCK',
        quantity: 99,
        unitCostRwf: 9900,
      });
    expect(mismatch.status).toBe(422);

    // Prototype pollution blocked with 400
    const polluted = await request(app)
      .post('/api/movements')
      .set('Content-Type', 'application/json')
      .set('Idempotency-Key', 'ss-proto-pollute-0003')
      .send('{"skuId":"sku_oil_03","reasonCode":"SALE","quantity":1,"__proto__":{"x":1}}');
    expect(polluted.status).toBe(400);
  });
});

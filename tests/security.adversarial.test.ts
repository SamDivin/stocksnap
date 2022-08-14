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

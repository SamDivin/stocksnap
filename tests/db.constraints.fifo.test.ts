import { describe, expect, it } from 'vitest';
import { createStockSnapDb } from '../src/server/db.js';

describe('StockSnap PostgreSQL Non-Negative Inventory & Append-Only Trigger Proofs', () => {
  it('prevents negative stock balances directly at the PostgreSQL database constraint & trigger level', async () => {
    const db = await createStockSnapDb(false);

    await db.query(`
      INSERT INTO skus (
        id, sku_code, name, unit_label, reorder_threshold,
        default_cost_rwf, selling_price_rwf, supplier_name
      ) VALUES ('sku_sugar', 'SUG-1KG', 'Kabuye Sugar 1kg', 'pack', 5, 1400, 1700, 'Kabuye Depot')
    `);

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

    // Restock 10 units -> trigger updates on_hand_units = 10
    await db.query(`
      INSERT INTO stock_movements (id, sku_id, reason_code, signed_qty, unit_cost_rwf)
      VALUES ('m1', 'sku_sugar', 'RESTOCK', 10, 1400)
    `);

    // Sell 6 units -> trigger updates on_hand_units = 4
    await db.query(`
      INSERT INTO stock_movements (id, sku_id, reason_code, signed_qty, unit_cost_rwf, unit_revenue_rwf)
      VALUES ('m2', 'sku_sugar', 'SALE', -6, 1400, 1700)
    `);


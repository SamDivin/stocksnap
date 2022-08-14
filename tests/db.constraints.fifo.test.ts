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

    // Attempt to record spoilage of 5 units (4 - 5 = -1 < 0) -> MUST throw DB constraint error & keep balance at 4!
    await expect(
      db.query(`
        INSERT INTO stock_movements (id, sku_id, reason_code, signed_qty, unit_cost_rwf)
        VALUES ('m3_illegal', 'sku_sugar', 'SPOILAGE', -5, 1400)
      `)
    ).rejects.toThrow(/ERR_NEGATIVE_STOCK_DB_CONSTRAINT/);

    const balRes = await db.query<{ on_hand_units: string }>(
      `SELECT on_hand_units::text FROM skus WHERE id = 'sku_sugar'`
    );
    expect(Number(balRes.rows[0]?.on_hand_units)).toBe(4);
  });

  it('forbids UPDATE and DELETE on stock_movements via PostgreSQL trigger', async () => {
    const db = await createStockSnapDb(true);

    await expect(
      db.query(`UPDATE stock_movements SET signed_qty = 999 WHERE id = 'mov_01'`)
    ).rejects.toThrow(/ERR_APPEND_ONLY_VIOLATION/);

    await expect(
      db.query(`DELETE FROM stock_movements WHERE id = 'mov_01'`)
    ).rejects.toThrow(/ERR_APPEND_ONLY_VIOLATION/);
  });
});

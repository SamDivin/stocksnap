import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function createStockSnapDb(seed = true): Promise<PGlite> {
  const db = new PGlite();
  const ddl = fs.readFileSync(path.resolve(__dirname, '../../db/schema.sql'), 'utf8');
  await db.exec(ddl);

  if (seed) {
    await db.query(`
      INSERT INTO skus (
        id, sku_code, name, unit_label, reorder_threshold,
        lead_time_days, order_fixed_cost_rwf, holding_cost_bps,
        default_cost_rwf, selling_price_rwf, supplier_name
      ) VALUES
        ('sku_milk_01', 'INY-MILK-500', 'Inyange UHT Milk 500mL', 'pack', 18, 2, 2000, 2200, 620, 800, 'Inyange Nyarutarama Depot'),
        ('sku_flour_02', 'AZM-FLR-2KG', 'Azam Home Baking Flour 2kg', 'bag', 12, 3, 3000, 1600, 2450, 2900, 'Nyabugogo Grain Wholesalers'),
        ('sku_oil_03', 'SUN-OIL-5L', 'Refined Cooking Oil 5L Jerrycan', 'jerrycan', 8, 4, 3500, 1500, 9800, 11500, 'Kigali Oils & Soap Co.'),
        ('sku_soso_04', 'SOS-POR-1KG', 'Sosoma Fortified Flour 1kg', 'pack', 10, 2, 1800, 2000, 1350, 1700, 'Sosoma Industries Ltd')
    `);

    // Multi-lot FIFO history: triggers automatically maintain skus.on_hand_units
    const seedMovements: Array<
      [string, string, string, number, number, number, number, string]
    > = [
      // Milk: Lot 1 @ 600 (10d to expiry), Lot 2 @ 640 (45d), sold 22 -> 8 left (<= ROP -> REORDER_NOW)
      ['mov_01', 'sku_milk_01', 'RESTOCK', 15, 600, 0, 10, 'Batch A'],
      ['mov_02', 'sku_milk_01', 'RESTOCK', 15, 640, 0, 45, 'Batch B'],
      ['mov_03', 'sku_milk_01', 'SALE', -22, 600, 800, 45, 'Walk-in retail sales'],

      // Flour: Restocked 25 @ 2400, 15 @ 2500, sold 14 -> 26 left (HEALTHY)
      ['mov_04', 'sku_flour_02', 'RESTOCK', 25, 2400, 0, 180, 'Opening stock'],
      ['mov_05', 'sku_flour_02', 'RESTOCK', 15, 2500, 0, 200, 'Mid-month restock'],
      ['mov_06', 'sku_flour_02', 'SALE', -14, 2400, 2900, 180, 'Weekly flour sales'],

      // Cooking oil: Restocked 10 @ 9800, sold 9, 1 damaged -> 0 left (CRITICAL_STOCKOUT)
      ['mov_07', 'sku_oil_03', 'RESTOCK', 10, 9800, 0, 300, 'Initial batch'],
      ['mov_08', 'sku_oil_03', 'SALE', -9, 9800, 11500, 300, 'Retail demand'],
      ['mov_09', 'sku_oil_03', 'DAMAGE', -1, 9800, 0, 300, 'Cracked cap leakage'],

      // Sosoma: Restocked 24 @ 1350 with 9 days until expiry -> NEAR_EXPIRY_RISK
      ['mov_10', 'sku_soso_04', 'RESTOCK', 24, 1350, 0, 9, 'Short-dated promo batch'],
      ['mov_11', 'sku_soso_04', 'SALE', -4, 1350, 1700, 9, 'Morning sales'],
    ];

    for (const m of seedMovements) {
      await db.query(
        `INSERT INTO stock_movements (
          id, sku_id, reason_code, signed_qty, unit_cost_rwf,
          unit_revenue_rwf, expiry_days_remaining, notes
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        m
      );
    }
  }

  return db;
}

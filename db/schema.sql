-- StockSnap PostgreSQL 16 Schema (Database-Enforced Non-Negative Inventory + Append-Only Movements)

CREATE TABLE IF NOT EXISTS skus (
  id TEXT PRIMARY KEY,
  sku_code TEXT NOT NULL UNIQUE CHECK (char_length(sku_code) BETWEEN 3 AND 32),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  unit_label TEXT NOT NULL CHECK (char_length(unit_label) BETWEEN 1 AND 24),
  reorder_threshold BIGINT NOT NULL CHECK (reorder_threshold >= 0 AND reorder_threshold <= 1000000),
  lead_time_days INTEGER NOT NULL DEFAULT 2 CHECK (lead_time_days BETWEEN 1 AND 90),
  order_fixed_cost_rwf BIGINT NOT NULL DEFAULT 2500 CHECK (order_fixed_cost_rwf >= 0),
  holding_cost_bps INTEGER NOT NULL DEFAULT 1800 CHECK (holding_cost_bps BETWEEN 100 AND 10000),
  default_cost_rwf BIGINT NOT NULL CHECK (default_cost_rwf > 0),
  selling_price_rwf BIGINT NOT NULL CHECK (selling_price_rwf > 0),
  supplier_name TEXT NOT NULL CHECK (char_length(supplier_name) BETWEEN 2 AND 80),
  on_hand_units BIGINT NOT NULL DEFAULT 0 CHECK (on_hand_units >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id TEXT PRIMARY KEY,
  sku_id TEXT NOT NULL REFERENCES skus(id),
  reason_code TEXT NOT NULL CHECK (reason_code IN ('RESTOCK', 'SALE', 'SPOILAGE', 'DAMAGE', 'AUDIT_REVERSAL')),
  signed_qty BIGINT NOT NULL CHECK (
    (reason_code = 'RESTOCK' AND signed_qty > 0) OR
    (reason_code IN ('SALE', 'SPOILAGE', 'DAMAGE') AND signed_qty < 0) OR
    (reason_code = 'AUDIT_REVERSAL' AND signed_qty <> 0)
  ),
  unit_cost_rwf BIGINT NOT NULL CHECK (unit_cost_rwf >= 0),
  unit_revenue_rwf BIGINT NOT NULL DEFAULT 0 CHECK (unit_revenue_rwf >= 0),
  expiry_days_remaining INTEGER NOT NULL DEFAULT 180 CHECK (expiry_days_remaining BETWEEN 0 AND 3650),
  reverses_movement_id TEXT UNIQUE REFERENCES stock_movements(id),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS idempotency_ledger (
  idempotency_key TEXT PRIMARY KEY,
  request_hash TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  response_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. Atomic Stock Balance Maintenance & Non-Negative Stock Enforcement
CREATE OR REPLACE FUNCTION apply_stock_movement_to_sku()
RETURNS TRIGGER AS $$
DECLARE
  next_balance BIGINT;
BEGIN
  UPDATE skus
    SET on_hand_units = on_hand_units + NEW.signed_qty,
        updated_at = NOW()
    WHERE id = NEW.sku_id
    RETURNING on_hand_units INTO next_balance;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ERR_SKU_NOT_FOUND: %', NEW.sku_id USING ERRCODE = 'P0002';
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN check_violation THEN
    RAISE EXCEPTION 'ERR_NEGATIVE_STOCK_DB_CONSTRAINT: movement of % units would push SKU % below zero.', NEW.signed_qty, NEW.sku_id
      USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_apply_stock_movement ON stock_movements;
CREATE TRIGGER trg_apply_stock_movement
  AFTER INSERT ON stock_movements
  FOR EACH ROW EXECUTE FUNCTION apply_stock_movement_to_sku();

-- 2. Append-Only Immutability on stock_movements
CREATE OR REPLACE FUNCTION forbid_stock_movement_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'ERR_APPEND_ONLY_VIOLATION: stock_movements rows cannot be updated or deleted; record an AUDIT_REVERSAL movement.'
    USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_immutable_stock_movements ON stock_movements;
CREATE TRIGGER trg_immutable_stock_movements
  BEFORE UPDATE OR DELETE ON stock_movements
  FOR EACH ROW EXECUTE FUNCTION forbid_stock_movement_mutation();

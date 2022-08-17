# Architecture Decision Records — StockSnap (Month 08 · Aug 2022)

## ADR-001: Database-Enforced Non-Negative Inventory (`CHECK (on_hand_units >= 0)` + PL/pgSQL Trigger)
- **Context**: Application-level read-then-write stock checks (`if (stock >= qty) update(...)`) suffer from TOCTOU race conditions under concurrent cashier sales, leading to negative inventory balances.
- **Decision**: Enforce `CHECK (on_hand_units >= 0)` directly on `skus.on_hand_units` in PostgreSQL, updated atomically inside an `AFTER INSERT ON stock_movements` PL/pgSQL trigger (`apply_stock_movement_to_sku`). Any depletion exceeding available stock raises `SQLSTATE 23514` (`ERR_NEGATIVE_STOCK_DB_CONSTRAINT`) and aborts the transaction.


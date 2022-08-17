# Threat Model — StockSnap (Month 08 · Aug 2022)

| Threat ID | Attack Vector | Mitigation Enforced | Automated Proof |
|---|---|---|---|
| **TM-01** | Concurrent or oversized stock-out pushing SKU balance negative | PostgreSQL `CHECK (on_hand_units >= 0)` + atomic `AFTER INSERT` trigger rolling back `ERR_NEGATIVE_STOCK_DB_CONSTRAINT` (`HTTP 409`) | `tests/db.constraints.fifo.test.ts` |
| **TM-02** | Silent deletion/tampering of theft or spoilage records in `stock_movements` | `BEFORE UPDATE OR DELETE` trigger `trg_immutable_stock_movements` raising `ERR_APPEND_ONLY_VIOLATION` | `tests/db.constraints.fifo.test.ts` |

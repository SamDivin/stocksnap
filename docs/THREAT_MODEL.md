# Threat Model — StockSnap (Month 08 · Aug 2022)

| Threat ID | Attack Vector | Mitigation Enforced | Automated Proof |
|---|---|---|---|
| **TM-01** | Concurrent or oversized stock-out pushing SKU balance negative | PostgreSQL `CHECK (on_hand_units >= 0)` + atomic `AFTER INSERT` trigger rolling back `ERR_NEGATIVE_STOCK_DB_CONSTRAINT` (`HTTP 409`) | `tests/db.constraints.fifo.test.ts` |
| **TM-02** | Silent deletion/tampering of theft or spoilage records in `stock_movements` | `BEFORE UPDATE OR DELETE` trigger `trg_immutable_stock_movements` raising `ERR_APPEND_ONLY_VIOLATION` | `tests/db.constraints.fifo.test.ts` |
| **TM-03** | Spreadsheet formula injection (`=CMD|' /C calc'!A0`) in exported CSV restock list | RFC-4180 + OWASP CSV formula neutralization (`'=...`) on all exported text columns | `tests/security.adversarial.test.ts` |
| **TM-04** | Buffer overflow or integer overflow in C17 native inventory kernel | Fixed-bound `fgets` parsing, capped lot ring capacity, `int64_t` arithmetic, `shell: false` execution, `-Wall -Wextra -Werror` | `native/test_fifo_eoq.c` & `tests/security.adversarial.test.ts` |
| **TM-05** | Duplicate stock deduction on mobile retry | Required `Idempotency-Key` + SHA-256 payload digest in `idempotency_ledger` (`422` on mismatch) | `tests/security.adversarial.test.ts` |

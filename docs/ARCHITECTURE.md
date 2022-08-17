# Architecture Decision Records — StockSnap (Month 08 · Aug 2022)

## ADR-001: Database-Enforced Non-Negative Inventory (`CHECK (on_hand_units >= 0)` + PL/pgSQL Trigger)
- **Context**: Application-level read-then-write stock checks (`if (stock >= qty) update(...)`) suffer from TOCTOU race conditions under concurrent cashier sales, leading to negative inventory balances.
- **Decision**: Enforce `CHECK (on_hand_units >= 0)` directly on `skus.on_hand_units` in PostgreSQL, updated atomically inside an `AFTER INSERT ON stock_movements` PL/pgSQL trigger (`apply_stock_movement_to_sku`). Any depletion exceeding available stock raises `SQLSTATE 23514` (`ERR_NEGATIVE_STOCK_DB_CONSTRAINT`) and aborts the transaction.

## ADR-002: Compiled ISO C17 Native FIFO Lot Costing & EOQ Restock Kernel
- **Context**: Micro-retailers face wholesale cost inflation across restock batches and spoilage on perishables (milk, flour, cooking oil). Calculating exact First-In-First-Out (`FIFO`) Cost of Goods Sold (`COGS`), near-expiry lot exposure, and statistical **Economic Order Quantity (`EOQ`)** + **95%-service-level Safety Stock** across thousands of movements benefits from deterministic 64-bit systems code.
- **Decision**: Implement `native/fifo_eoq_kernel.c` in strict **ISO C17** (`gcc -O3 -std=c17 -Wall -Wextra -Werror -pedantic`), using `int64_t` integer RWF lot queues and bounded line parsing over `stdin`/`stdout` with zero third-party C dependencies.

## ADR-003: CSV Formula-Injection-Safe One-Click Restock Exporter
- **Context**: Shopkeepers open exported daily shopping lists in Excel/LibreOffice; attacker-controlled SKU/supplier strings starting with `=`, `+`, `-`, `@`, `\t`, or `\r` could trigger spreadsheet DDE/formula execution.
- **Decision**: Prefix dangerous leading characters with a single quote (`'`) and apply RFC-4180 double-quote escaping on every CSV cell.

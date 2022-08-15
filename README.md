# StockSnap — Micro-Retail Inventory & ISO C17 FIFO/EOQ Restock Engine

> **Engineering Progression Manual (2022–2025)** · Month 08 (August 2022)  
> **Languages & Runtimes**: ISO C17 (`gcc -O3 -std=c17 -Wall -Wextra -Werror`) · PostgreSQL 16 PL/pgSQL + Prisma · TypeScript / React 18  
> **Core Invariants**: Database-Enforced Non-Negative Stock (`CHECK (on_hand_units >= 0)`) · Native C17 `int64_t` FIFO Lot Depletion & 95%-Service-Level `EOQ` Optimizer · CSV Formula-Injection-Safe Shopping List Export

## 1. Societal Problem Solved
Neighborhood shopkeepers lose daily revenue and customer trust when fast-moving staples run out unexpectedly or when short-dated lots expire behind newer stock.

**StockSnap** enforces non-negative inventory directly inside PostgreSQL triggers, executes an **ISO C17 native FIFO lot valuation & Economic Order Quantity (`EOQ`) engine**, and exports daily supplier shopping lists in one click.

## 2. Quick Start & Polyglot Verification

```bash
npm install
npm run build     # Compiles ISO C17 kernel (make -C native all) + bundles React UI
npm run typecheck
npm test          # Runs C17 native self-test binary + Vitest PostgreSQL & CSV security suites
npm start         # Listens on http://0.0.0.0:4008
```

### Run C17 & Security Proofs Directly
```bash
make -C native test
npx vitest run tests/db.constraints.fifo.test.ts tests/security.adversarial.test.ts
```

## 3. Known Trade-Offs
- **Single-Location vs Multi-Branch Warehouse Transfers**: Month 08 models a single retail shop with FIFO batch tracking; inter-warehouse stock reservation arrives in Year 2023 (`CartBridge`).

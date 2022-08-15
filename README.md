# StockSnap — Micro-Retail Inventory & ISO C17 FIFO/EOQ Restock Engine

> **Engineering Progression Manual (2022–2025)** · Month 08 (August 2022)  
> **Languages & Runtimes**: ISO C17 (`gcc -O3 -std=c17 -Wall -Wextra -Werror`) · PostgreSQL 16 PL/pgSQL + Prisma · TypeScript / React 18  
> **Core Invariants**: Database-Enforced Non-Negative Stock (`CHECK (on_hand_units >= 0)`) · Native C17 `int64_t` FIFO Lot Depletion & 95%-Service-Level `EOQ` Optimizer · CSV Formula-Injection-Safe Shopping List Export

## 1. Societal Problem Solved

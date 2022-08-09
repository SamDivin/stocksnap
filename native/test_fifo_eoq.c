#include "fifo_eoq_kernel.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

int main(void) {
    SkuLedgerState st;
    sku_state_init(&st, "sku_test_fifo", 10, 3, 2500, 2000, 1000, 14);

    /* Lot 1: 10 units @ 1,000 RWF; Lot 2: 10 units @ 1,200 RWF */
    assert(sku_apply_movement(&st, 10, 1000, 0, 12, 0) == 0);
    assert(sku_apply_movement(&st, 10, 1200, 0, 90, 0) == 0);

    /* Sell 14 units @ 1,500 RWF -> depletes all 10 of Lot 1 (10,000) + 4 of Lot 2 (4,800) = 14,800 COGS */
    assert(sku_apply_movement(&st, -14, 0, 1500, 90, 1) == 0);

    SkuAnalyticsResult res = sku_compute_analytics(&st);

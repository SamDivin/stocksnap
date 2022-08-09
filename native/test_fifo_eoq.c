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
    assert(res.on_hand_units == 6);
    assert(res.realized_cogs_rwf == 14800);
    assert(res.realized_revenue_rwf == 21000);
    assert(res.gross_profit_rwf == 6200);
    /* Remaining 6 units are from Lot 2 @ 1,200 RWF = 7,200 RWF valuation; Lot 1 (<=14d) was fully depleted! */
    assert(res.fifo_valuation_rwf == 7200);
    assert(res.near_expiry_units == 0);
    assert(strcmp(res.status, "REORDER_NOW") == 0);
    assert(res.recommended_order_units > 0);

    /* Attempting to deplete 7 units when only 6 remain MUST fail with -1 and leave balance untouched */
    assert(sku_apply_movement(&st, -7, 0, 1500, 90, 1) == -1);
    assert(st.on_hand_units == 6);

    printf("[C17 Kernel Self-Test] All FIFO lot depletion, COGS, EOQ, and negative-stock assertions passed.\n");
    return 0;
}

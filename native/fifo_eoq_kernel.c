#include "fifo_eoq_kernel.h"
#include <math.h>
#include <string.h>

void sku_state_init(
    SkuLedgerState *st,
    const char *sku_id,
    int64_t reorder_threshold,
    int32_t lead_time_days,
    int64_t order_fixed_cost_rwf,
    int32_t holding_cost_bps,
    int64_t default_cost_rwf,
    int32_t observed_days
) {
    memset(st, 0, sizeof(*st));
    strncpy(st->sku_id, sku_id, SKU_ID_MAX_LEN - 1);
    st->sku_id[SKU_ID_MAX_LEN - 1] = '\0';
    st->reorder_threshold = reorder_threshold >= 0 ? reorder_threshold : 0;
    st->lead_time_days = lead_time_days >= 1 ? lead_time_days : 1;
    st->order_fixed_cost_rwf = order_fixed_cost_rwf >= 0 ? order_fixed_cost_rwf : 0;
    st->holding_cost_bps = holding_cost_bps >= 100 ? holding_cost_bps : 1000;
    st->default_cost_rwf = default_cost_rwf >= 1 ? default_cost_rwf : 1;
    st->observed_days = observed_days >= 1 ? observed_days : 14;
}

int sku_apply_movement(
    SkuLedgerState *st,
    int64_t signed_qty,
    int64_t unit_cost_rwf,
    int64_t unit_revenue_rwf,
    int32_t expiry_days_remaining,
    int is_sale
) {
    if (signed_qty == 0) {
        return 0;
    }

    if (signed_qty > 0) {

#ifndef STOCKSNAP_FIFO_EOQ_KERNEL_H
#define STOCKSNAP_FIFO_EOQ_KERNEL_H

#include <stdint.h>
#include <stddef.h>

#define MAX_LOTS_PER_SKU 512
#define MAX_SKUS 256
#define SKU_ID_MAX_LEN 64

typedef struct {
    int64_t qty_remaining;
    int64_t unit_cost_rwf;
    int32_t expiry_days_remaining;
} FifoLot;

typedef struct {
    char sku_id[SKU_ID_MAX_LEN];
    int64_t reorder_threshold;
    int32_t lead_time_days;
    int64_t order_fixed_cost_rwf;
    int32_t holding_cost_bps;
    int64_t default_cost_rwf;
    int32_t observed_days;

    FifoLot lots[MAX_LOTS_PER_SKU];
    size_t lot_head;
    size_t lot_count;

    int64_t on_hand_units;
    int64_t total_sales_units;
    int64_t realized_cogs_rwf;
    int64_t realized_revenue_rwf;
} SkuLedgerState;

typedef struct {
    int64_t on_hand_units;
    int64_t fifo_valuation_rwf;
    int64_t realized_cogs_rwf;
    int64_t realized_revenue_rwf;
    int64_t gross_profit_rwf;
    int64_t near_expiry_units;
    int64_t statistical_rop_units;
    int64_t eoq_units;
    int64_t recommended_order_units;
    int64_t estimated_restock_cost_rwf;
    const char *status;
} SkuAnalyticsResult;

void sku_state_init(
    SkuLedgerState *st,
    const char *sku_id,
    int64_t reorder_threshold,
    int32_t lead_time_days,
    int64_t order_fixed_cost_rwf,
    int32_t holding_cost_bps,
    int64_t default_cost_rwf,
    int32_t observed_days
);

int sku_apply_movement(
    SkuLedgerState *st,
    int64_t signed_qty,
    int64_t unit_cost_rwf,
    int64_t unit_revenue_rwf,
    int32_t expiry_days_remaining,
    int is_sale
);

SkuAnalyticsResult sku_compute_analytics(const SkuLedgerState *st);

#endif

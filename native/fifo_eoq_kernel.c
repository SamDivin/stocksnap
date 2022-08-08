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
        if (st->lot_count >= MAX_LOTS_PER_SKU) {
            /* Coalesce into tail lot if ring capacity reached */
            size_t tail_idx = (st->lot_head + st->lot_count - 1) % MAX_LOTS_PER_SKU;
            int64_t prev_qty = st->lots[tail_idx].qty_remaining;
            int64_t prev_val = prev_qty * st->lots[tail_idx].unit_cost_rwf;
            int64_t new_val = signed_qty * (unit_cost_rwf > 0 ? unit_cost_rwf : st->default_cost_rwf);
            st->lots[tail_idx].qty_remaining = prev_qty + signed_qty;
            st->lots[tail_idx].unit_cost_rwf = (prev_val + new_val) / st->lots[tail_idx].qty_remaining;
        } else {
            size_t insert_idx = (st->lot_head + st->lot_count) % MAX_LOTS_PER_SKU;
            st->lots[insert_idx].qty_remaining = signed_qty;
            st->lots[insert_idx].unit_cost_rwf = unit_cost_rwf > 0 ? unit_cost_rwf : st->default_cost_rwf;
            st->lots[insert_idx].expiry_days_remaining = expiry_days_remaining;
            st->lot_count += 1;
        }
        st->on_hand_units += signed_qty;
        return 0;
    }

    /* Outbound movement (signed_qty < 0): FIFO depletion across oldest lots */
    int64_t to_deplete = -signed_qty;
    if (to_deplete > st->on_hand_units) {
        return -1; /* Negative stock forbidden */
    }

    int64_t movement_cogs = 0;
    int64_t remaining_out = to_deplete;

    while (remaining_out > 0 && st->lot_count > 0) {
        FifoLot *front = &st->lots[st->lot_head];
        int64_t take = front->qty_remaining <= remaining_out ? front->qty_remaining : remaining_out;
        movement_cogs += take * front->unit_cost_rwf;
        front->qty_remaining -= take;
        remaining_out -= take;

        if (front->qty_remaining == 0) {
            st->lot_head = (st->lot_head + 1) % MAX_LOTS_PER_SKU;
            st->lot_count -= 1;
        }
    }

    st->on_hand_units -= to_deplete;
    st->realized_cogs_rwf += movement_cogs;

    if (is_sale) {
        st->total_sales_units += to_deplete;
        st->realized_revenue_rwf += to_deplete * (unit_revenue_rwf >= 0 ? unit_revenue_rwf : 0);
    }

    return 0;
}

SkuAnalyticsResult sku_compute_analytics(const SkuLedgerState *st) {
    SkuAnalyticsResult out;
    memset(&out, 0, sizeof(out));

    out.on_hand_units = st->on_hand_units;
    out.realized_cogs_rwf = st->realized_cogs_rwf;
    out.realized_revenue_rwf = st->realized_revenue_rwf;
    out.gross_profit_rwf = st->realized_revenue_rwf - st->realized_cogs_rwf;

    int64_t fifo_val = 0;
    int64_t near_exp = 0;
    for (size_t i = 0; i < st->lot_count; i++) {
        size_t idx = (st->lot_head + i) % MAX_LOTS_PER_SKU;
        fifo_val += st->lots[idx].qty_remaining * st->lots[idx].unit_cost_rwf;
        if (st->lots[idx].expiry_days_remaining <= 14) {
            near_exp += st->lots[idx].qty_remaining;
        }
    }
    out.fifo_valuation_rwf = fifo_val;
    out.near_expiry_units = near_exp;

    /* Statistical Reorder Point (ROP) & Economic Order Quantity (EOQ) */
    double daily_demand = (double)st->total_sales_units / (double)st->observed_days;
    if (daily_demand < 0.5) {
        daily_demand = (double)(st->reorder_threshold > 0 ? st->reorder_threshold : 2) / 3.0;
    }

    /* Poisson-like retail demand dispersion sigma_d ~= 0.35 * daily_demand + sqrt(daily_demand) */
    double sigma_d = 0.35 * daily_demand + sqrt(daily_demand);
    double safety_stock = 1.645 * sigma_d * sqrt((double)st->lead_time_days);
    int64_t stat_rop = (int64_t)ceil(daily_demand * (double)st->lead_time_days + safety_stock);
    out.statistical_rop_units = stat_rop > st->reorder_threshold ? stat_rop : st->reorder_threshold;

    double annual_demand = daily_demand * 365.0;
    double holding_cost_per_unit = ((double)st->default_cost_rwf * (double)st->holding_cost_bps) / 10000.0;
    if (holding_cost_per_unit < 1.0) {
        holding_cost_per_unit = 1.0;
    }

    double raw_eoq = sqrt((2.0 * annual_demand * (double)st->order_fixed_cost_rwf) / holding_cost_per_unit);
    int64_t eoq = (int64_t)ceil(raw_eoq);
    if (eoq < 1) {
        eoq = 1;
    }
    out.eoq_units = eoq;

    if (st->on_hand_units == 0) {
        out.status = "CRITICAL_STOCKOUT";
        int64_t target = out.statistical_rop_units + out.eoq_units;
        out.recommended_order_units = target > 0 ? target : 10;
    } else if (st->on_hand_units <= out.statistical_rop_units) {
        out.status = "REORDER_NOW";
        int64_t deficit = out.statistical_rop_units - st->on_hand_units;
        out.recommended_order_units = deficit + out.eoq_units;
    } else if (out.near_expiry_units > 0) {
        out.status = "NEAR_EXPIRY_RISK";
        out.recommended_order_units = 0;
    } else {
        out.status = "HEALTHY";
        out.recommended_order_units = 0;
    }

    out.estimated_restock_cost_rwf = out.recommended_order_units * st->default_cost_rwf;
    return out;
}

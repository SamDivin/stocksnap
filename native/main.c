#include "fifo_eoq_kernel.h"
#include <inttypes.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static SkuLedgerState g_skus[MAX_SKUS];
static size_t g_sku_count = 0;

static SkuLedgerState *find_sku(const char *sku_id) {
    for (size_t i = 0; i < g_sku_count; i++) {
        if (strcmp(g_skus[i].sku_id, sku_id) == 0) {
            return &g_skus[i];
        }
    }
    return NULL;
}

static void print_escaped_json_str(const char *s) {
    putchar('"');
    for (const char *p = s; *p != '\0'; p++) {
        if (*p == '"' || *p == '\\') {
            putchar('\\');
            putchar(*p);
        } else if ((unsigned char)*p >= 0x20) {
            putchar(*p);
        }
    }
    putchar('"');
}

int main(void) {
    char line[1024];

    while (fgets(line, sizeof(line), stdin) != NULL) {
        size_t len = strlen(line);
        while (len > 0 && (line[len - 1] == '\n' || line[len - 1] == '\r')) {
            line[--len] = '\0';
        }
        if (len == 0) {
            continue;
        }

        if (strncmp(line, "SKU\t", 4) == 0) {
            if (g_sku_count >= MAX_SKUS) {
                continue;
            }
            char sku_id[SKU_ID_MAX_LEN] = {0};
            long long reorder_th = 0;
            int lead_days = 2;
            long long fixed_cost = 2500;
            int hold_bps = 1800;
            long long def_cost = 100;
            int obs_days = 14;

            int matched = sscanf(
                line + 4,
                "%63[^\t]\t%lld\t%d\t%lld\t%d\t%lld\t%d",
                sku_id,
                &reorder_th,
                &lead_days,
                &fixed_cost,
                &hold_bps,
                &def_cost,
                &obs_days
            );
            if (matched == 7) {
                sku_state_init(
                    &g_skus[g_sku_count],
                    sku_id,
                    (int64_t)reorder_th,
                    (int32_t)lead_days,
                    (int64_t)fixed_cost,
                    (int32_t)hold_bps,
                    (int64_t)def_cost,
                    (int32_t)obs_days
                );
                g_sku_count += 1;
            }
        } else if (strncmp(line, "MOV\t", 4) == 0) {
            char sku_id[SKU_ID_MAX_LEN] = {0};
            long long signed_qty = 0;
            long long unit_cost = 0;
            long long unit_rev = 0;
            int exp_days = 180;
            int is_sale = 0;

            int matched = sscanf(
                line + 4,
                "%63[^\t]\t%lld\t%lld\t%lld\t%d\t%d",
                sku_id,
                &signed_qty,
                &unit_cost,
                &unit_rev,
                &exp_days,
                &is_sale
            );
            if (matched == 6) {
                SkuLedgerState *st = find_sku(sku_id);
                if (st != NULL) {
                    (void)sku_apply_movement(
                        st,
                        (int64_t)signed_qty,
                        (int64_t)unit_cost,
                        (int64_t)unit_rev,
                        (int32_t)exp_days,
                        is_sale
                    );
                }
            }
        }
    }

    printf("{\"engine\":\"iso-c17-fifo-eoq-v1\",\"items\":[");
    for (size_t i = 0; i < g_sku_count; i++) {
        SkuAnalyticsResult r = sku_compute_analytics(&g_skus[i]);
        if (i > 0) {
            putchar(',');
        }
        printf("{\"skuId\":");
        print_escaped_json_str(g_skus[i].sku_id);
        printf(
            ",\"onHandUnits\":%" PRId64
            ",\"fifoValuationRwf\":%" PRId64
            ",\"realizedCogsRwf\":%" PRId64
            ",\"realizedRevenueRwf\":%" PRId64
            ",\"grossProfitRwf\":%" PRId64
            ",\"nearExpiryUnits\":%" PRId64
            ",\"statisticalRopUnits\":%" PRId64
            ",\"eoqUnits\":%" PRId64
            ",\"recommendedOrderUnits\":%" PRId64
            ",\"estimatedRestockCostRwf\":%" PRId64
            ",\"status\":\"%s\"}",
            r.on_hand_units,
            r.fifo_valuation_rwf,
            r.realized_cogs_rwf,
            r.realized_revenue_rwf,
            r.gross_profit_rwf,
            r.near_expiry_units,
            r.statistical_rop_units,
            r.eoq_units,
            r.recommended_order_units,
            r.estimated_restock_cost_rwf,
            r.status
        );
    }
    printf("]}\n");
    return 0;
}

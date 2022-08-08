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

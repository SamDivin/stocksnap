#include "fifo_eoq_kernel.h"
#include <assert.h>
#include <stdio.h>
#include <string.h>

int main(void) {
    SkuLedgerState st;
    sku_state_init(&st, "sku_test_fifo", 10, 3, 2500, 2000, 1000, 14);

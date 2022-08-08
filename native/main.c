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

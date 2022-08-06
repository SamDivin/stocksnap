CC := gcc
CFLAGS := -O3 -std=c17 -Wall -Wextra -Werror -pedantic
LDFLAGS := -lm

BIN_DIR := ../native_bin
KERNEL_BIN := $(BIN_DIR)/fifo_eoq_kernel
TEST_BIN := $(BIN_DIR)/test_fifo_eoq

.PHONY: all test clean

all: $(KERNEL_BIN)

$(BIN_DIR):
	mkdir -p $(BIN_DIR)

$(KERNEL_BIN): fifo_eoq_kernel.c fifo_eoq_kernel.h main.c | $(BIN_DIR)
	$(CC) $(CFLAGS) fifo_eoq_kernel.c main.c -o $(KERNEL_BIN) $(LDFLAGS)

$(TEST_BIN): fifo_eoq_kernel.c fifo_eoq_kernel.h test_fifo_eoq.c | $(BIN_DIR)
	$(CC) $(CFLAGS) fifo_eoq_kernel.c test_fifo_eoq.c -o $(TEST_BIN) $(LDFLAGS)

test: $(KERNEL_BIN) $(TEST_BIN)
	$(TEST_BIN)

clean:
	rm -rf $(BIN_DIR)

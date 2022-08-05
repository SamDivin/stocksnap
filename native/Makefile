CC := gcc
CFLAGS := -O3 -std=c17 -Wall -Wextra -Werror -pedantic
LDFLAGS := -lm

BIN_DIR := ../native_bin
KERNEL_BIN := $(BIN_DIR)/fifo_eoq_kernel
TEST_BIN := $(BIN_DIR)/test_fifo_eoq

.PHONY: all test clean

all: $(KERNEL_BIN)

$(BIN_DIR):

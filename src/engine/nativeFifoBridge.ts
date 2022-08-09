import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const BIN_PATH = path.resolve(REPO_ROOT, 'native_bin/fifo_eoq_kernel');

export interface NativeSkuInput {
  skuId: string;
  reorderThreshold: number;
  leadTimeDays: number;
  orderFixedCostRwf: number;
  holdingCostBps: number;
  defaultCostRwf: number;
  observedDays: number;
}

export interface NativeMovementInput {
  skuId: string;
  signedQty: number;
  unitCostRwf: number;
  unitRevenueRwf: number;
  expiryDaysRemaining: number;
  isSale: boolean;
}

export interface NativeSkuAnalytics {
  skuId: string;
  onHandUnits: number;
  fifoValuationRwf: number;
  realizedCogsRwf: number;
  realizedRevenueRwf: number;
  grossProfitRwf: number;
  nearExpiryUnits: number;

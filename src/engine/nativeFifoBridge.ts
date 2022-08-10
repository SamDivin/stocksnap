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
  statisticalRopUnits: number;
  eoqUnits: number;
  recommendedOrderUnits: number;
  estimatedRestockCostRwf: number;
  status: 'CRITICAL_STOCKOUT' | 'REORDER_NOW' | 'NEAR_EXPIRY_RISK' | 'HEALTHY';
}

export function ensureNativeC17KernelCompiled(): void {
  if (!fs.existsSync(BIN_PATH)) {
    execFileSync('make', ['-C', path.resolve(REPO_ROOT, 'native'), 'all'], {
      stdio: 'pipe',
    });
  }
}

function stripTabsAndNewlines(s: string): string {
  return s.replace(/[\t\r\n]/g, '_').slice(0, 60);
}

export function runNativeC17FifoAnalytics(params: {
  skus: NativeSkuInput[];
  movements: NativeMovementInput[];
  timeoutMs?: number;
}): Promise<{ engine: string; items: NativeSkuAnalytics[] }> {
  ensureNativeC17KernelCompiled();
  const timeoutMs = params.timeoutMs ?? 2_000;

  const lines: string[] = [];
  for (const s of params.skus) {
    lines.push(
      [
        'SKU',
        stripTabsAndNewlines(s.skuId),
        Math.trunc(s.reorderThreshold),
        Math.trunc(s.leadTimeDays),
        Math.trunc(s.orderFixedCostRwf),
        Math.trunc(s.holdingCostBps),
        Math.trunc(s.defaultCostRwf),
        Math.trunc(s.observedDays),
      ].join('\t')
    );
  }
  for (const m of params.movements) {
    lines.push(
      [
        'MOV',
        stripTabsAndNewlines(m.skuId),
        Math.trunc(m.signedQty),
        Math.trunc(m.unitCostRwf),
        Math.trunc(m.unitRevenueRwf),
        Math.trunc(m.expiryDaysRemaining),
        m.isSale ? 1 : 0,
      ].join('\t')
    );
  }

  return new Promise((resolve, reject) => {
    const child = spawn(BIN_PATH, [], {
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        reject(new Error('ERR_NATIVE_C17_TIMEOUT'));
      }
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
      if (stdout.length > 131_072 && !settled) {
        settled = true;
        clearTimeout(timer);
        child.kill('SIGKILL');
        reject(new Error('ERR_NATIVE_C17_OVERFLOW'));
      }
    });

    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(`ERR_NATIVE_C17_EXIT_${code}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout) as { engine: string; items: NativeSkuAnalytics[] });
      } catch {
        reject(new Error('ERR_NATIVE_C17_JSON_PARSE'));
      }
    });

    child.stdin.write(lines.join('\n') + '\n');
    child.stdin.end();
  });
}

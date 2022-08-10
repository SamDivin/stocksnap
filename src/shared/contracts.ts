import { z } from 'zod';

export const LOCALES = ['en', 'rw', 'fr'] as const;
export type Locale = (typeof LOCALES)[number];

export const REASON_CODES = [
  'RESTOCK',
  'SALE',
  'SPOILAGE',
  'DAMAGE',
] as const;

export const CreateSkuSchema = z
  .object({
    skuCode: z.string().trim().min(3).max(32).regex(/^[A-Z0-9_-]+$/),
    name: z.string().trim().min(2).max(120),
    unitLabel: z.string().trim().min(1).max(24),
    reorderThreshold: z.number().int().min(0).max(1_000_000),
    leadTimeDays: z.number().int().min(1).max(90).default(2),
    defaultCostRwf: z.number().int().min(1).max(100_000_000),
    sellingPriceRwf: z.number().int().min(1).max(100_000_000),
    supplierName: z.string().trim().min(2).max(80),
  })
  .strict();

export const RecordMovementSchema = z
  .object({
    skuId: z.string().trim().min(2).max(64),
    reasonCode: z.enum(REASON_CODES),
    quantity: z.number().int().min(1).max(500_000),
    unitCostRwf: z.number().int().min(0).max(100_000_000).optional(),
    expiryDaysRemaining: z.number().int().min(0).max(3650).default(120),
    notes: z.string().trim().max(240).default(''),
  })
  .strict();

export const STOCKSNAP_I18N: Record<
  Locale,
  {
    title: string;
    subtitle: string;
    exportCsvBtn: string;
    kpiValuation: string;
    kpiGrossProfit: string;
    kpiRestockBudget: string;
    catalogHeading: string;
    quickMoveHeading: string;
    submitMoveBtn: string;
    addSkuHeading: string;

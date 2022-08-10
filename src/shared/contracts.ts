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
    createSkuBtn: string;
    movementsHeading: string;
  }
> = {
  en: {
    title: 'StockSnap · Micro-Retail Inventory & ISO C17 FIFO/EOQ Engine',
    subtitle:
      'PostgreSQL non-negative stock triggers, compiled C17 FIFO lot costing & 95%-service-level EOQ reorder engine, and 1-click CSV shopping lists.',
    exportCsvBtn: '⬇ Export Daily Restock List (.CSV)',
    kpiValuation: 'FIFO Stock Valuation (RWF)',
    kpiGrossProfit: 'Realized Gross Margin (RWF)',
    kpiRestockBudget: 'Recommended Restock Spend',
    catalogHeading: 'SKU Catalog · Live Balances & C17 EOQ Status',
    quickMoveHeading: 'Rapid Stock-In / Stock-Out Adjustment',
    submitMoveBtn: 'Commit Stock Movement',
    addSkuHeading: 'Register New Retail SKU',
    createSkuBtn: 'Add SKU to Catalog',
    movementsHeading: 'Immutable Stock Movement Audit Log',
  },
  rw: {
    title: 'StockSnap · Ububiko bw’Idoka na Moteri ya C17 FIFO/EOQ',
    subtitle:
      'PostgreSQL ibuza ububiko kujya munsi ya zeru, C17 ibara inyungu ya FIFO n’ingano yo kurangura (EOQ), na raporo ya CSV.',
    exportCsvBtn: '⬇ Kuramo Urutonde rwo Kurangura (.CSV)',
    kpiValuation: 'Agaciro k’Ububiko FIFO (RWF)',
    kpiGrossProfit: 'Inyungu Yabonetse (RWF)',
    kpiRestockBudget: 'Amafaranga yo Kurangura Akenewe',
    catalogHeading: 'Ibicuruzwa · Ibisigaye mu Bubiko & Impuruza zo Kurangura',
    quickMoveHeading: 'Kwinjiza cyangwa Gusohora Ibicuruzwa',
    submitMoveBtn: 'Emeza Impinduka mu Bubiko',
    addSkuHeading: 'Ongeramo Igicuruzwa Gishya (SKU)',
    createSkuBtn: 'Bika Igicuruzwa',
    movementsHeading: 'Urutonde Ndakuka rw’Ibyinjiye n’Ibyasohotse',
  },
  fr: {
    title: 'StockSnap · Inventaire Micro-Commerce & Noyau C17 FIFO/EOQ',
    subtitle:
      'Contraintes PostgreSQL anti-stock négatif, moteur C17 compilé pour coûts FIFO et réapprovisionnement EOQ, et liste CSV en un clic.',
    exportCsvBtn: '⬇ Exporter Liste de Réapprovisionnement (.CSV)',
    kpiValuation: 'Valorisation Stock FIFO (RWF)',
    kpiGrossProfit: 'Marge Brute Réalisée (RWF)',
    kpiRestockBudget: 'Budget Réapprovisionnement EOQ',
    catalogHeading: 'Catalogue SKU · Stock Réel & Statut C17 EOQ',
    quickMoveHeading: 'Ajustement Rapide Entrée / Sortie',
    submitMoveBtn: 'Valider le Mouvement',
    addSkuHeading: 'Nouvel Article SKU',
    createSkuBtn: 'Créer le SKU',
    movementsHeading: 'Journal Immuable des Mouvements de Stock',
  },
};

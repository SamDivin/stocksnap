import React, { useEffect, useState } from 'react';
import {
  LOCALES,
  REASON_CODES,
  STOCKSNAP_I18N,
  type Locale,
} from '../shared/contracts.js';

interface CatalogItem {
  id: string;
  skuCode: string;
  name: string;
  unitLabel: string;
  supplierName: string;
  defaultCostRwf: number;
  sellingPriceRwf: number;
  onHandUnits: number;
  fifoValuationRwf: number;
  grossProfitRwf: number;
  nearExpiryUnits: number;
  statisticalRopUnits: number;
  eoqUnits: number;
  recommendedOrderUnits: number;
  estimatedRestockCostRwf: number;
  status: 'CRITICAL_STOCKOUT' | 'REORDER_NOW' | 'NEAR_EXPIRY_RISK' | 'HEALTHY';
}

interface MovementRow {
  id: string;
  skuId: string;
  reasonCode: string;
  signedQty: number;
  unitCostRwf: number;
  notes: string;
}

function makeIdemKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ss-idem-${crypto.randomUUID()}`;
  }
  return `ss-idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function App(): React.ReactElement {
  const [locale, setLocale] = useState<Locale>('en');
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [summary, setSummary] = useState({
    totalValuationRwf: 0,
    totalGrossProfitRwf: 0,
    totalRestockCostRwf: 0,
    skuCount: 0,
  });
  const [errorBanner, setErrorBanner] = useState<string>('');

  // Quick movement form
  const [selectedSkuId, setSelectedSkuId] = useState<string>('sku_milk_01');
  const [reasonCode, setReasonCode] = useState<(typeof REASON_CODES)[number]>('SALE');
  const [qty, setQty] = useState<string>('2');
  const [notes, setNotes] = useState<string>('Counter walk-in');

  // New SKU form
  const [skuCode, setSkuCode] = useState('RWA-SOAP-1KG');
  const [skuName, setSkuName] = useState('Sulfo Laundry Bar Soap 1kg');
  const [unitLabel, setUnitLabel] = useState('bar');
  const [reorderTh, setReorderTh] = useState('15');
  const [costRwf, setCostRwf] = useState('1100');
  const [priceRwf, setPriceRwf] = useState('1400');
  const [supplier, setSupplier] = useState('Sulfo Rwanda Industries');

  const t = STOCKSNAP_I18N[locale];

  useEffect(() => {
    void refreshCatalog();
  }, []);

  async function refreshCatalog(): Promise<void> {
    const res = await fetch('./api/catalog');
    if (!res.ok) return;
    const data = (await res.json()) as {
      summary: typeof summary;
      catalog: CatalogItem[];
      recentMovements: MovementRow[];
    };
    setSummary(data.summary);
    setCatalog(data.catalog);
    setMovements(data.recentMovements);
  }

  async function postMovement(params: {
    skuId: string;
    reasonCode: (typeof REASON_CODES)[number];
    quantity: number;
    notes?: string;
  }): Promise<void> {
    setErrorBanner('');

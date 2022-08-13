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
    const res = await fetch('./api/movements', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': makeIdemKey(),
      },
      body: JSON.stringify({
        skuId: params.skuId,
        reasonCode: params.reasonCode,
        quantity: params.quantity,
        notes: params.notes ?? '',
      }),
    });
    if (!res.ok) {
      const err = (await res.json()) as { error?: string; message?: string };
      setErrorBanner(err.message || err.error || 'Movement rejected by PostgreSQL constraint');
      return;
    }
    await refreshCatalog();
  }

  async function handleQuickMoveSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    await postMovement({
      skuId: selectedSkuId,
      reasonCode,
      quantity: Math.max(1, Number(qty) || 1),
      notes,
    });
  }

  async function handleCreateSku(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setErrorBanner('');
    const res = await fetch('./api/skus', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': makeIdemKey(),
      },
      body: JSON.stringify({
        skuCode: skuCode.toUpperCase(),
        name: skuName,
        unitLabel,
        reorderThreshold: Number(reorderTh) || 5,
        defaultCostRwf: Number(costRwf) || 500,
        sellingPriceRwf: Number(priceRwf) || 700,
        supplierName: supplier,
      }),
    });
    if (!res.ok) {
      const err = (await res.json()) as { error?: string };
      setErrorBanner(err.error ?? 'Failed to add SKU');
      return;
    }
    await refreshCatalog();
  }

  return (
    <div className="ss-shell">
      <header className="ss-header">
        <div className="ss-topbar">
          <span className="ss-pill">
            Month 08 · Aug 2022 · Polyglot TS + PostgreSQL Triggers + ISO C17 Kernel
          </span>
          <div className="ss-locales" role="group" aria-label="Language">
            {LOCALES.map((loc) => (
              <button
                key={loc}
                type="button"
                className={locale === loc ? 'active' : ''}
                onClick={() => setLocale(loc)}
              >
                {loc.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <div className="ss-title-row">
          <div>
            <h1>{t.title}</h1>
            <p className="ss-sub">{t.subtitle}</p>
          </div>
          <a
            className="ss-btn-export"
            href="./api/restock-list?format=csv"
            download="stocksnap-daily-restock-list.csv"
          >
            {t.exportCsvBtn}
          </a>
        </div>
      </header>

      {errorBanner && (
        <div className="ss-alert" role="alert">
          ⚠️ {errorBanner}
        </div>
      )}

      <section className="ss-kpis">
        <div className="ss-kpi">
          <span>{t.kpiValuation}</span>
          <strong>{summary.totalValuationRwf.toLocaleString()} RWF</strong>
        </div>
        <div className="ss-kpi ok">
          <span>{t.kpiGrossProfit}</span>
          <strong>{summary.totalGrossProfitRwf.toLocaleString()} RWF</strong>
        </div>
        <div className="ss-kpi warn">
          <span>{t.kpiRestockBudget}</span>
          <strong>{summary.totalRestockCostRwf.toLocaleString()} RWF</strong>
        </div>
      </section>

      <div className="ss-grid">
        <section className="ss-card">
          <h2>{t.catalogHeading}</h2>
          <div className="ss-sku-list">
            {catalog.map((s) => (
              <article key={s.id} className="ss-sku-card">
                <div className="ss-sku-top">
                  <div>
                    <strong>{s.name}</strong> <code>{s.skuCode}</code>
                  </div>
                  <span className={`ss-status st-${s.status.toLowerCase()}`}>{s.status}</span>
                </div>
                <div className="ss-meta">
                  On Hand: <strong>{s.onHandUnits}</strong> {s.unitLabel} · Stat ROP:{' '}
                  <code>{s.statisticalRopUnits}</code> · EOQ: <code>{s.eoqUnits}</code> · FIFO Val:{' '}
                  <strong>{s.fifoValuationRwf.toLocaleString()} RWF</strong>
                  {s.nearExpiryUnits > 0 && (
                    <span className="ss-exp"> · ⚠️ {s.nearExpiryUnits} near expiry (≤14d)</span>
                  )}
                </div>
                <div className="ss-quick-btns">
                  <button
                    type="button"
                    className="ss-btn-sm"
                    onClick={() =>
                      void postMovement({
                        skuId: s.id,
                        reasonCode: 'SALE',
                        quantity: 1,
                        notes: 'Quick -1 sale',
                      })
                    }
                  >
                    −1 Sale ({s.sellingPriceRwf} RWF)
                  </button>
                  <button
                    type="button"
                    className="ss-btn-sm"
                    onClick={() =>
                      void postMovement({
                        skuId: s.id,
                        reasonCode: 'SPOILAGE',
                        quantity: 1,
                        notes: 'Quick -1 spoilage',
                      })
                    }
                  >
                    −1 Spoilage
                  </button>
                  <button
                    type="button"
                    className="ss-btn-sm pri"
                    onClick={() =>
                      void postMovement({
                        skuId: s.id,
                        reasonCode: 'RESTOCK',
                        quantity: s.recommendedOrderUnits > 0 ? s.recommendedOrderUnits : s.eoqUnits,
                        notes: 'EOQ Restock',
                      })
                    }
                  >
                    +Restock {s.recommendedOrderUnits > 0 ? s.recommendedOrderUnits : s.eoqUnits}{' '}
                    (EOQ)
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>

        <div className="ss-side">
          <section className="ss-card">
            <h2>{t.quickMoveHeading}</h2>
            <form onSubmit={(e) => void handleQuickMoveSubmit(e)} className="ss-form">
              <label>
                SKU
                <select value={selectedSkuId} onChange={(e) => setSelectedSkuId(e.target.value)}>
                  {catalog.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.skuCode} · {s.name} ({s.onHandUnits})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Reason Code
                <select
                  value={reasonCode}
                  onChange={(e) => setReasonCode(e.target.value as (typeof REASON_CODES)[number])}
                >
                  {REASON_CODES.map((rc) => (
                    <option key={rc} value={rc}>
                      {rc}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Quantity
                <input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} />
              </label>
              <label>
                Notes
                <input value={notes} onChange={(e) => setNotes(e.target.value)} />
              </label>
              <button type="submit" className="ss-btn-main">
                {t.submitMoveBtn}
              </button>
            </form>
          </section>

          <section className="ss-card">
            <h2>{t.addSkuHeading}</h2>
            <form onSubmit={(e) => void handleCreateSku(e)} className="ss-form">
              <label>
                SKU Code
                <input value={skuCode} onChange={(e) => setSkuCode(e.target.value)} required />
              </label>
              <label>
                Item Name
                <input value={skuName} onChange={(e) => setSkuName(e.target.value)} required />
              </label>
              <label>
                Unit
                <input value={unitLabel} onChange={(e) => setUnitLabel(e.target.value)} required />
              </label>
              <label>
                Min Reorder Threshold
                <input
                  type="number"
                  value={reorderTh}
                  onChange={(e) => setReorderTh(e.target.value)}
                />
              </label>
              <label>
                Wholesale Cost (RWF)
                <input type="number" value={costRwf} onChange={(e) => setCostRwf(e.target.value)} />
              </label>
              <label>
                Retail Price (RWF)
                <input
                  type="number"
                  value={priceRwf}
                  onChange={(e) => setPriceRwf(e.target.value)}
                />
              </label>
              <label>
                Supplier
                <input value={supplier} onChange={(e) => setSupplier(e.target.value)} />
              </label>
              <button type="submit" className="ss-btn-main">
                {t.createSkuBtn}
              </button>
            </form>
          </section>
        </div>
      </div>

      <section className="ss-card">
        <h2>{t.movementsHeading}</h2>
        <div className="ss-mov-list">
          {movements.slice(0, 10).map((m) => (
            <div key={m.id} className="ss-mov-row">
              <span>
                <code>{m.reasonCode}</code> · <strong>{m.signedQty > 0 ? `+${m.signedQty}` : m.signedQty}</strong>{' '}
                ({m.skuId}) — {m.notes}
              </span>
              <code>{m.id}</code>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

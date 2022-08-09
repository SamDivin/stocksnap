/**
 * OWASP + RFC-4180 CSV Formula-Injection Sanitizer.
 * Neutralizes spreadsheet DDE/formula execution vectors (=, +, -, @, \t, \r).
 */
export function sanitizeCsvCell(value: string | number): string {
  if (typeof value === 'number') {
    return String(value);
  }
  let safe = value;
  if (/^[=+\-@\t\r]/.test(safe)) {
    safe = `'${safe}`;
  }
  if (/[",\r\n]/.test(safe) || safe.startsWith("'")) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildRestockCsv(
  rows: Array<{
    skuCode: string;
    name: string;
    supplierName: string;
    unitLabel: string;
    onHandUnits: number;
    statisticalRopUnits: number;
    recommendedOrderUnits: number;
    unitCostRwf: number;
    estimatedRestockCostRwf: number;
    status: string;
  }>
): string {
  const header = [
    'SKU_Code',
    'Item_Name',
    'Supplier',
    'Unit',
    'On_Hand',
    'Statistical_Reorder_Point',
    'Recommended_EOQ_Order_Qty',
    'Unit_Cost_RWF',
    'Estimated_Spend_RWF',
    'Urgency_Status',
  ].join(',');

  const body = rows.map((r) =>
    [
      sanitizeCsvCell(r.skuCode),
      sanitizeCsvCell(r.name),
      sanitizeCsvCell(r.supplierName),
      sanitizeCsvCell(r.unitLabel),
      sanitizeCsvCell(r.onHandUnits),
      sanitizeCsvCell(r.statisticalRopUnits),
      sanitizeCsvCell(r.recommendedOrderUnits),
      sanitizeCsvCell(r.unitCostRwf),
      sanitizeCsvCell(r.estimatedRestockCostRwf),
      sanitizeCsvCell(r.status),
    ].join(',')
  );

  return [header, ...body].join('\r\n') + '\r\n';
}

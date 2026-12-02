type Row = Record<string, unknown>;
export type FormState = Record<string, unknown>;

type HppProduct = { name: string; variation: string; hpp: number };

/** API Drizzle balik camelCase. Helper ini jembatan ke nama field form. */
export function purchaseFormValues(row: Row): FormState {
  return {
    id: row.id,
    orderNo: row.poNo,
    purchaseDate: row.purchaseDate,
    purchaseVia: row.purchaseVia,
    paymentVia: row.paymentVia,
    supplier: row.supplier,
    itemsDesc: row.itemsDesc,
    qty: row.qty,
    total: row.total,
  };
}

export function salesFormValues(order: Row, items: Row[] = [], master: HppProduct[] = []): FormState {
  const first = items[0];
  const qty = Math.max(1, Math.trunc(Number(first?.qty ?? 1)) || 1);
  const lineTotal = Number(first?.lineTotal ?? 0);
  const matched = master.find((p) =>
    p.name === first?.productName && p.variation === (first?.variation ?? ''));
  const recorded = Math.trunc(Number(first?.hpp ?? 0));
  const hppUnit = recorded > 0 ? recorded : (matched?.hpp ?? (lineTotal ? Math.round(lineTotal / qty) : 0));

  return {
    id: order.id,
    orderNo: order.orderNo,
    orderDate: order.orderDate,
    channel: order.channel,
    status: order.status,
    customerName: order.customerName,
    itemsDesc: order.itemsDesc,
    qty,
    hppUnit,
    grossAmount: order.grossAmount,
    adminFee: order.adminFee,
    payoutAmount: order.payoutAmount ?? '',
  };
}

export function employeeFormValues(row: Row): FormState {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    baseSalary: row.baseSalary,
    allowance: row.allowance,
    headcount: row.headcount,
    isActive: Boolean(row.isActive),
  };
}

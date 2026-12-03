import { desc, eq, sql } from 'drizzle-orm';
import { getDb, schema } from './db/client';
import { amountOrZero } from './money';
import { buildDailySales } from './daily';
import { periodLabel, periodOf, shiftPeriod, todayISO } from './date';
import type { Mapping } from './import/types';

type Row = Record<string, unknown>;
const num = (value: unknown) => amountOrZero(value);
const str = (value: unknown) => (value == null ? '' : String(value));

export const CHANNELS = [
  { key: 'shopee', label: 'Shopee', color: '#1A5FB4' },
  { key: 'lazada', label: 'Lazada', color: '#1A5FB4' },
  { key: 'web', label: 'Web', color: '#1A5FB4' },
  { key: 'whatsapp', label: 'WhatsApp', color: '#1A5FB4' },
] as const;

export type ChannelKey = (typeof CHANNELS)[number]['key'];

export async function getPeriods(): Promise<string[]> {
  const rows = await getDb().all<Row>(sql`
    SELECT DISTINCT substr(order_date, 1, 7) AS period FROM sales_orders
    UNION SELECT DISTINCT substr(purchase_date, 1, 7) FROM purchases
    UNION SELECT DISTINCT substr(date, 1, 7) FROM expenses
    UNION SELECT DISTINCT period FROM payroll_runs
    ORDER BY period DESC
  `);
  const current = periodOf(todayISO());
  const set = new Set<string>(rows.map((r) => str(r.period)).filter(Boolean));
  set.add(current);
  set.add(shiftPeriod(current, -1));
  return [...set].sort().reverse();
}

export type SalesMetrics = {
  gross: number;
  /** Bruto setelah refund & voucher, dikurangi admin fee order yang sudah cair. */
  net: number;
  marketplace: number;
  /** Net khusus Shopee/Lazada. */
  marketplaceNet: number;
  web: number;
  whatsapp: number;
  fee: number;
  /** Admin fee order yang sudah final/cair. */
  finalFee: number;
  /** Order marketplace yang income-nya belum masuk (fee masih estimasi). */
  pendingOrders: number;
  pendingGross: number;
  /** Estimasi bersih order belum cair setelah admin fee. */
  pendingNet: number;
  orders: number;
  estimatedOrders: number;
  lastReleasedAt: string | null;
  avgFeePercent: number;
};

export async function getSalesMetrics(period: string): Promise<SalesMetrics> {
  const row = await getDb().get<Row>(sql`
    SELECT
      COALESCE(SUM(CASE WHEN status <> 'batal' THEN gross_amount ELSE 0 END), 0) AS gross,
      COALESCE(SUM(CASE WHEN status <> 'batal'
        THEN gross_amount - refund_amount - seller_voucher
          - (CASE WHEN fee_is_final = 1 THEN admin_fee ELSE 0 END) ELSE 0 END), 0) AS net,
      COALESCE(SUM(CASE WHEN status <> 'batal' AND channel IN ('shopee','lazada') THEN gross_amount ELSE 0 END), 0) AS marketplace,
      COALESCE(SUM(CASE WHEN status <> 'batal' AND channel IN ('shopee','lazada')
        THEN gross_amount - refund_amount - seller_voucher
          - (CASE WHEN fee_is_final = 1 THEN admin_fee ELSE 0 END) ELSE 0 END), 0) AS marketplace_net,
      COALESCE(SUM(CASE WHEN status <> 'batal' AND channel = 'web' THEN gross_amount ELSE 0 END), 0) AS web,
      COALESCE(SUM(CASE WHEN status <> 'batal' AND channel = 'whatsapp' THEN gross_amount ELSE 0 END), 0) AS whatsapp,
      COALESCE(SUM(CASE WHEN status <> 'batal' THEN admin_fee ELSE 0 END), 0) AS fee,
      COALESCE(SUM(CASE WHEN status <> 'batal' AND fee_is_final = 1 THEN admin_fee ELSE 0 END), 0) AS final_fee,
      COUNT(CASE WHEN status <> 'batal' AND channel IN ('shopee','lazada') AND fee_is_final = 0 THEN 1 END) AS pending_orders,
      COALESCE(SUM(CASE WHEN status <> 'batal' AND channel IN ('shopee','lazada') AND fee_is_final = 0 THEN gross_amount ELSE 0 END), 0) AS pending_gross,
      COALESCE(SUM(CASE WHEN status <> 'batal' AND channel IN ('shopee','lazada') AND fee_is_final = 0
        THEN gross_amount - refund_amount - seller_voucher - admin_fee ELSE 0 END), 0) AS pending_net,
      COUNT(CASE WHEN status <> 'batal' THEN 1 END) AS orders,
      COUNT(CASE WHEN status <> 'batal' AND fee_is_final = 0 THEN 1 END) AS estimated_orders,
      MAX(released_at) AS last_released_at
    FROM sales_orders WHERE substr(order_date, 1, 7) = ${period}
  `) ?? {};
  const gross = num(row.gross);
  const fee = num(row.fee);
  return {
    gross,
    net: num(row.net),
    marketplace: num(row.marketplace),
    marketplaceNet: num(row.marketplace_net),
    web: num(row.web),
    whatsapp: num(row.whatsapp),
    fee,
    finalFee: num(row.final_fee),
    pendingOrders: num(row.pending_orders),
    pendingGross: num(row.pending_gross),
    pendingNet: num(row.pending_net),
    orders: num(row.orders),
    estimatedOrders: num(row.estimated_orders),
    lastReleasedAt: row.last_released_at ? str(row.last_released_at) : null,
    avgFeePercent: gross && fee ? (fee / gross) * 100 : 0,
  };
}

export async function getChannelStats(period: string) {
  const rows = await getDb().all<Row>(sql`
    SELECT channel,
      COUNT(*) AS orders,
      COALESCE(SUM(CASE WHEN status <> 'batal' THEN gross_amount ELSE 0 END), 0) AS gross,
      COALESCE(SUM(CASE WHEN status <> 'batal' THEN admin_fee ELSE 0 END), 0) AS fee
    FROM sales_orders
    WHERE substr(order_date, 1, 7) = ${period}
    GROUP BY channel
  `);
  const map = new Map(rows.map((r) => [str(r.channel), r]));
  return CHANNELS.map((channel) => {
    const row = map.get(channel.key);
    return {
      ...channel,
      orders: num(row?.orders),
      gross: num(row?.gross),
      fee: num(row?.fee),
    };
  });
}

export async function getDailySales(period: string) {
  const rows = await getDb().all<Row>(sql`
    SELECT CAST(substr(order_date, 9, 2) AS INTEGER) AS day,
      channel,
      COALESCE(SUM(gross_amount), 0) AS gross,
      COUNT(*) AS orders
    FROM sales_orders
    WHERE substr(order_date, 1, 7) = ${period} AND status <> 'batal'
    GROUP BY day, channel
  `);
  return buildDailySales(period, rows.map((row) => ({
    day: num(row.day),
    channel: str(row.channel),
    gross: num(row.gross),
    orders: num(row.orders),
  })));
}

export type SalesTab = 'all' | 'shopee' | 'lazada' | 'web' | 'whatsapp';

export async function getSalesRows(period: string, tab: SalesTab, search: string, page: number, limit = 20) {
  const clauses = [sql`substr(order_date, 1, 7) = ${period}`, sql`status <> 'batal'`];
  if (tab === 'shopee') clauses.push(sql`channel = 'shopee'`);
  if (tab === 'lazada') clauses.push(sql`channel = 'lazada'`);
  if (tab === 'web') clauses.push(sql`channel = 'web'`);
  if (tab === 'whatsapp') clauses.push(sql`channel = 'whatsapp'`);
  if (search.trim()) {
    const like = `%${search.trim().toLowerCase()}%`;
    clauses.push(sql`(lower(order_no) LIKE ${like} OR lower(customer_name) LIKE ${like})`);
  }
  const where = sql.join(clauses, sql` AND `);
  const db = getDb();
  const countRow = await db.get<Row>(sql`SELECT COUNT(*) AS n FROM sales_orders WHERE ${where}`);
  const total = num(countRow?.n);
  const rows = await db.all<Row>(sql`
    SELECT * FROM sales_orders WHERE ${where}
    ORDER BY order_date DESC, id DESC LIMIT ${limit} OFFSET ${Math.max(0, page - 1) * limit}
  `);
  return { rows, total, pages: Math.max(1, Math.ceil(total / limit)) };
}

export async function getOrder(id: number) {
  const rows = await getDb().select().from(schema.salesOrders).where(eq(schema.salesOrders.id, id)).limit(1);
  return rows[0];
}

export async function getFeesForOrder(orderId: number) {
  return getDb().select().from(schema.salesOrderFees).where(eq(schema.salesOrderFees.orderId, orderId));
}

export async function getFeeBreakdown(period: string, channel?: string): Promise<{ feeKey: string; amount: number }[]> {
  const rows = await getDb().all<Row>(sql`
    SELECT f.fee_key AS fee_key, SUM(f.amount) AS amount
    FROM sales_order_fees f
    JOIN sales_orders o ON o.id = f.order_id
    WHERE substr(o.order_date, 1, 7) = ${period} AND o.status <> 'batal'
      ${channel ? sql`AND o.channel = ${channel}` : sql``}
    GROUP BY f.fee_key ORDER BY amount DESC
  `);
  return rows.map((r) => ({ feeKey: str(r.fee_key), amount: num(r.amount) }));
}

export async function getUnmatchedIncome() {
  return getDb().all<Row>(sql`
    SELECT u.*, b.filename FROM unmatched_income u
    LEFT JOIN import_batches b ON b.id = u.batch_id
    WHERE u.resolved_at IS NULL ORDER BY u.id DESC LIMIT 50
  `);
}

export async function getImportBatches() {
  return getDb().all<Row>(sql`SELECT * FROM import_batches ORDER BY id DESC LIMIT 20`);
}

export async function getSavedMapping(channel: string, kind: string): Promise<Mapping> {
  const row = await getDb().get<Row>(sql`SELECT mapping_json FROM import_mappings WHERE channel=${channel} AND kind=${kind}`);
  if (!row?.mapping_json) return {};
  try {
    return JSON.parse(str(row.mapping_json)) as Mapping;
  } catch {
    return {};
  }
}

export type PlBreakdown = { label: string; amount: number };

export type PlRow = {
  label: string;
  current: number;
  previous: number;
  section?: boolean;
  total?: boolean;
  expandable?: boolean;
  /** Cetak rincian sebagai sub-baris di PDF. */
  detailInPdf?: boolean;
  breakdown?: PlBreakdown[];
};

export type PlReport = {
  rows: PlRow[];
  metrics: {
    revenue: number;
    marketplaceFee: number;
    grossProfit: number;
    opex: number;
    totalOpex: number;
    netProfit: number;
    margin: number;
    hpp: number;
    hppRecorded: boolean;
    hppSource: 'produk' | 'kosong';
    pricedItems: number;
    unfinalizedOrders: number;
    lastReleasedAt: string | null;
  };
};

export async function computePl(period: string): Promise<PlReport> {
  const previous = shiftPeriod(period, -1);
  const [currentData, previousData, shopeeFees, lazadaFees, gudangItems, sales] = await Promise.all([
    plAggregates(period),
    plAggregates(previous),
    getFeeBreakdown(period, 'shopee'),
    getFeeBreakdown(period, 'lazada'),
    getGudangBreakdown(period),
    getSalesMetrics(period),
  ]);

  const row = (label: string, key: keyof typeof currentData, opts: Partial<PlRow> = {}): PlRow => ({
    label,
    current: currentData[key] as number,
    previous: previousData[key] as number,
    ...opts,
  });
  const feeRow = (label: string, key: 'shopeeFee' | 'lazadaFee', breakdown: { feeKey: string; amount: number }[]): PlRow => ({
    ...row(label, key, { expandable: true }),
    breakdown: breakdown.map((item) => ({ label: item.feeKey, amount: item.amount })),
  });

  const rows: PlRow[] = [
    { label: 'A. PENDAPATAN USAHA', current: 0, previous: 0, section: true },
    row('Penjualan Shopee', 'shopeeGross'),
    row('Penjualan Lazada', 'lazadaGross'),
    row('Penjualan Web', 'webGross'),
    row('Penjualan WhatsApp Direct', 'whatsappGross'),
    row('Total Pendapatan Usaha', 'revenue', { total: true }),
    { label: 'B. HARGA POKOK PENJUALAN (HPP PRODUK & KEMASAN)', current: 0, previous: 0, section: true },
    row('HPP Produk per Item Pesanan', 'hppStock'),
    row('Kemasan, Box Custom & Cetak Nama', 'hppPackaging'),
    row('Laba Kotor (Gross Profit)', 'grossProfit', { total: true }),
    { label: 'C. BEBAN OPERASIONAL', current: 0, previous: 0, section: true },
    row('Gaji & Tunjangan Karyawan', 'salary'),
    row('Iklan Marketplace, Meta Ads', 'ads'),
    {
      ...row('Operasional Gudang', 'gudang', { expandable: true, detailInPdf: true }),
      breakdown: gudangItems,
    },
    row('Beban Lainnya', 'ops'),
    feeRow('Biaya Admin Shopee', 'shopeeFee', shopeeFees),
    feeRow('Biaya Admin Lazada', 'lazadaFee', lazadaFees),
  ];
  if (currentData.otherFee > 0 || previousData.otherFee > 0) {
    rows.push(row('Biaya Admin Lainnya', 'otherFee'));
  }
  rows.push(
    row('Total Beban Operasional', 'totalOpex', { total: true }),
    row('LABA BERSIH USAHA', 'netProfit', { total: true }),
  );

  return {
    rows,
    metrics: {
      revenue: currentData.revenue,
      marketplaceFee: currentData.fee,
      grossProfit: currentData.grossProfit,
      opex: currentData.opex,
      totalOpex: currentData.totalOpex,
      netProfit: currentData.netProfit,
      margin: currentData.revenue ? (currentData.netProfit / currentData.revenue) * 100 : 0,
      hpp: currentData.hpp,
      hppRecorded: currentData.hpp > 0,
      hppSource: currentData.hppSource,
      pricedItems: currentData.pricedItems,
      unfinalizedOrders: sales.estimatedOrders,
      lastReleasedAt: sales.lastReleasedAt,
    },
  };
}

async function getGudangBreakdown(period: string): Promise<PlBreakdown[]> {
  const rows = await getDb().all<Row>(sql`
    SELECT description, SUM(amount) AS amount
    FROM expenses
    WHERE substr(date, 1, 7) = ${period} AND category = 'operasional_gudang'
    GROUP BY description
    ORDER BY SUM(amount) DESC, description ASC
  `);
  return rows.map((r) => ({
    label: str(r.description) || 'Tanpa keterangan',
    amount: num(r.amount),
  }));
}

async function plAggregates(period: string) {
  const db = getDb();
  const [sales, purchase, itemHpp, payroll, expense] = await Promise.all([
    db.get<Row>(sql`
      SELECT
        COALESCE(SUM(CASE WHEN channel='shopee' AND status<>'batal' THEN gross_amount ELSE 0 END),0) AS shopee_gross,
        COALESCE(SUM(CASE WHEN channel='lazada' AND status<>'batal' THEN gross_amount ELSE 0 END),0) AS lazada_gross,
        COALESCE(SUM(CASE WHEN channel='web' AND status<>'batal' THEN gross_amount ELSE 0 END),0) AS web_gross,
        COALESCE(SUM(CASE WHEN channel='whatsapp' AND status<>'batal' THEN gross_amount ELSE 0 END),0) AS whatsapp_gross,
        COALESCE(SUM(CASE WHEN status<>'batal' THEN gross_amount - refund_amount - seller_voucher ELSE 0 END),0) AS adjusted_gross,
        COALESCE(SUM(CASE WHEN status<>'batal' THEN admin_fee ELSE 0 END),0) AS fee,
        COALESCE(SUM(CASE WHEN channel='shopee' AND status<>'batal' THEN admin_fee ELSE 0 END),0) AS shopee_fee,
        COALESCE(SUM(CASE WHEN channel='lazada' AND status<>'batal' THEN admin_fee ELSE 0 END),0) AS lazada_fee
      FROM sales_orders WHERE substr(order_date,1,7)=${period}
    `),
    db.get<Row>(sql`
      SELECT COALESCE(SUM(total),0) AS total
      FROM purchases WHERE substr(purchase_date,1,7)=${period}
    `),
    db.get<Row>(sql`
      SELECT
        COALESCE(SUM(i.qty * COALESCE(p.hpp, 0)), 0) AS item_hpp,
        COUNT(CASE WHEN COALESCE(p.hpp, 0) > 0 THEN 1 END) AS priced_items
      FROM sales_order_items i
      JOIN sales_orders o ON o.id = i.order_id
      LEFT JOIN product_hpp p ON p.product_key = i.product_key
      WHERE substr(o.order_date, 1, 7)=${period} AND o.status <> 'batal'
    `),
    db.get<Row>(sql`
      SELECT COALESCE(SUM(total),0) AS salary FROM payroll_runs
      WHERE substr(period,1,7)=${period} AND status='dicairkan'
    `),
    db.get<Row>(sql`
      SELECT
        COALESCE(SUM(CASE WHEN category='iklan' THEN amount ELSE 0 END),0) AS ads,
        COALESCE(SUM(CASE WHEN category='operasional_gudang' THEN amount ELSE 0 END),0) AS gudang,
        COALESCE(SUM(CASE WHEN category='lainnya' THEN amount ELSE 0 END),0) AS ops
      FROM expenses WHERE substr(date,1,7)=${period}
    `),
  ]);

  const shopeeGross = num(sales?.shopee_gross);
  const lazadaGross = num(sales?.lazada_gross);
  const webGross = num(sales?.web_gross);
  const whatsappGross = num(sales?.whatsapp_gross);
  const fee = num(sales?.fee);
  const shopeeFee = num(sales?.shopee_fee);
  const lazadaFee = num(sales?.lazada_fee);
  const otherFee = Math.max(0, fee - shopeeFee - lazadaFee);
  const pricedItems = num(itemHpp?.priced_items);
  const hppStock = pricedItems > 0 ? num(itemHpp?.item_hpp) : 0;
  const hppSource: 'produk' | 'kosong' = pricedItems > 0 ? 'produk' : 'kosong';
  const hppPackaging = num(purchase?.total);
  const hpp = hppStock + hppPackaging;
  const revenue = num(sales?.adjusted_gross);
  const grossProfit = revenue - hpp;
  const salary = num(payroll?.salary);
  const ads = num(expense?.ads);
  const gudang = num(expense?.gudang);
  const ops = num(expense?.ops);
  const opex = salary + ads + gudang + ops;
  const totalOpex = opex + fee;
  return {
    shopeeGross, lazadaGross, webGross, whatsappGross, fee, shopeeFee, lazadaFee, otherFee,
    hppStock, hppPackaging, hpp, hppSource, pricedItems, revenue, grossProfit,
    salary, ads, gudang, ops, opex, totalOpex,
    netProfit: grossProfit - totalOpex,
  };
}

export async function getDashboard(period: string) {
  const [metrics, previous, channels, pl, dailySales] = await Promise.all([
    getSalesMetrics(period),
    getSalesMetrics(shiftPeriod(period, -1)),
    getChannelStats(period),
    computePl(period),
    getDailySales(period),
  ]);
  const db = getDb();
  const [purchaseTotals, payrollTotals, nextPayroll] = await Promise.all([
    db.get<Row>(sql`
      SELECT
        COALESCE(SUM(CASE WHEN substr(purchase_date,1,7)=${period} THEN total ELSE 0 END),0) AS period_total,
        COALESCE(SUM(qty),0) AS qty,
        COALESCE(SUM(CASE WHEN purchase_via='shopee' THEN total ELSE 0 END),0) AS shopee_total
      FROM purchases
    `),
    db.get<Row>(sql`
      SELECT COALESCE(SUM(total),0) AS total, COALESCE(SUM(headcount),0) AS staff
      FROM payroll_runs r JOIN payroll_items i ON i.run_id = r.id
      WHERE r.status='dicairkan' AND r.period=${period}
    `),
    db.get<Row>(sql`
      SELECT transfer_date, total FROM payroll_runs WHERE status='draft' ORDER BY transfer_date ASC LIMIT 1
    `),
  ]);

  const agenda: { title: string; detail: string; amount: number; href: string }[] = [];
  if (nextPayroll?.transfer_date) {
    agenda.push({
      title: 'Gaji Karyawan',
      detail: `Transfer ${str(nextPayroll.transfer_date)}`,
      amount: num(nextPayroll.total),
      href: '/gaji-karyawan',
    });
  }
  if (metrics.pendingOrders > 0) {
    agenda.push({
      title: 'Dana Marketplace Belum Cair',
      detail: `${metrics.pendingOrders} order menunggu income`,
      amount: metrics.pendingNet,
      href: '/penjualan',
    });
  }

  const [recent, cashflow] = await Promise.all([
    buildRecentActivity(period),
    getCashflowSeries(period, 6),
  ]);

  return {
    metrics,
    previous,
    channels,
    dailySales,
    pl: pl.metrics,
    purchase: {
      periodTotal: num(purchaseTotals?.period_total),
      qty: num(purchaseTotals?.qty),
      shopeeTotal: num(purchaseTotals?.shopee_total),
    },
    payroll: {
      total: num(payrollTotals?.total),
      staff: num(payrollTotals?.staff),
      next: nextPayroll?.transfer_date ? str(nextPayroll.transfer_date) : null,
    },
    agenda,
    recent,
    cashflow,
  };
}

async function buildRecentActivity(period: string) {
  const rows = await getDb().all<Row>(sql`
    SELECT order_date AS date, order_no AS ref, customer_name AS name, gross_amount AS amount, 'Penjualan' AS kind
    FROM sales_orders WHERE substr(order_date,1,7)=${period}
    UNION ALL
    SELECT purchase_date AS date, po_no AS ref, supplier AS name, total AS amount, 'Pembelian' AS kind
    FROM purchases WHERE substr(purchase_date,1,7)=${period}
    UNION ALL
    SELECT r.transfer_date AS date, 'PAYROLL-' || r.id AS ref, e.name AS name, i.net AS amount, 'Gaji' AS kind
    FROM payroll_runs r JOIN payroll_items i ON i.run_id=r.id LEFT JOIN employees e ON e.id=i.employee_id
    WHERE r.period=${period} AND r.status='dicairkan'
    ORDER BY date DESC LIMIT 10
  `);
  return rows.map((r) => ({
    date: str(r.date),
    ref: str(r.ref),
    name: str(r.name),
    amount: num(r.amount),
    kind: str(r.kind),
  }));
}

export async function getPurchasesPage(period: string) {
  const db = getDb();
  const [rows, summary] = await Promise.all([
    db.all<Row>(sql`
      SELECT * FROM purchases
      WHERE substr(purchase_date,1,7) = ${period}
      ORDER BY purchase_date DESC, id DESC
    `),
    db.get<Row>(sql`
      SELECT
        COALESCE(SUM(total),0) AS total,
        COALESCE(SUM(qty),0) AS qty,
        COALESCE(SUM(CASE WHEN purchase_via='shopee' THEN total ELSE 0 END),0) AS shopee_total
      FROM purchases
      WHERE substr(purchase_date,1,7) = ${period}
    `),
  ]);
  return {
    rows,
    summary: {
      total: num(summary?.total),
      qty: num(summary?.qty),
      shopeeTotal: num(summary?.shopee_total),
    },
  };
}

export async function getExpenses(period: string) {
  return getDb().all<Row>(sql`
    SELECT * FROM expenses WHERE substr(date, 1, 7) = ${period}
    ORDER BY date DESC, id DESC LIMIT 50
  `);
}

export async function getExpenseSummary(period: string): Promise<{ total: number; count: number }> {
  const row = await getDb().get<Row>(sql`
    SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS total
    FROM expenses WHERE substr(date, 1, 7) = ${period}
  `);
  return { total: num(row?.total), count: num(row?.n) };
}

/** Arus kas 6 bulan kalender berakhir pada `period`, semuanya dari DB. */
export async function getCashflowSeries(period: string, count = 6) {
  const months = Array.from({ length: count }, (_, index) => shiftPeriod(period, index - count + 1));
  const from = months[0];
  const db = getDb();
  const [incomeRows, purchaseRows, payrollRows, expenseRows] = await Promise.all([
    db.all<Row>(sql`
      SELECT substr(order_date,1,7) AS period,
        COALESCE(SUM(CASE WHEN status <> 'batal'
          THEN gross_amount - refund_amount - seller_voucher - admin_fee ELSE 0 END), 0) AS income
      FROM sales_orders
      WHERE substr(order_date,1,7) >= ${from} AND substr(order_date,1,7) <= ${period}
      GROUP BY substr(order_date,1,7)
    `),
    db.all<Row>(sql`
      SELECT substr(purchase_date,1,7) AS period, COALESCE(SUM(total),0) AS amount
      FROM purchases
      WHERE substr(purchase_date,1,7) >= ${from} AND substr(purchase_date,1,7) <= ${period}
      GROUP BY substr(purchase_date,1,7)
    `),
    db.all<Row>(sql`
      SELECT substr(period,1,7) AS period, COALESCE(SUM(total),0) AS amount
      FROM payroll_runs WHERE status='dicairkan'
        AND substr(period,1,7) >= ${from} AND substr(period,1,7) <= ${period}
      GROUP BY substr(period,1,7)
    `),
    db.all<Row>(sql`
      SELECT substr(date,1,7) AS period, COALESCE(SUM(amount),0) AS amount
      FROM expenses
      WHERE substr(date,1,7) >= ${from} AND substr(date,1,7) <= ${period}
      GROUP BY substr(date,1,7)
    `),
  ]);
  const sumBy = (rows: Row[], key: string) => new Map(rows.map((row) => [str(row.period), num(row[key])]));
  const income = sumBy(incomeRows, 'income');
  const purchase = sumBy(purchaseRows, 'amount');
  const payroll = sumBy(payrollRows, 'amount');
  const expense = sumBy(expenseRows, 'amount');
  return months.map((key) => ({
    period: key,
    label: periodLabel(key).split(' ')[0].slice(0, 3),
    income: income.get(key) ?? 0,
    expense: (purchase.get(key) ?? 0) + (payroll.get(key) ?? 0) + (expense.get(key) ?? 0),
  }));
}

export async function getHppProducts() {
  const rows = await getDb().all<Row>(sql`
    SELECT p.*,
      CASE WHEN p.units_override IS NOT NULL THEN p.units_override
        ELSE COALESCE((SELECT SUM(i.qty) FROM sales_order_items i WHERE i.product_key = p.product_key), 0)
      END AS units
    FROM product_hpp p
    ORDER BY (p.hpp = 0) DESC, p.product_name ASC, p.variant_raw ASC
  `);
  return rows.map((row) => ({
    id: num(row.id),
    productKey: str(row.product_key),
    name: str(row.product_name),
    variation: str(row.variant_raw),
    variantRaw: str(row.variant_raw),
    variant1: str(row.variant_1),
    variant2: str(row.variant_2),
    hpp: num(row.hpp),
    units: num(row.units),
    unitsOverride: row.units_override == null ? null : num(row.units_override),
    source: str(row.source),
    updatedAt: str(row.updated_at),
  }));
}

export async function getPayrollPage(period: string) {
  const db = getDb();
  const [employees, runs] = await Promise.all([
    db.select().from(schema.employees).orderBy(desc(schema.employees.isActive), desc(schema.employees.id)),
    db.select().from(schema.payrollRuns).where(eq(schema.payrollRuns.period, period)).orderBy(desc(schema.payrollRuns.id)),
  ]);
  const runItems = new Map<number, { name: string | null; role: string | null; headcount: number }[]>();
  for (const run of runs) {
    const items = await db.select({
      headcount: schema.payrollItems.headcount,
      name: schema.employees.name,
      role: schema.employees.role,
    }).from(schema.payrollItems)
      .leftJoin(schema.employees, eq(schema.employees.id, schema.payrollItems.employeeId))
      .where(eq(schema.payrollItems.runId, run.id));
    runItems.set(run.id, items);
  }
  const paid = runs.filter((r) => r.status === 'dicairkan');
  const total = paid.reduce((sum: number, r) => sum + num(r.total), 0);
  const staff = paid.reduce(
    (sum: number, r) => sum + (runItems.get(r.id) ?? []).reduce((s, i) => s + num(i.headcount), 0),
    0,
  );
  return { employees, runs, runItems, total, staff };
}

export async function estimateFee(channel: string, gross: number): Promise<number> {
  if (!gross || (channel !== 'shopee' && channel !== 'lazada')) return 0;
  const since = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
  const row = await getDb().get<Row>(sql`
    SELECT
      COALESCE(SUM(admin_fee),0) AS fee,
      COALESCE(SUM(gross_amount),0) AS gross
    FROM sales_orders
    WHERE channel=${channel} AND fee_is_final=1 AND status<>'batal' AND order_date>=${since}
  `);
  const base = num(row?.gross);
  if (!base) return 0;
  return Math.round((num(row?.fee) / base) * gross);
}

export async function existingOrderNos(channel: ChannelKey): Promise<Set<string>> {
  const rows = await getDb().all<Row>(sql`SELECT order_no FROM sales_orders WHERE channel=${channel}`);
  return new Set(rows.map((r) => str(r.order_no)));
}

export async function existingLazadaOrders(): Promise<Map<string, { grossAmount: number }>> {
  const rows = await getDb().all<Row>(sql`SELECT order_no, gross_amount FROM sales_orders WHERE channel='lazada'`);
  return new Map(rows.map((r) => [str(r.order_no), { grossAmount: num(r.gross_amount) }]));
}

export async function insertWithDerivedFee(
  values: typeof schema.salesOrders.$inferInsert,
  feeIsFinal: boolean,
  gross: number,
): Promise<void> {
  const db = getDb();
  const adminFee = feeIsFinal ? values.adminFee : await estimateFee(values.channel, gross);
  await db.insert(schema.salesOrders).values({ ...values, adminFee, feeIsFinal });
}

export type NotaListRow = {
  id: number;
  notaNo: string;
  customerName: string;
  orderDate: string;
  issuedDate: string;
  total: number;
  deposit: number;
  balance: number;
  itemCount: number;
  updatedAt: string;
  createdAt: string;
};

export async function getNotasList(): Promise<NotaListRow[]> {
  const rows = await getDb().all<Row>(sql`
    SELECT
      n.id,
      n.nota_no,
      n.customer_name,
      n.order_date,
      n.issued_date,
      n.shipping,
      n.deposit,
      n.updated_at,
      n.created_at,
      COALESCE(COUNT(i.id), 0) AS item_count,
      COALESCE(SUM(i.qty * i.price), 0) AS subtotal,
      COALESCE(SUM(MIN(i.qty * i.price, i.discount)), 0) AS discount
    FROM notas n
    LEFT JOIN nota_items i ON i.nota_id = n.id
    GROUP BY n.id
    ORDER BY n.updated_at DESC, n.id DESC
  `);
  return rows.map((r) => {
    const subtotal = num(r.subtotal);
    const discount = num(r.discount);
    const shipping = num(r.shipping);
    const total = Math.max(0, subtotal - discount + shipping);
    const deposit = Math.min(total, num(r.deposit));
    return {
      id: num(r.id),
      notaNo: str(r.nota_no),
      customerName: str(r.customer_name),
      orderDate: str(r.order_date),
      issuedDate: str(r.issued_date),
      total,
      deposit,
      balance: Math.max(0, total - deposit),
      itemCount: num(r.item_count),
      updatedAt: str(r.updated_at),
      createdAt: str(r.created_at),
    };
  });
}

export async function getNotaDetail(id: number) {
  const db = getDb();
  const [nota] = await db.select().from(schema.notas).where(eq(schema.notas.id, id)).limit(1);
  if (!nota) return null;
  const items = await db.select().from(schema.notaItems)
    .where(eq(schema.notaItems.notaId, id))
    .orderBy(schema.notaItems.sortOrder, schema.notaItems.id);
  return { nota, items };
}

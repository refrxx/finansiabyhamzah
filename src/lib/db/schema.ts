import { integer, sqliteTable, text, uniqueIndex, index } from 'drizzle-orm/sqlite-core';

export const salesOrders = sqliteTable('sales_orders', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  channel: text('channel', { enum: ['shopee', 'lazada', 'web', 'whatsapp'] }).notNull(),
  orderNo: text('order_no').notNull(),
  orderDate: text('order_date').notNull(),
  customerName: text('customer_name').notNull().default(''),
  itemsDesc: text('items_desc').notNull().default(''),
  status: text('status', { enum: ['selesai', 'dikirim', 'proses_cair', 'lunas', 'retur', 'batal'] }).notNull(),
  orderStatusRaw: text('order_status_raw'),
  grossAmount: integer('gross_amount').notNull().default(0),
  sellerVoucher: integer('seller_voucher').notNull().default(0),
  refundAmount: integer('refund_amount').notNull().default(0),
  adminFee: integer('admin_fee').notNull().default(0),
  taxAmount: integer('tax_amount').notNull().default(0),
  payoutAmount: integer('payout_amount'),
  feeIsFinal: integer('fee_is_final', { mode: 'boolean' }).notNull().default(false),
  releasedAt: text('released_at'),
  source: text('source', { enum: ['manual', 'import'] }).notNull().default('manual'),
  importBatchId: integer('import_batch_id'),
  createdAt: text('created_at').notNull(),
}, (table) => [
  uniqueIndex('uq_sales_orders_channel_order').on(table.channel, table.orderNo),
  index('idx_sales_orders_period').on(table.orderDate, table.channel),
]);

export const salesOrderFees = sqliteTable('sales_order_fees', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  orderId: integer('order_id').notNull().references(() => salesOrders.id, { onDelete: 'cascade' }),
  feeKey: text('fee_key').notNull(),
  amount: integer('amount').notNull(),
}, (table) => [uniqueIndex('uq_order_fee').on(table.orderId, table.feeKey)]);

export const productHpp = sqliteTable('product_hpp', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  productKey: text('product_key').notNull(),
  productName: text('product_name').notNull(),
  variantRaw: text('variant_raw').notNull().default(''),
  variant1: text('variant_1').notNull().default(''),
  variant2: text('variant_2').notNull().default(''),
  hpp: integer('hpp').notNull().default(0),
  unitsOverride: integer('units_override'),
  source: text('source', { enum: ['import', 'manual'] }).notNull().default('import'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => [uniqueIndex('uq_product_hpp_key').on(table.productKey)]);

export const salesOrderItems = sqliteTable('sales_order_items', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  orderId: integer('order_id').notNull().references(() => salesOrders.id, { onDelete: 'cascade' }),
  productKey: text('product_key').notNull(),
  productName: text('product_name').notNull(),
  variantRaw: text('variant_raw').notNull().default(''),
  variant1: text('variant_1').notNull().default(''),
  variant2: text('variant_2').notNull().default(''),
  qty: integer('qty').notNull().default(1),
  lineTotal: integer('line_total').notNull().default(0),
  hpp: integer('hpp').notNull().default(0),
  createdAt: text('created_at').notNull(),
}, (table) => [index('idx_sales_order_items_order').on(table.orderId), index('idx_sales_order_items_key').on(table.productKey)]);

export const costEditLog = sqliteTable('cost_edit_log', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  createdAt: text('created_at').notNull(),
  undoneAt: text('undone_at'),
  scope: text('scope').notNull(),
  filterJson: text('filter_json').notNull().default('{}'),
  keysJson: text('keys_json').notNull().default('[]'),
  editHpp: integer('edit_hpp').notNull().default(0),
  editUnits: integer('edit_units').notNull().default(0),
  hppValue: integer('hpp_value'),
  unitsValue: integer('units_value'),
  allVariants: integer('all_variants').notNull().default(0),
  overwrite: integer('overwrite').notNull().default(0),
  changedCount: integer('changed_count').notNull().default(0),
  skippedCount: integer('skipped_count').notNull().default(0),
});

export const costEditItems = sqliteTable('cost_edit_items', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  logId: integer('log_id').notNull().references(() => costEditLog.id, { onDelete: 'cascade' }),
  productKey: text('product_key').notNull(),
  hppBefore: integer('hpp_before').notNull(),
  hppAfter: integer('hpp_after').notNull(),
  unitsBefore: integer('units_before').notNull(),
  unitsAfter: integer('units_after').notNull(),
  unitsOverrideBefore: integer('units_override_before'),
  unitsOverrideAfter: integer('units_override_after'),
  updatedAtBefore: text('updated_at_before').notNull(),
}, (table) => [index('idx_cost_edit_items_log').on(table.logId)]);

export const importBatches = sqliteTable('import_batches', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  channel: text('channel').notNull(),
  kind: text('kind', { enum: ['orders', 'income'] }).notNull(),
  filename: text('filename').notNull(),
  rowTotal: integer('row_total').notNull().default(0),
  rowInserted: integer('row_inserted').notNull().default(0),
  rowUpdated: integer('row_updated').notNull().default(0),
  rowSkipped: integer('row_skipped').notNull().default(0),
  rowUnmatched: integer('row_unmatched').notNull().default(0),
  changesJson: text('changes_json').notNull().default('[]'),
  undoneAt: text('undone_at'),
  createdAt: text('created_at').notNull(),
});

export const unmatchedIncome = sqliteTable('unmatched_income', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  batchId: integer('batch_id').notNull().references(() => importBatches.id, { onDelete: 'cascade' }),
  channel: text('channel').notNull(),
  orderNo: text('order_no').notNull(),
  rawJson: text('raw_json').notNull(),
  resolvedAt: text('resolved_at'),
}, (table) => [index('idx_unmatched_order').on(table.channel, table.orderNo)]);

export const importMappings = sqliteTable('import_mappings', {
  channel: text('channel').notNull(),
  kind: text('kind', { enum: ['orders', 'income'] }).notNull(),
  mappingJson: text('mapping_json').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => [uniqueIndex('uq_import_mapping').on(table.channel, table.kind)]);

export const purchases = sqliteTable('purchases', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  poNo: text('po_no').notNull().unique(),
  supplier: text('supplier').notNull().default(''),
  itemsDesc: text('items_desc').notNull().default(''),
  qty: integer('qty').notNull().default(1),
  purchaseVia: text('purchase_via', { enum: ['shopee', 'offline'] }).notNull().default('offline'),
  paymentVia: text('payment_via', { enum: ['qris', 'transfer_bca', 'seabank_bayar_instan', 'shopeepay'] }).notNull().default('qris'),
  purchaseDate: text('purchase_date').notNull(),
  total: integer('total').notNull().default(0),
  createdAt: text('created_at').notNull(),
}, (table) => [index('idx_purchases_period').on(table.purchaseDate)]);

export const expenses = sqliteTable('expenses', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  date: text('date').notNull(),
  category: text('category', { enum: ['iklan', 'operasional_gudang', 'lainnya'] }).notNull(),
  description: text('description').notNull().default(''),
  amount: integer('amount').notNull().default(0),
  createdAt: text('created_at').notNull(),
}, (table) => [index('idx_expenses_period').on(table.date)]);

export const employees = sqliteTable('employees', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  role: text('role').notNull().default(''),
  baseSalary: integer('base_salary').notNull().default(0),
  allowance: integer('allowance').notNull().default(0),
  headcount: integer('headcount').notNull().default(1),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
});

export const payrollRuns = sqliteTable('payroll_runs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  period: text('period').notNull(),
  transferDate: text('transfer_date').notNull(),
  status: text('status', { enum: ['draft', 'dicairkan'] }).notNull(),
  total: integer('total').notNull().default(0),
  paidAt: text('paid_at'),
  createdAt: text('created_at').notNull(),
}, (table) => [index('idx_payroll_runs_period').on(table.period, table.status)]);

export const payrollItems = sqliteTable('payroll_items', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  runId: integer('run_id').notNull().references(() => payrollRuns.id, { onDelete: 'cascade' }),
  employeeId: integer('employee_id').notNull().references(() => employees.id),
  base: integer('base').notNull().default(0),
  allowance: integer('allowance').notNull().default(0),
  deduction: integer('deduction').notNull().default(0),
  net: integer('net').notNull().default(0),
  headcount: integer('headcount').notNull().default(1),
}, (table) => [uniqueIndex('uq_payroll_item').on(table.runId, table.employeeId)]);

export const notas = sqliteTable('notas', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  notaNo: text('nota_no').notNull().unique(),
  customerName: text('customer_name').notNull().default(''),
  whatsapp: text('whatsapp').notNull().default(''),
  address: text('address').notNull().default(''),
  orderDate: text('order_date').notNull().default(''),
  issuedDate: text('issued_date').notNull().default(''),
  courier: text('courier').notNull().default(''),
  paymentMethod: text('payment_method').notNull().default(''),
  bankName: text('bank_name').notNull().default(''),
  bankAccount: text('bank_account').notNull().default(''),
  shipping: integer('shipping').notNull().default(0),
  deposit: integer('deposit').notNull().default(0),
  note: text('note').notNull().default(''),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => [
  index('idx_notas_updated_at').on(table.updatedAt),
]);

export const notaItems = sqliteTable('nota_items', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  notaId: integer('nota_id').notNull().references(() => notas.id, { onDelete: 'cascade' }),
  sortOrder: integer('sort_order').notNull().default(0),
  name: text('name').notNull().default(''),
  variant: text('variant').notNull().default(''),
  qty: integer('qty').notNull().default(1),
  unit: text('unit').notNull().default('pcs'),
  price: integer('price').notNull().default(0),
  discount: integer('discount').notNull().default(0),
}, (table) => [
  index('idx_nota_items_nota_id').on(table.notaId),
]);

export type SalesOrder = typeof salesOrders.$inferSelect;
export type Purchase = typeof purchases.$inferSelect;
export type Employee = typeof employees.$inferSelect;
export type Nota = typeof notas.$inferSelect;
export type NotaItem = typeof notaItems.$inferSelect;

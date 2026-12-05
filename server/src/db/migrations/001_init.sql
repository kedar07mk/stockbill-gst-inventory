-- Connection pragmas set in connection.ts

CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')));

-- ---------- Reference ----------
CREATE TABLE states (code TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE units  (code TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE tax_rates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rate_bp INTEGER NOT NULL UNIQUE CHECK (rate_bp >= 0),
  label TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE company_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  legal_name TEXT NOT NULL, trade_name TEXT, gstin TEXT, pan TEXT,
  address_line1 TEXT, address_line2 TEXT, city TEXT,
  state_code TEXT NOT NULL REFERENCES states(code), pincode TEXT,
  phone TEXT, email TEXT,
  bank_name TEXT, bank_account_no TEXT, bank_ifsc TEXT, bank_branch TEXT,
  invoice_terms TEXT, invoice_footer TEXT,
  default_payment_terms_days INTEGER NOT NULL DEFAULT 30,
  allow_negative_stock INTEGER NOT NULL DEFAULT 0,
  allow_over_receipt INTEGER NOT NULL DEFAULT 0,
  books_locked_until TEXT
);

CREATE TABLE document_sequences (
  doc_type TEXT NOT NULL,
  fy TEXT NOT NULL,
  last_no INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (doc_type, fy)
);

-- ---------- Masters ----------
CREATE TABLE items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sku TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  description TEXT,
  hsn_code TEXT CHECK (hsn_code IS NULL OR hsn_code GLOB '[0-9][0-9][0-9][0-9]*'),
  unit TEXT NOT NULL REFERENCES units(code),
  cost_price_paise INTEGER NOT NULL DEFAULT 0 CHECK (cost_price_paise >= 0),
  selling_price_paise INTEGER NOT NULL DEFAULT 0 CHECK (selling_price_paise >= 0),
  gst_rate_bp INTEGER NOT NULL REFERENCES tax_rates(rate_bp),
  opening_stock_milli INTEGER NOT NULL DEFAULT 0 CHECK (opening_stock_milli >= 0),
  reorder_level_milli INTEGER NOT NULL DEFAULT 0 CHECK (reorder_level_milli >= 0),
  current_stock_milli INTEGER NOT NULL DEFAULT 0,
  avg_cost_paise INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_items_name ON items(name COLLATE NOCASE);
CREATE INDEX idx_items_low ON items(is_active, current_stock_milli, reorder_level_milli);

CREATE TABLE vendors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, contact_person TEXT, phone TEXT, email TEXT,
  gstin TEXT, state_code TEXT NOT NULL REFERENCES states(code),
  address_line1 TEXT, address_line2 TEXT, city TEXT, pincode TEXT,
  payment_terms_days INTEGER NOT NULL DEFAULT 30,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_vendors_name ON vendors(name COLLATE NOCASE);

CREATE TABLE customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, contact_person TEXT, phone TEXT, email TEXT,
  gstin TEXT,
  state_code TEXT NOT NULL REFERENCES states(code),
  billing_address TEXT, shipping_address TEXT, city TEXT, pincode TEXT,
  payment_terms_days INTEGER NOT NULL DEFAULT 30,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_customers_name ON customers(name COLLATE NOCASE);

-- ---------- Stock ledger (append-only) ----------
CREATE TABLE stock_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL REFERENCES items(id),
  txn_date TEXT NOT NULL,
  txn_type TEXT NOT NULL CHECK (txn_type IN ('OPENING','PURCHASE_RECEIVE','SALE_INVOICE','ADJUSTMENT','REVERSAL')),
  qty_change_milli INTEGER NOT NULL CHECK (qty_change_milli <> 0),
  unit_cost_paise INTEGER NOT NULL DEFAULT 0,
  balance_after_milli INTEGER NOT NULL,
  source_type TEXT NOT NULL,
  source_id INTEGER NOT NULL,
  source_line_id INTEGER,
  reverse_of_id INTEGER UNIQUE REFERENCES stock_ledger(id),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_ledger_item ON stock_ledger(item_id, id);
CREATE INDEX idx_ledger_source ON stock_ledger(source_type, source_id);
CREATE INDEX idx_ledger_date ON stock_ledger(txn_date);

CREATE TRIGGER trg_ledger_no_update BEFORE UPDATE ON stock_ledger
BEGIN SELECT RAISE(ABORT, 'stock_ledger is append-only'); END;
CREATE TRIGGER trg_ledger_no_delete BEFORE DELETE ON stock_ledger
BEGIN SELECT RAISE(ABORT, 'stock_ledger is append-only'); END;

CREATE TRIGGER trg_ledger_bi_balance BEFORE INSERT ON stock_ledger
WHEN NEW.balance_after_milli <>
     (SELECT current_stock_milli FROM items WHERE id = NEW.item_id) + NEW.qty_change_milli
BEGIN SELECT RAISE(ABORT, 'ledger balance mismatch'); END;

CREATE TRIGGER trg_ledger_bi_negative BEFORE INSERT ON stock_ledger
WHEN NEW.balance_after_milli < 0
 AND (SELECT allow_negative_stock FROM company_settings WHERE id = 1) = 0
BEGIN SELECT RAISE(ABORT, 'INSUFFICIENT_STOCK'); END;

CREATE TRIGGER trg_ledger_ai_sync AFTER INSERT ON stock_ledger
BEGIN
  UPDATE items SET current_stock_milli = NEW.balance_after_milli, updated_at = datetime('now')
  WHERE id = NEW.item_id;
END;

CREATE TRIGGER trg_items_guard_stock BEFORE UPDATE OF current_stock_milli ON items
WHEN NEW.current_stock_milli <> OLD.current_stock_milli
 AND NEW.current_stock_milli IS NOT
     (SELECT balance_after_milli FROM stock_ledger WHERE item_id = NEW.id ORDER BY id DESC LIMIT 1)
BEGIN SELECT RAISE(ABORT, 'current_stock can only change via stock_ledger'); END;


-- ---------- Stock adjustments ----------
CREATE TABLE stock_adjustments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  adj_number TEXT NOT NULL UNIQUE,
  adj_date TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('damaged','stocktake_audit','internal_use')),
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','void')),
  voided_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE stock_adjustment_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  adjustment_id INTEGER NOT NULL REFERENCES stock_adjustments(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL REFERENCES items(id),
  qty_change_milli INTEGER NOT NULL CHECK (qty_change_milli <> 0)
);
CREATE INDEX idx_adj_items ON stock_adjustment_items(adjustment_id);


-- ---------- Purchases ----------
CREATE TABLE purchase_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  po_number TEXT NOT NULL UNIQUE,
  vendor_id INTEGER NOT NULL REFERENCES vendors(id),
  order_date TEXT NOT NULL, expected_date TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','issued','partially_received','received','cancelled')),
  place_of_supply TEXT NOT NULL REFERENCES states(code),
  supply_type TEXT NOT NULL CHECK (supply_type IN ('intra','inter')),
  taxable_total_paise INTEGER NOT NULL DEFAULT 0,
  cgst_total_paise INTEGER NOT NULL DEFAULT 0, sgst_total_paise INTEGER NOT NULL DEFAULT 0,
  igst_total_paise INTEGER NOT NULL DEFAULT 0,
  round_off_paise INTEGER NOT NULL DEFAULT 0, total_paise INTEGER NOT NULL DEFAULT 0,
  notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_po_vendor ON purchase_orders(vendor_id);
CREATE INDEX idx_po_status ON purchase_orders(status);

CREATE TABLE purchase_order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  po_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  item_id INTEGER NOT NULL REFERENCES items(id),
  description TEXT, hsn_code TEXT, unit TEXT NOT NULL,
  qty_milli INTEGER NOT NULL CHECK (qty_milli > 0),
  qty_received_milli INTEGER NOT NULL DEFAULT 0 CHECK (qty_received_milli >= 0),
  rate_paise INTEGER NOT NULL CHECK (rate_paise >= 0),
  discount_type TEXT CHECK (discount_type IN ('percent','amount')), discount_value INTEGER NOT NULL DEFAULT 0,
  gst_rate_bp INTEGER NOT NULL,
  taxable_paise INTEGER NOT NULL, cgst_paise INTEGER NOT NULL DEFAULT 0,
  sgst_paise INTEGER NOT NULL DEFAULT 0, igst_paise INTEGER NOT NULL DEFAULT 0,
  line_total_paise INTEGER NOT NULL
);
CREATE INDEX idx_poi_po ON purchase_order_items(po_id);
CREATE INDEX idx_poi_item ON purchase_order_items(item_id);

CREATE TABLE purchase_receives (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  receive_number TEXT NOT NULL UNIQUE,
  po_id INTEGER REFERENCES purchase_orders(id),
  vendor_id INTEGER NOT NULL REFERENCES vendors(id),
  receive_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','void')),
  notes TEXT, voided_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_rcv_po ON purchase_receives(po_id);
CREATE INDEX idx_rcv_date ON purchase_receives(receive_date);
CREATE TABLE purchase_receive_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  receive_id INTEGER NOT NULL REFERENCES purchase_receives(id) ON DELETE CASCADE,
  po_item_id INTEGER REFERENCES purchase_order_items(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  qty_milli INTEGER NOT NULL CHECK (qty_milli > 0),
  rate_paise INTEGER NOT NULL CHECK (rate_paise >= 0)
);
CREATE INDEX idx_rcvi_receive ON purchase_receive_items(receive_id);

CREATE TABLE vendor_bills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bill_number TEXT NOT NULL UNIQUE,
  vendor_bill_no TEXT NOT NULL,
  vendor_id INTEGER NOT NULL REFERENCES vendors(id),
  po_id INTEGER REFERENCES purchase_orders(id),
  receive_id INTEGER REFERENCES purchase_receives(id),
  bill_date TEXT NOT NULL, due_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','void')),
  place_of_supply TEXT NOT NULL REFERENCES states(code),
  supply_type TEXT NOT NULL CHECK (supply_type IN ('intra','inter')),
  taxable_total_paise INTEGER NOT NULL, cgst_total_paise INTEGER NOT NULL DEFAULT 0,
  sgst_total_paise INTEGER NOT NULL DEFAULT 0, igst_total_paise INTEGER NOT NULL DEFAULT 0,
  round_off_paise INTEGER NOT NULL DEFAULT 0, total_paise INTEGER NOT NULL,
  amount_paid_paise INTEGER NOT NULL DEFAULT 0 CHECK (amount_paid_paise >= 0),
  notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (vendor_id, vendor_bill_no)
);
CREATE INDEX idx_bill_vendor ON vendor_bills(vendor_id);
CREATE INDEX idx_bill_due ON vendor_bills(status, due_date);
CREATE TABLE vendor_bill_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bill_id INTEGER NOT NULL REFERENCES vendor_bills(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL, item_id INTEGER REFERENCES items(id),
  description TEXT NOT NULL, hsn_code TEXT, unit TEXT,
  qty_milli INTEGER NOT NULL, rate_paise INTEGER NOT NULL,
  discount_type TEXT, discount_value INTEGER NOT NULL DEFAULT 0, gst_rate_bp INTEGER NOT NULL,
  taxable_paise INTEGER NOT NULL, cgst_paise INTEGER NOT NULL DEFAULT 0,
  sgst_paise INTEGER NOT NULL DEFAULT 0, igst_paise INTEGER NOT NULL DEFAULT 0,
  line_total_paise INTEGER NOT NULL
);
CREATE TABLE vendor_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_number TEXT NOT NULL UNIQUE,
  vendor_id INTEGER NOT NULL REFERENCES vendors(id),
  payment_date TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  mode TEXT NOT NULL CHECK (mode IN ('cash','bank_transfer','upi','cheque','other')),
  reference TEXT, notes TEXT,
  status TEXT NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded','void')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE vendor_payment_allocations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_id INTEGER NOT NULL REFERENCES vendor_payments(id) ON DELETE CASCADE,
  bill_id INTEGER NOT NULL REFERENCES vendor_bills(id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0)
);
CREATE INDEX idx_vpa_bill ON vendor_payment_allocations(bill_id);


-- ---------- Sales & Audit & Views ----------
CREATE TABLE sales_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  so_number TEXT NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  order_date TEXT NOT NULL, expected_shipment_date TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','confirmed','partially_invoiced','invoiced','cancelled')),
  place_of_supply TEXT NOT NULL REFERENCES states(code),
  supply_type TEXT NOT NULL CHECK (supply_type IN ('intra','inter')),
  discount_type TEXT CHECK (discount_type IN ('percent','amount')), discount_value INTEGER NOT NULL DEFAULT 0,
  discount_paise INTEGER NOT NULL DEFAULT 0,
  taxable_total_paise INTEGER NOT NULL DEFAULT 0,
  cgst_total_paise INTEGER NOT NULL DEFAULT 0, sgst_total_paise INTEGER NOT NULL DEFAULT 0,
  igst_total_paise INTEGER NOT NULL DEFAULT 0,
  round_off_paise INTEGER NOT NULL DEFAULT 0, total_paise INTEGER NOT NULL DEFAULT 0,
  notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_so_customer ON sales_orders(customer_id);
CREATE INDEX idx_so_status ON sales_orders(status);
CREATE TABLE sales_order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  so_id INTEGER NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  item_id INTEGER NOT NULL REFERENCES items(id),
  description TEXT, hsn_code TEXT, unit TEXT NOT NULL,
  qty_milli INTEGER NOT NULL CHECK (qty_milli > 0),
  qty_invoiced_milli INTEGER NOT NULL DEFAULT 0 CHECK (qty_invoiced_milli >= 0),
  rate_paise INTEGER NOT NULL CHECK (rate_paise >= 0),
  discount_type TEXT CHECK (discount_type IN ('percent','amount')), discount_value INTEGER NOT NULL DEFAULT 0,
  gst_rate_bp INTEGER NOT NULL,
  taxable_paise INTEGER NOT NULL, cgst_paise INTEGER NOT NULL DEFAULT 0,
  sgst_paise INTEGER NOT NULL DEFAULT 0, igst_paise INTEGER NOT NULL DEFAULT 0,
  line_total_paise INTEGER NOT NULL
);
CREATE INDEX idx_soi_so ON sales_order_items(so_id);
CREATE INDEX idx_soi_item ON sales_order_items(item_id);

CREATE TABLE invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_number TEXT UNIQUE,
  so_id INTEGER REFERENCES sales_orders(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  invoice_date TEXT NOT NULL, due_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','issued','void')),
  company_state_code TEXT NOT NULL, place_of_supply TEXT NOT NULL REFERENCES states(code),
  supply_type TEXT NOT NULL CHECK (supply_type IN ('intra','inter')),
  customer_name TEXT NOT NULL, customer_gstin TEXT, customer_billing_address TEXT, customer_shipping_address TEXT,
  discount_type TEXT CHECK (discount_type IN ('percent','amount')), discount_value INTEGER NOT NULL DEFAULT 0,
  discount_paise INTEGER NOT NULL DEFAULT 0,
  taxable_total_paise INTEGER NOT NULL DEFAULT 0,
  cgst_total_paise INTEGER NOT NULL DEFAULT 0, sgst_total_paise INTEGER NOT NULL DEFAULT 0,
  igst_total_paise INTEGER NOT NULL DEFAULT 0,
  round_off_paise INTEGER NOT NULL DEFAULT 0, total_paise INTEGER NOT NULL DEFAULT 0,
  amount_paid_paise INTEGER NOT NULL DEFAULT 0 CHECK (amount_paid_paise >= 0),
  notes TEXT, terms TEXT,
  issued_at TEXT, voided_at TEXT, void_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_inv_customer ON invoices(customer_id);
CREATE INDEX idx_inv_status_date ON invoices(status, invoice_date);
CREATE INDEX idx_inv_so ON invoices(so_id);
CREATE TABLE invoice_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  so_item_id INTEGER REFERENCES sales_order_items(id),
  item_id INTEGER NOT NULL REFERENCES items(id),
  description TEXT, hsn_code TEXT, unit TEXT NOT NULL,
  qty_milli INTEGER NOT NULL CHECK (qty_milli > 0),
  rate_paise INTEGER NOT NULL CHECK (rate_paise >= 0),
  discount_type TEXT CHECK (discount_type IN ('percent','amount')), discount_value INTEGER NOT NULL DEFAULT 0,
  line_discount_paise INTEGER NOT NULL DEFAULT 0,
  invoice_discount_share_paise INTEGER NOT NULL DEFAULT 0,
  gst_rate_bp INTEGER NOT NULL,
  taxable_paise INTEGER NOT NULL,
  cgst_paise INTEGER NOT NULL DEFAULT 0, sgst_paise INTEGER NOT NULL DEFAULT 0, igst_paise INTEGER NOT NULL DEFAULT 0,
  line_total_paise INTEGER NOT NULL
);
CREATE INDEX idx_invi_invoice ON invoice_items(invoice_id);
CREATE INDEX idx_invi_item ON invoice_items(item_id);

CREATE TRIGGER trg_invoice_no_delete_posted BEFORE DELETE ON invoices
WHEN OLD.status <> 'draft'
BEGIN SELECT RAISE(ABORT, 'Issued/void invoices cannot be deleted'); END;

CREATE TABLE payments_received (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_number TEXT NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  payment_date TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  mode TEXT NOT NULL CHECK (mode IN ('cash','bank_transfer','upi','cheque','other')),
  reference TEXT, notes TEXT,
  status TEXT NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded','void')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE payment_allocations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_id INTEGER NOT NULL REFERENCES payments_received(id) ON DELETE CASCADE,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0)
);
CREATE INDEX idx_pa_invoice ON payment_allocations(invoice_id);

CREATE TABLE activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  entity_type TEXT NOT NULL, entity_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  summary TEXT NOT NULL,
  meta_json TEXT
);
CREATE INDEX idx_activity_at ON activity_log(at DESC);

CREATE VIEW v_invoice_payment_status AS
SELECT id,
  CASE WHEN status <> 'issued' THEN NULL
       WHEN amount_paid_paise = 0 THEN 'unpaid'
       WHEN amount_paid_paise < total_paise THEN 'partially_paid'
       ELSE 'paid' END AS payment_status,
  (total_paise - amount_paid_paise) AS balance_paise,
  CASE WHEN status='issued' AND amount_paid_paise < total_paise AND due_date < date('now','localtime')
       THEN 1 ELSE 0 END AS is_overdue
FROM invoices;

CREATE VIEW v_bill_payment_status AS
SELECT id,
  CASE WHEN status <> 'open' THEN NULL
       WHEN amount_paid_paise = 0 THEN 'unpaid'
       WHEN amount_paid_paise < total_paise THEN 'partially_paid'
       ELSE 'paid' END AS payment_status,
  (total_paise - amount_paid_paise) AS balance_paise,
  CASE WHEN status='open' AND amount_paid_paise < total_paise AND due_date < date('now','localtime')
       THEN 1 ELSE 0 END AS is_overdue
FROM vendor_bills;


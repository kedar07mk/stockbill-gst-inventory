# PROJECT_PLAN.md — Industrial Inventory & GST Invoicing App ("StockBill")

> Single source of truth for all AI-assisted build phases (Cline).
> RULE FOR THE AGENT: Read this whole file before every phase. Never deviate from §3–§7 without
> asking. After finishing a phase, tick its checklist in §11 and append notes to §13.

## 0. Product Summary
Offline-first Inventory + GST Invoicing app for one industrial company, running on a Windows laptop.
Workflow modeled on Zoho Inventory India, simplified for non-technical warehouse/billing staff.
Single company, single location (warehouse), no multi-user auth in v1 (optional local PIN in Phase 5).

Design principles:
1. **Correctness over features.** Stock and GST numbers must always reconcile.
2. **Ledger is the truth.** Stock changes ONLY by appending rows to `stock_ledger`.
3. **Money = integer paise. Quantity = integer milli-units.** No floats in storage or calculation.
4. **Server is the source of truth for all calculations.** The client may preview using the shared pure
   function, but the server recomputes on save.
5. **Never delete posted documents.** Void them (reversal entries). Numbers are never reused.
6. **Zero clutter UI.** Big targets, plain words, keyboard friendly.

## 1. Tech Stack
| Layer | Choice |
|---|---|
| Runtime | Node.js 20 LTS (Windows x64), npm workspaces |
| Client | React 18, TypeScript (strict), Vite, Tailwind CSS 3, lucide-react, Recharts, React Router 6, TanStack Query 5 |
| Server | Express 4, TypeScript (run with `tsx` in dev), `better-sqlite3`, Zod validation |
| DB | SQLite file, WAL mode, `foreign_keys=ON`, SQL migration files + tiny custom migration runner |
| Shared | `shared/` package: types, Zod schemas, GST engine, money/qty helpers, Indian number-to-words |
| Tests | Vitest (shared + server services). Playwright optional in Phase 5 |
| Print/PDF | Print-optimised A4 React page (`@media print`, `@page { size: A4 }`) + "Save as PDF" via print dialog |
| Dev | `concurrently` runs server (3001) + Vite (5173, proxies `/api` → 3001) |
| Packaging (later) | Electron wrapper or `pkg`; DB at `%APPDATA%/StockBill/stockbill.db` |

No ORM: services use prepared statements in synchronous `db.transaction(...)` blocks (simple, fast,
and gives atomicity for free).

## 2. Repository Structure
```
stockbill/
├─ PROJECT_PLAN.md
├─ package.json                 # workspaces: client, server, shared; scripts below
├─ tsconfig.base.json
├─ .gitignore                   # node_modules, dist, data/*.db*
├─ data/                        # sqlite file lives here in dev (gitignored)
├─ shared/
│  └─ src/
│     ├─ money.ts               # toPaise, formatINR (en-IN), roundHalfUp
│     ├─ qty.ts                 # toMilli, fromMilli, formatQty
│     ├─ gst.ts                 # calcDocument() — pure, unit-tested (§6)
│     ├─ gstin.ts               # GSTIN regex + state-code check
│     ├─ words.ts               # amountInWordsINR (lakh/crore)
│     ├─ states.ts              # GST state codes
│     ├─ schemas/               # Zod schemas shared by client+server
│     └─ index.ts
├─ server/
│  └─ src/
│     ├─ index.ts               # boot: open db, migrate, listen
│     ├─ db/
│     │  ├─ connection.ts       # pragmas: WAL, foreign_keys, busy_timeout
│     │  ├─ migrate.ts          # runs migrations/*.sql in order, tracks in _migrations
│     │  ├─ migrations/
│     │  │  └─ 001_init.sql
│     │  └─ seed.ts             # realistic industrial seed (idempotent via --reset)
│     ├─ services/              # ALL business logic; routes stay thin
│     │  ├─ ledger.service.ts   # postLedger(), reverseLedgerForSource()
│     │  ├─ numbering.service.ts
│     │  ├─ items.service.ts
│     │  ├─ adjustments.service.ts
│     │  ├─ purchases.service.ts   # PO, receive, bill, vendor payments
│     │  ├─ sales.service.ts       # SO, invoice, customer payments
│     │  ├─ dashboard.service.ts
│     │  ├─ reports.service.ts
│     │  └─ activity.service.ts
│     ├─ routes/                # one file per resource, mounts under /api
│     ├─ middleware/            # error handler, zod validate, request logger
│     ├─ scripts/verify-stock.ts   # integrity check (§5.6)
│     └─ tests/
└─ client/
   └─ src/
      ├─ main.tsx, App.tsx, routes.tsx
      ├─ api/                   # fetch wrapper + TanStack Query hooks
      ├─ components/
      │  ├─ layout/ (Sidebar, TopBar, AppShell, PageHeader)
      │  ├─ ui/ (Button, Card, Table, Badge, Modal, Input, Select, EmptyState, Skeleton, Toast)
      │  └─ charts/
      ├─ features/ (dashboard, items, vendors, customers, adjustments, purchases, sales, reports, settings)
      ├─ print/                 # InvoicePrint.tsx, print.css
      └─ lib/ (hooks, keyboard shortcuts)
```

Root scripts: `dev`, `build`, `start`, `db:migrate`, `db:seed`, `db:reset`, `test`, `verify:stock`, `typecheck`.

## 3. Global Conventions
- **Money:** INTEGER paise. Columns end in `_paise`. API/JSON carries paise integers; UI formats as `₹1,23,456.78`.
- **Rates:** GST rate stored as basis points (`gst_rate_bp`): 18% = 1800, 2.5% = 250.
- **Quantity:** INTEGER thousandths (`_milli`): 1 pcs = 1000, 2.5 kg = 2500. Max 3 decimals.
  UI/API-for-forms may use decimals; conversion happens in `shared/qty.ts` only.
- **Dates:** business dates `TEXT 'YYYY-MM-DD'` (IST). Timestamps `TEXT` ISO-8601 UTC (`created_at`).
- **IDs:** INTEGER PK autoincrement. Human document numbers are separate (§5.5).
- **Fiscal year:** April–March, label `26-27`.
- **API errors:** `{ "error": { "code": "INSUFFICIENT_STOCK", "message": "Plain-English message", "details": {...} } }`
  with HTTP 400/404/409/422. Messages must be readable by non-technical staff.
- **Validation:** Zod at the route boundary; DB CHECK constraints as second line of defence.
- **Lists:** `?q=&page=&pageSize=&sort=&filter=` standard; responses `{ data: [], total }`.

## 4. Database Schema (`001_init.sql`)

```sql
-- Connection pragmas (set in connection.ts, not in SQL): journal_mode=WAL; foreign_keys=ON; busy_timeout=5000

CREATE TABLE _migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')));

-- ---------- Reference ----------
CREATE TABLE states (code TEXT PRIMARY KEY, name TEXT NOT NULL);          -- '29' Karnataka ...
CREATE TABLE units  (code TEXT PRIMARY KEY, name TEXT NOT NULL);          -- pcs, kg, ltr, box
CREATE TABLE tax_rates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rate_bp INTEGER NOT NULL UNIQUE CHECK (rate_bp >= 0),
  label TEXT NOT NULL,                                                    -- '18%'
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
  books_locked_until TEXT                                                  -- no postings dated <= this
);

CREATE TABLE document_sequences (
  doc_type TEXT NOT NULL,            -- PO, RCV, BILL, SO, INV, ADJ, PAY-IN, PAY-OUT
  fy TEXT NOT NULL,                  -- '26-27'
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
  cost_price_paise INTEGER NOT NULL DEFAULT 0 CHECK (cost_price_paise >= 0),      -- default purchase price
  selling_price_paise INTEGER NOT NULL DEFAULT 0 CHECK (selling_price_paise >= 0),
  gst_rate_bp INTEGER NOT NULL REFERENCES tax_rates(rate_bp),
  opening_stock_milli INTEGER NOT NULL DEFAULT 0 CHECK (opening_stock_milli >= 0), -- informational; posted as OPENING ledger row
  reorder_level_milli INTEGER NOT NULL DEFAULT 0 CHECK (reorder_level_milli >= 0),
  current_stock_milli INTEGER NOT NULL DEFAULT 0,       -- CACHE, only changeable via ledger (trigger-enforced)
  avg_cost_paise INTEGER NOT NULL DEFAULT 0,            -- moving weighted average, updated on receives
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
  gstin TEXT,                                           -- NULL => unregistered (B2C)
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
  qty_change_milli INTEGER NOT NULL CHECK (qty_change_milli <> 0),   -- + in, - out
  unit_cost_paise INTEGER NOT NULL DEFAULT 0,
  balance_after_milli INTEGER NOT NULL,
  source_type TEXT NOT NULL,        -- 'item','receive','invoice','adjustment'
  source_id INTEGER NOT NULL,
  source_line_id INTEGER,
  reverse_of_id INTEGER UNIQUE REFERENCES stock_ledger(id),          -- a row can be reversed at most once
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

-- items.current_stock_milli may only ever equal the latest ledger balance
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
  qty_change_milli INTEGER NOT NULL CHECK (qty_change_milli <> 0)    -- signed
);
CREATE INDEX idx_adj_items ON stock_adjustment_items(adjustment_id);

-- ---------- Purchases ----------
CREATE TABLE purchase_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  po_number TEXT NOT NULL UNIQUE,
  vendor_id INTEGER NOT NULL REFERENCES vendors(id),
  order_date TEXT NOT NULL, expected_date TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','issued','partially_received','received','cancelled')),
  place_of_supply TEXT NOT NULL REFERENCES states(code),            -- = company state (delivery in our state)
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
  rate_paise INTEGER NOT NULL CHECK (rate_paise >= 0)               -- ex-GST landed rate used for avg cost
);
CREATE INDEX idx_rcvi_receive ON purchase_receive_items(receive_id);

CREATE TABLE vendor_bills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bill_number TEXT NOT NULL UNIQUE,                                  -- internal
  vendor_bill_no TEXT NOT NULL,                                      -- vendor's own invoice no.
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

-- ---------- Sales ----------
CREATE TABLE sales_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  so_number TEXT NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  order_date TEXT NOT NULL, expected_shipment_date TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','confirmed','partially_invoiced','invoiced','cancelled')),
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
  invoice_number TEXT UNIQUE,                                         -- NULL while draft; <=16 chars (GST rule)
  so_id INTEGER REFERENCES sales_orders(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  invoice_date TEXT NOT NULL, due_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','issued','void')),
  -- legal snapshots (never change after issue)
  company_state_code TEXT NOT NULL, place_of_supply TEXT NOT NULL REFERENCES states(code),
  supply_type TEXT NOT NULL CHECK (supply_type IN ('intra','inter')),
  customer_name TEXT NOT NULL, customer_gstin TEXT, customer_billing_address TEXT, customer_shipping_address TEXT,
  discount_type TEXT CHECK (discount_type IN ('percent','amount')), discount_value INTEGER NOT NULL DEFAULT 0,
  discount_paise INTEGER NOT NULL DEFAULT 0,                          -- invoice-level discount resolved to paise
  taxable_total_paise INTEGER NOT NULL DEFAULT 0,
  cgst_total_paise INTEGER NOT NULL DEFAULT 0, sgst_total_paise INTEGER NOT NULL DEFAULT 0,
  igst_total_paise INTEGER NOT NULL DEFAULT 0,
  round_off_paise INTEGER NOT NULL DEFAULT 0, total_paise INTEGER NOT NULL DEFAULT 0,
  amount_paid_paise INTEGER NOT NULL DEFAULT 0 CHECK (amount_paid_paise >= 0),   -- CACHE of allocations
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

-- ---------- Audit ----------
CREATE TABLE activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  entity_type TEXT NOT NULL, entity_id INTEGER NOT NULL,
  action TEXT NOT NULL,                       -- created, updated, issued, voided, received, paid, adjusted
  summary TEXT NOT NULL,                      -- "Invoice INV/26-27/00012 issued to Sri Lakshmi Engg — ₹15,651.00"
  meta_json TEXT
);
CREATE INDEX idx_activity_at ON activity_log(at DESC);

-- ---------- Derived views ----------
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
-- v_bill_payment_status: same shape for vendor_bills.
```

Seeded reference data: all GST state codes (01–38, 97, 99 as applicable), units (pcs, kg, ltr, box),
tax_rates (0, 5, 12, 18, 28, 40 percent, with 12/28/40 flagged "check applicability").

## 5. Stock Ledger & Atomic Transaction Rules

### 5.1 Golden rules
1. Only `ledger.service.postLedger()` inserts into `stock_ledger`. It must be called inside a transaction.
2. Every business operation = ONE `db.transaction(() => {...}).immediate()` call. Any thrown error
   rolls back everything (document rows, ledger rows, qty counters, activity log, sequence number).
3. `postLedger` computes `balance_after = items.current_stock + qty_change` itself; DB triggers re-verify
   the arithmetic, block negative stock (unless `allow_negative_stock=1`), and sync `items.current_stock_milli`.
4. Corrections are NEVER updates/deletes. They are **reversal rows** (`txn_type='REVERSAL'`,
   `reverse_of_id=<original>`, `qty_change = -original`). `reverseLedgerForSource(type,id)` reverses every
   not-yet-reversed row of that source.
5. Edit of a posted document = `reverse all its ledger rows` + `rewrite lines` + `post new rows`, all in the same
   transaction ("reverse-and-repost"). If any reversal/post would cause negative stock, the whole edit fails
   with a friendly message naming the item.
6. Books lock: any operation whose document date <= `books_locked_until` is rejected (`PERIOD_LOCKED`).
7. Aggregate stock checks by `item_id` before posting (same item on multiple lines must be checked as a sum).

### 5.2 Operation matrix
| Operation | Ledger effect | Other effects (same txn) |
|---|---|---|
| Create item w/ opening stock | `+opening` (`OPENING`, source `item`) | avg_cost = cost_price |
| Post adjustment | one row per line, signed qty (`ADJUSTMENT`) | activity log |
| Void adjustment | reversals | status='void' |
| Create receive (against PO or direct) | `+qty` (`PURCHASE_RECEIVE`) per line at `rate_paise` | avg cost recalculated (§5.3); `po_item.qty_received += qty` (reject over-receipt unless setting); PO status recomputed |
| Edit receive | reverse-and-repost | recompute avg? **No**: avg only moves on new receives; PO counters re-synced |
| Void receive | reversals | PO counters decremented, PO status recomputed; **blocked if an open vendor bill references it** ("Void the bill first") |
| Issue invoice (draft→issued) | `−qty` per line (`SALE_INVOICE`), `unit_cost = avg_cost` | allocate invoice number; `so_item.qty_invoiced += qty` (reject > ordered unless equal-or-less); SO status recomputed; `issued_at` set |
| Edit issued invoice | reverse-and-repost | only if period unlocked; new total must be >= `amount_paid`; invoice number unchanged; old/new totals in activity meta |
| Void invoice | reversals | **blocked if `amount_paid > 0`** ("Delete the payment first"); `so_item.qty_invoiced` rolled back; number stays reserved; `void_reason` required |
| Draft invoice save/edit/delete | none | drafts do not touch stock; hard-deletable |
| Record payment (customer/vendor) | none | allocations ≤ payment amount; each allocation ≤ doc balance; `amount_paid` cache updated |
| Void payment | none | allocations removed (or kept w/ status void), caches recomputed |
| SO / PO create/confirm/cancel | none | cancel blocked if invoiced/received qty > 0 |

### 5.3 Moving-average cost (valuation)
On a receive line (qty `q`, rate `r`) for item with stock `s`, avg `a`:
`new_avg = s > 0 ? roundHalfUp((s*a + q*r) / (s+q)) : r` (all in integer arithmetic, `milli` scaled).
Sale/adjustment rows record the avg at the time (`unit_cost_paise`) for COGS/valuation.
Inventory value = `current_stock × avg_cost`. Known limitation (documented in UI help): voiding an old
receive reverses quantity but does not rewind the average.

### 5.4 Status derivation (recomputed in the same txn, never hand-set)
- PO: `issued` → `partially_received` (0 < Σreceived < Σordered) → `received` (Σreceived ≥ Σordered).
- SO: `confirmed` → `partially_invoiced` (0 < Σinvoiced < Σordered) → `invoiced` (Σinvoiced ≥ Σordered).
- Invoice payment status: from `v_invoice_payment_status` (Unpaid / Partially Paid / Paid / Overdue flag).

### 5.5 Document numbering (gapless, per fiscal year, allocated inside the txn)
`numbering.service.next(docType, docDate)` → `UPDATE document_sequences SET last_no=last_no+1 ... RETURNING`.
Formats: `PO/26-27/0001`, `RCV/26-27/0001`, `BILL/...`, `SO/...`, `ADJ/...`, `PAY-IN/...`, `PAY-OUT/...`,
**`INV/26-27/00001` (15 chars, ≤16 as GST requires)**. A draft invoice has `invoice_number = NULL`; the number is
allocated at issue so drafts never burn numbers. Rolled-back transactions roll back the sequence too.

### 5.6 Integrity check (`npm run verify:stock`, also a button in Settings)
For every item assert:
`items.current_stock_milli == SUM(ledger.qty_change_milli) == last ledger.balance_after_milli`,
no ledger row has an unreversed duplicate reversal, and for every issued invoice the Σ of its SALE_INVOICE
rows (net of reversals) equals Σ `invoice_items.qty`. Prints PASS/FAIL per item with a readable diff.
Run it at the end of every phase and inside the randomized test in Phase 4.

## 6. Indian GST Calculation Rules (`shared/gst.ts → calcDocument`)

### 6.1 Place of supply & tax type
- `place_of_supply` defaults to the customer's `state_code` (the ship-to state if different; allow override).
- `supply_type = (place_of_supply == company.state_code) ? 'intra' : 'inter'`.
- Intra → CGST + SGST (each half of the rate). Inter → IGST (full rate). Never both.
- Purchases: same logic using the vendor's state vs company state.
- Union Territories without legislature use UTGST (label only); v1 shows "SGST" and flags this in docs.
- Unregistered customer (no GSTIN) is B2C, same tax logic. A GSTIN, when given, must match
  `^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$` and its first two digits must equal the selected state code.

### 6.2 Algorithm (all integers; `roundHalfUp(num, den) = floor((2*num + den) / (2*den))`)
Input per line: `qty_milli, rate_paise, discount {percent(bp)|amount(paise)}, gst_rate_bp`; document-level discount;
`supply_type`.
1. `gross = roundHalfUp(qty_milli * rate_paise, 1000)`.
2. Line discount: percent → `roundHalfUp(gross * pct_bp, 10000)`; amount → `min(amount, gross)`.
   `line_net = gross − line_discount`.
3. Document discount (resolve to paise): percent → `roundHalfUp(Σline_net * pct_bp, 10000)`; amount → `min(amount, Σline_net)`.
4. **Allocate** document discount pro-rata to lines by `line_net`: `share_i = floor(D * line_net_i / Σline_net)`;
   the leftover paise (D − Σshare) go to the **last line**. (GST is charged on value after discount.)
5. `taxable_i = line_net_i − share_i`.
6. Tax per line:
   - Intra: `cgst_i = roundHalfUp(taxable_i * rate_bp, 20000)`, `sgst_i = cgst_i`, `igst_i = 0`.
   - Inter: `igst_i = roundHalfUp(taxable_i * rate_bp, 10000)`, cgst = sgst = 0.
7. `line_total_i = taxable_i + cgst_i + sgst_i + igst_i`.
8. Totals = sums of line values. `pre_round = taxable_total + cgst_total + sgst_total + igst_total`.
   `total = roundHalfUp(pre_round, 100) * 100` (nearest whole rupee); `round_off = total − pre_round` (may be negative).
9. Output also: HSN-wise summary (HSN, taxable, rate, cgst, sgst, igst) for the invoice footer, and
   amount-in-words (`Rupees Fifteen Thousand Six Hundred Fifty-One Only`, lakh/crore system).

### 6.3 Mandatory unit-test fixtures
Fixture: Line A: 10 pcs × ₹1,000.00, 5% line discount, 18%. Line B: 2 pcs × ₹2,500.00, no discount, 12%.
Invoice discount: flat ₹1,000.00.
- line_net: A = 9,50,000 paise; B = 5,00,000. Σ = 14,50,000.
- shares: A = floor(1,00,000 × 9,50,000 / 14,50,000) = 65,517; B = 34,483. Taxable: A = 8,84,483; B = 4,65,517.
- **Intra (company KA, customer KA):** A cgst = sgst = 79,603; B cgst = sgst = 27,931.
  taxable 13,500.00; CGST 1,075.34; SGST 1,075.34; pre-round 15,650.68; **total ₹15,651.00; round-off +0.32**.
- **Inter (customer TN):** A igst = 1,59,207; B igst = 55,862. IGST 2,150.69; pre-round 15,650.69;
  **total ₹15,651.00; round-off +0.31**.
Also test: 0% items, percent invoice discount, discount > subtotal (clamped), qty 2.5 kg, single line,
odd bp (250), and `Σ shares == D` always (property test with random inputs).

## 7. Document Lifecycles (UI-visible statuses)
- **Purchases:** Vendor → PO (Draft → Issued) → Receive (stock +) → Vendor Bill (Open; Unpaid/Partial/Paid) → Payment Made.
  Bill creation can pre-fill from a receive (Phase 3). Bills do not touch stock; they feed ITC in the GST Summary.
- **Sales:** Customer → SO (Draft → Confirmed) → Invoice (Draft → Issued, stock −) → Payment Received.
  Invoice can also be created without an SO. "To Be Invoiced" = confirmed/partially-invoiced SOs with remaining qty.
- **Adjustments:** posted immediately; correction by voiding and re-entering.

## 8. API Surface (all under `/api`)
`GET /dashboard/summary|top-selling?by=qty|value&period=30d|top-stocked?by=qty|value|so-summary|receive-history|pending|activities`
`GET /search?q=` (items, customers, vendors, documents by number) · `GET/PUT /settings`
CRUD: `/items`, `/vendors`, `/customers` (soft-delete via `is_active`) · `GET /items/:id/ledger`
`/adjustments` (POST, GET, POST `:id/void`)
`/purchase-orders` (+ `/:id/issue`, `/:id/cancel`, `/:id/receive`) · `/purchase-receives` (+ `/:id/void`)
`/vendor-bills` (+ void) · `/vendor-payments` (+ void)
`/sales-orders` (+ `/:id/confirm`, `/:id/cancel`, `/:id/invoice`) · `/invoices` (+ `/:id/issue`, `/:id/void`, `GET /:id/print-data`)
`/payments-received` (+ void) · `POST /calc/document` (preview using shared engine)
`/reports/inventory-valuation|low-stock|sales-summary|gst-summary?from=&to=&format=csv`
`POST /admin/verify-stock`

## 9. Dashboard Data Definitions
- **Top Selling Items:** Σ issued, non-void invoice_items over last 30 days (selectable), by qty or taxable value, top 5.
- **Top Stocked Items:** top 5 active items by `current_stock_milli` or by `current_stock × avg_cost`; toggle Quantity/Value.
- **Sales Order Summary:** counts and value by SO status (+ last 6 months confirmed value trend).
- **Receive History:** non-void receives per week for 8 weeks (count and Σ qty).
- **Pending Actions:** `To Be Invoiced` (SO confirmed/partially_invoiced), `To Be Received` (PO issued/partially_received),
  `Below Reorder Level` (`is_active AND reorder_level_milli > 0 AND current_stock_milli <= reorder_level_milli`).
  Each is a link: `/sales/orders?filter=to-be-invoiced`, `/purchases/orders?filter=to-be-received`, `/items?filter=low-stock`.
- **Recent Activities:** last 15 `activity_log` rows.

## 10. UX Rules for Non-Technical Users
- Base font 16px; tables 15px; touch/click targets ≥ 44px; visible focus ring on everything.
- Plain words: "Stock In", "Stock Out", "Bill Customer", not accounting jargon. Status shown as coloured badge + text (never colour alone).
- Keyboard: `/` focuses global search, `Ctrl+K` opens Quick Create, `N` new on list pages, `Enter` opens row, arrow keys move table focus,
  `Ctrl+S` saves forms, `Esc` closes modals. Line-item tables support Tab/Enter to move to next cell and auto-add a row.
- Every list page: search, status filter chips, empty state with a primary action, skeleton loading, friendly error with Retry.
- Destructive actions use a confirm modal with the consequence in plain English ("This will put 10 pcs back into stock.").
- Currency `₹` with Indian grouping (`₹1,23,456.78`); quantities show unit.
- Forms: validation inline, never lose typed data on error; GSTIN auto-uppercase and validated live.
- Palette: neutral slate + one brand blue; green/amber/red only for status.

## 11. Build Roadmap (tick as you go)

### Phase 1 — Foundation, Schema, Shell, Live Dashboard
Scope: monorepo scaffold, migrations (§4), shared helpers incl. **GST engine + tests**, realistic seed, API for dashboard/search/settings,
Sidebar + TopBar + Dashboard, placeholder routes for all modules.
Verify:
- [x] `npm install && npm run db:reset && npm run dev` starts both servers on a clean Windows machine.
- [x] `npm test` passes, including the §6.3 fixtures.
- [x] `npm run verify:stock` prints PASS for all seeded items.
- [x] Attempting `UPDATE stock_ledger ...`/`DELETE` in sqlite shell is rejected by triggers.
- [x] Dashboard shows seeded KPIs, both charts toggle Quantity/Value, Pending Actions counts match raw SQL counts, items link works, activity feed populated.
- [x] Global search finds an item by SKU and a customer by name; `+` menu lists all create actions.


### Phase 2 — Items, Vendors, Customers, Stock Adjustments, Ledger
Scope: full CRUD UIs with validation (GSTIN/HSN/state), opening stock posting, item detail page with ledger tab, stock adjustment form + void, low-stock filter, Settings (company profile, tax rates, numbering preview).
Verify:
- [ ] Creating an item with opening stock 50 creates one OPENING ledger row and current stock = 50.
- [ ] Adjustment −5 (Damaged) → stock 45, ledger shows reason; void restores 50 via REVERSAL row.
- [ ] Adjustment that would go below 0 is refused with a plain-English message.
- [ ] Invalid GSTIN / state mismatch rejected. Duplicate SKU rejected (case-insensitive).
- [ ] `verify:stock` PASS after each scenario.

### Phase 3 — Purchases
Scope: PO create/issue/cancel (line editor using shared calc), Receive (partial, multiple, over-receipt guard), moving-average cost, Vendor Bills (from receive), Vendor Payments with allocation, void flows, "To Be Received" filter.
Verify:
- [ ] PO 100 pcs → receive 40 then 60: stock +100, PO statuses Issued → Partially Received → Received.
- [ ] Voiding a receive reverses stock and reopens PO; blocked if an open bill exists.
- [ ] Edit receive (reverse-and-repost) leaves ledger consistent; negative-stock edit blocked.
- [ ] Avg cost matches hand-calculated example. Bill payments: partial → paid, allocation ≤ balance enforced.
- [ ] `verify:stock` PASS.

### Phase 4 — Sales & GST Invoicing
Scope: SO flow, invoice draft/issue/edit/void, gapless numbering, stock deduction, intra/inter tax, discounts, HSN summary, A4 print/PDF page with amount in words, payments received & allocation, payment statuses, "To Be Invoiced".
Verify:
- [ ] Fixture invoice in UI equals §6.3 totals (intra and inter) to the paisa.
- [ ] Issue invoice with stock < qty → refused; issue succeeds when sufficient; stock deducted exactly once.
- [ ] Void invoice restores stock; invoice with payment cannot be voided until payment is removed.
- [ ] Partial SO invoicing: SO moves Confirmed → Partially Invoiced → Invoiced.
- [ ] Randomized test: 500 random operations (receive/issue/edit/void/adjust) → `verify:stock` PASS and no negative stock.
- [ ] Printed A4 invoice is single/multi-page clean, shows GSTIN, POS, HSN table, bank details, terms, signatory.

### Phase 5 — Reports, Hardening, Packaging
Scope: Inventory Valuation, Low Stock Alert, Sales Summary, GST Summary (outward by rate/HSN/type, ITC from bills, net payable), CSV export + print; backups, DB integrity UI, optional PIN lock, Electron/installer packaging, README for operators.
Verify:
- [ ] Valuation total equals Σ(stock × avg cost) from SQL. GST Summary output tax equals Σ issued invoice taxes for the period (voids excluded).
- [ ] CSV opens correctly in Excel (UTF-8 BOM, ₹ amounts as numbers).
- [ ] Automatic daily DB backup (keep last 14) and "Restore from backup" tested.
- [ ] Installer/portable build runs on a clean Windows laptop offline.

## 12. Assumptions & Out of Scope (v1)
Single company/warehouse; no batch/serial tracking; no multi-currency; no TDS/TCS; no credit notes/debit notes
(planned post-v1: return flows via REVERSAL-like documents); no e-invoice IRN/QR or e-way bill generation
(schema has room; check applicable thresholds); no GSTR JSON export; no user roles (optional PIN only).
GST rates are configurable data, not code; confirm applicable rates with your tax advisor.

## 13. Agent Working Log
(Cline: append dated notes here after each phase: what was built, deviations, known issues.)
- **2026-12-05 (Phase 1 Complete):**
- **2026-12-09 (Phase 2 Stages 1–2):** Added shared Zod schemas (`itemInputSchema`, `partyInputSchema`, `adjustmentInputSchema`, `companySettingsSchema`, `listQuerySchema`, `Paginated<T>`) with tests; built `server/src/lib/list.ts`, `validate.middleware.ts`, `AppError` in `error.middleware.ts`, and Items/Vendors/Customers services & routes with gate tests. `npm run typecheck && npm test` passed (27/27 tests).
- **2026-12-09 (Phase 2 Stage 3):** Built Stock Adjustments service & routes (`POST /api/stock-adjustments`, `GET`, `GET /:id`, `POST /:id/void`) with period-lock check, per-item aggregation, `INSUFFICIENT_STOCK` rollback without burning sequence numbers, and `REVERSAL` voiding. Gate tests passed.
- **2026-12-09 (Phase 2 Stage 4):** Implemented `GET/PUT /api/settings`, `GET/POST/PATCH /api/tax-rates`, `GET /api/numbering/preview`, and `POST /api/admin/verify-stock` with gate tests.
  - **Phase 2 API Endpoints (for Client):**
    - `GET /api/items?q&filter=all|low-stock|out-of-stock|inactive&page&pageSize&sort` → `Paginated<Item & { stock_value_paise }>`
    - `GET /api/items/:id` → `{ data: Item & { stock_value_paise, has_movements, last_movement_at } }`
    - `GET /api/items/:id/ledger?page&pageSize` → `Paginated<LedgerRow & { source_label }>`
    - `POST /api/items` (`ItemInput`) → `201 { data: Item }` | `409 DUPLICATE_SKU`
    - `PUT /api/items/:id` (`ItemInput`) → `{ data: Item }` | `409 UNIT_LOCKED | OPENING_STOCK_LOCKED`
    - `DELETE /api/items/:id` → `{ data: Item, warning?: 'HAS_STOCK', stock_milli }` | `POST /api/items/:id/activate` → `{ data: Item }`
    - `GET /api/vendors|customers?q&filter=active|inactive|all&page&pageSize&sort` → `Paginated<Vendor|Customer>`
    - `GET /api/vendors|customers/:id` → `{ data: Party & { has_documents } }`
    - `POST /api/vendors|customers` (`VendorInput|CustomerInput`) → `201 { data, warnings }` | `409 DUPLICATE_PARTY`
    - `PUT /api/vendors|customers/:id` → `{ data, warnings }` | `DELETE /:id` & `POST /:id/activate` → `{ data }`
    - `GET /api/stock-adjustments?q&reason&from&to&status&page&pageSize` → `Paginated<Adj & { line_count, net_qty_milli }>`
    - `GET /api/stock-adjustments/:id` → `{ data: Adj & { lines, ledger_rows } }`
    - `POST /api/stock-adjustments` (`AdjustmentInput`) → `201 { data: Adj }` | `422 PERIOD_LOCKED | INSUFFICIENT_STOCK`
    - `POST /api/stock-adjustments/:id/void` → `{ data: Adj }` | `409 ALREADY_VOID`
    - `GET /api/settings` → `{ data: CompanySettings }` | `PUT /api/settings` (`CompanySettingsInput`) → `{ data, warnings }`
    - `GET /api/tax-rates` → `{ data: TaxRate[] }` | `POST /api/tax-rates` (`{ rate_bp }`) → `201 { data }` | `PATCH /api/tax-rates/:id` → `{ data }`
    - `GET /api/numbering/preview?date=YYYY-MM-DD` → `{ data: { fy, preview } }`
    - `POST /api/admin/verify-stock` → `{ data: { status, items, invoice_issues } }`
  - Built full monorepo with `shared`, `server`, and `client` workspaces using npm workspaces and TypeScript strict.
  - Implemented `shared` package: `money.ts` (roundHalfUp, formatINR), `qty.ts` (milli conversions), `gst.ts` (exact §6 calculation engine with line and doc-level discounts, pro-rata allocation, intra/inter tax, round-off, HSN summary), `gstin.ts`, `states.ts`, `words.ts` (Indian number-to-words with lakh/crore support). Comprehensive Vitest suite passing all tests including §6.3 fixtures.
  - Implemented SQLite database schema in `001_init.sql` verbatim per §4 with append-only ledger triggers, stock guards, and payment status views.
  - Implemented realistic industrial seed (`seed.ts`) with Shree Ganesh Industrial Supplies Pvt Ltd, 24 industrial items across all GST rates, 8 vendors, 10 customers, and historical documents.
  - Implemented ledger service (`ledger.service.ts`) with `postLedger()` and stock integrity check script (`verify-stock.ts`).
  - Implemented Express API for health, company settings, search, and dashboard summary/analytics exactly per §9.
  - Implemented React client UI with Tailwind CSS, AppShell (collapsible Sidebar + TopBar with Quick Create & search), and Live Dashboard featuring KPI cards, Recharts top-selling items, top-stocked quantity/value toggle, pending actions panel with deep links, and recent activities feed.
  - All quality gates (`npm test`, `npm run verify:stock`, `npm run typecheck`, `npm run build`, `npm run db:reset`) pass successfully.

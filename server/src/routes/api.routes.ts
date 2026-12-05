import { Router } from 'express';
import db from '../db/connection.js';
import {
  getDashboardSummary,
  getTopSelling,
  getTopStocked,
  getSOSummary,
  getReceiveHistory,
  getPendingActions,
  getActivities,
} from '../services/dashboard.service.js';

const router = Router();

router.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

router.get('/settings', (req, res) => {
  const settings = db.prepare('SELECT * FROM company_settings WHERE id = 1').get();
  res.json({ data: settings });
});

router.put('/settings', (req, res) => {
  res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Company settings update coming in Phase 2' } });
});

router.get('/search', (req, res) => {
  const q = `%${(req.query.q as string || '').trim()}%`;
  if (q === '%%') {
    return res.json({ data: { items: [], customers: [], vendors: [], documents: [] } });
  }

  const items = db.prepare('SELECT id, sku, name, current_stock_milli, unit FROM items WHERE (sku LIKE ? OR name LIKE ?) AND is_active = 1 LIMIT 5').all(q, q);
  const customers = db.prepare('SELECT id, name, gstin, city FROM customers WHERE (name LIKE ? OR phone LIKE ?) AND is_active = 1 LIMIT 5').all(q, q);
  const vendors = db.prepare('SELECT id, name, gstin, city FROM vendors WHERE (name LIKE ? OR phone LIKE ?) AND is_active = 1 LIMIT 5').all(q, q);
  
  const invoices = db.prepare('SELECT id, invoice_number as number, customer_name, total_paise, status FROM invoices WHERE invoice_number LIKE ? LIMIT 5').all(q);
  const pos = db.prepare('SELECT id, po_number as number, status FROM purchase_orders WHERE po_number LIKE ? LIMIT 5').all(q);
  const sos = db.prepare('SELECT id, so_number as number, status FROM sales_orders WHERE so_number LIKE ? LIMIT 5').all(q);

  res.json({
    data: {
      items,
      customers,
      vendors,
      documents: [...invoices, ...pos, ...sos],
    },
  });
});

// Dashboard routes
router.get('/dashboard/summary', (req, res) => {
  res.json({ data: getDashboardSummary() });
});

router.get('/dashboard/top-selling', (req, res) => {
  const by = (req.query.by as 'qty' | 'value') || 'qty';
  res.json({ data: getTopSelling(by) });
});

router.get('/dashboard/top-stocked', (req, res) => {
  const by = (req.query.by as 'qty' | 'value') || 'qty';
  res.json({ data: getTopStocked(by) });
});

router.get('/dashboard/so-summary', (req, res) => {
  res.json({ data: getSOSummary() });
});

router.get('/dashboard/receive-history', (req, res) => {
  res.json({ data: getReceiveHistory() });
});

router.get('/dashboard/pending', (req, res) => {
  res.json({ data: getPendingActions() });
});

router.get('/dashboard/activities', (req, res) => {
  const limit = Number(req.query.limit) || 15;
  res.json({ data: getActivities(limit) });
});

export default router;

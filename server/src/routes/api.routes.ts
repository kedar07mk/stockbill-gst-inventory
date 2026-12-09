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
import { companySettingsSchema } from 'stockbill-shared';
import { z } from 'zod';
import { validateBody } from '../middleware/validate.middleware.js';
import * as settingsService from '../services/settings.service.js';
import * as taxRatesService from '../services/taxRates.service.js';
import * as numberingService from '../services/numbering.service.js';
import * as adminService from '../services/admin.service.js';
import itemsRouter from './items.routes.js';
import vendorsRouter from './vendors.routes.js';
import customersRouter from './customers.routes.js';
import adjustmentsRouter from './adjustments.routes.js';

const router = Router();

router.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

router.get('/settings', (req, res) => {
  res.json({ data: settingsService.getSettings() });
});

router.put('/settings', validateBody(companySettingsSchema), (req, res) => {
  res.json(settingsService.updateSettings(req.body));
});

router.get('/tax-rates', (req, res) => {
  res.json({ data: taxRatesService.listTaxRates() });
});

router.post(
  '/tax-rates',
  validateBody(z.object({ rate_bp: z.number().int().min(0) })),
  (req, res) => {
    res.status(201).json({ data: taxRatesService.createTaxRate(req.body.rate_bp) });
  }
);

router.patch('/tax-rates/:id', (req, res) => {
  const id = Number(req.params.id);
  res.json({ data: taxRatesService.toggleTaxRate(id) });
});

router.get('/numbering/preview', (req, res) => {
  const date = typeof req.query.date === 'string' ? req.query.date : undefined;
  res.json({ data: numberingService.previewNextDocNumbers(date) });
});

router.post('/admin/verify-stock', (req, res) => {
  res.json({ data: adminService.verifyStock() });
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

router.use('/items', itemsRouter);
router.use('/vendors', vendorsRouter);
router.use('/customers', customersRouter);
router.use('/stock-adjustments', adjustmentsRouter);

export default router;

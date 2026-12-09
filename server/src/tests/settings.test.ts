import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { GST_STATES, companySettingsSchema } from 'stockbill-shared';

const { testDbHolder } = vi.hoisted(() => ({
  testDbHolder: { db: null as any },
}));

vi.mock('../db/connection.js', () => ({
  default: new Proxy(
    {},
    {
      get(_target, prop) {
        const target = testDbHolder.db;
        const val = target[prop];
        return typeof val === 'function' ? val.bind(target) : val;
      },
    }
  ),
}));

import * as settingsService from '../services/settings.service.js';
import * as taxRatesService from '../services/taxRates.service.js';
import * as numberingService from '../services/numbering.service.js';
import * as adminService from '../services/admin.service.js';
import * as itemsService from '../services/items.service.js';

describe('Settings, Tax Rates, Numbering Preview & Verify-Stock (Stage 4 Gate)', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    testDbHolder.db = db;

    const sql = fs.readFileSync(
      path.resolve(__dirname, '../db/migrations/001_init.sql'),
      'utf8'
    );
    db.exec(sql);

    const insertState = db.prepare('INSERT OR IGNORE INTO states (code, name) VALUES (?, ?)');
    for (const [code, name] of Object.entries(GST_STATES)) {
      insertState.run(code, name);
    }
    db.prepare('INSERT OR IGNORE INTO units (code, name) VALUES (?, ?)').run('pcs', 'Pieces');
    db.prepare('INSERT OR IGNORE INTO tax_rates (rate_bp, label, is_active) VALUES (?, ?, ?)').run(1800, '18%', 1);
    db.prepare(
      'INSERT INTO company_settings (id, legal_name, state_code, allow_negative_stock, allow_over_receipt) VALUES (1, ?, ?, 0, 0)'
    ).run('Test Co', '29');
  });

  afterEach(() => {
    db.close();
  });

  it('updates settings, warns on state change, and logs activity', () => {
    const input = companySettingsSchema.parse({
      legal_name: 'Apex Industrial Pvt Ltd',
      gstin: '33AABCU9603R1ZM',
      pan: 'AABCU9603R',
      state_code: '33',
      default_payment_terms_days: 45,
      allow_negative_stock: false,
      allow_over_receipt: true,
    });

    const res = settingsService.updateSettings(input);
    expect(res.data.legal_name).toBe('Apex Industrial Pvt Ltd');
    expect(res.warnings.length).toBe(1);

    const log: any = db.prepare("SELECT * FROM activity_log WHERE entity_type = 'settings'").get();
    expect(log.summary).toBe('Settings changed');
  });

  it('adds tax rate and prevents deactivating the last active rate', () => {
    const added = taxRatesService.createTaxRate(250);
    expect(added.label).toBe('2.5%');

    const rates = taxRatesService.listTaxRates();
    expect(rates).toHaveLength(2);

    // Deactivate 2.5%
    const deactivated = taxRatesService.toggleTaxRate(added.id);
    expect(deactivated.is_active).toBe(0);

    // Cannot deactivate 18% (last active)
    const rate18 = rates.find((r) => r.rate_bp === 1800)!;
    expect(() => taxRatesService.toggleTaxRate(rate18.id)).toThrow(/last active/i);
  });

  it('numbering preview does not consume sequences', () => {
    const p1 = numberingService.previewNextDocNumbers('2026-12-09');
    expect(p1.fy).toBe('26-27');
    expect(p1.preview.ADJ).toBe('ADJ/26-27/0001');
    expect(p1.preview.INV).toBe('INV/26-27/00001');

    const seqCount: any = db.prepare('SELECT COUNT(*) as cnt FROM document_sequences').get();
    expect(seqCount.cnt).toBe(0);
  });

  it('verify-stock returns PASS for consistent items', () => {
    itemsService.createItem({
      name: 'Bolt',
      sku: 'B-1',
      unit: 'pcs',
      cost_price_paise: 100,
      selling_price_paise: 200,
      gst_rate_bp: 1800,
      opening_stock_milli: 5000,
      reorder_level_milli: 0,
    });

    const report = adminService.verifyStock();
    expect(report.status).toBe('PASS');
    expect(report.items[0].status).toBe('PASS');
    expect(report.items[0].diff_milli).toBe(0);
  });
});

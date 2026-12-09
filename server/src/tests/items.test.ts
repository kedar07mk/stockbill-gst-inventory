import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { GST_STATES } from 'stockbill-shared';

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

import * as itemsService from '../services/items.service.js';
import { postLedger } from '../services/ledger.service.js';

describe('Items Service (Stage 2 Gate)', () => {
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
    db.prepare('INSERT OR IGNORE INTO units (code, name) VALUES (?, ?)').run('kg', 'Kilograms');
    db.prepare('INSERT OR IGNORE INTO tax_rates (rate_bp, label, is_active) VALUES (?, ?, ?)').run(1800, '18%', 1);
    db.prepare(
      'INSERT INTO company_settings (id, legal_name, state_code, allow_negative_stock, allow_over_receipt) VALUES (1, ?, ?, 0, 0)'
    ).run('Test Co', '29');
  });

  afterEach(() => {
    db.close();
  });

  it('creates item with opening stock and posts OPENING ledger row', () => {
    const item = itemsService.createItem({
      name: 'Hex Bolt M10',
      sku: 'HB-M10',
      unit: 'pcs',
      cost_price_paise: 1000,
      selling_price_paise: 1500,
      gst_rate_bp: 1800,
      opening_stock_milli: 50000,
      reorder_level_milli: 10000,
    });

    expect(item.current_stock_milli).toBe(50000);
    expect(item.avg_cost_paise).toBe(1000);
    expect(item.stock_value_paise).toBe(50000);

    const ledger = itemsService.getItemLedger(item.id, { page: 1, pageSize: 20, q: '' });
    expect(ledger.total).toBe(1);
    expect(ledger.data[0].txn_type).toBe('OPENING');
    expect(ledger.data[0].source_label).toBe('Opening stock');
  });

  it('rejects duplicate SKU in different case with 409 DUPLICATE_SKU', () => {
    itemsService.createItem({
      name: 'Bolt 1',
      sku: 'SKU-001',
      unit: 'pcs',
      cost_price_paise: 100,
      selling_price_paise: 200,
      gst_rate_bp: 1800,
      opening_stock_milli: 0,
      reorder_level_milli: 0,
    });

    expect(() =>
      itemsService.createItem({
        name: 'Bolt 2',
        sku: 'sku-001',
        unit: 'pcs',
        cost_price_paise: 100,
        selling_price_paise: 200,
        gst_rate_bp: 1800,
        opening_stock_milli: 0,
        reorder_level_milli: 0,
      })
    ).toThrow(/already exists/i);
  });

  it('locks unit after non-OPENING ledger row and prevents PUT from changing stock', () => {
    const item = itemsService.createItem({
      name: 'Steel Rod',
      sku: 'SR-01',
      unit: 'pcs',
      cost_price_paise: 5000,
      selling_price_paise: 7000,
      gst_rate_bp: 1800,
      opening_stock_milli: 10000,
      reorder_level_milli: 2000,
    });

    // Editing opening stock before any non-OPENING movement is allowed
    const updated1 = itemsService.updateItem(item.id, {
      name: 'Steel Rod',
      sku: 'SR-01',
      unit: 'pcs',
      cost_price_paise: 5000,
      selling_price_paise: 7000,
      gst_rate_bp: 1800,
      opening_stock_milli: 15000,
      reorder_level_milli: 2000,
    });
    expect(updated1.current_stock_milli).toBe(15000);

    // Post a non-OPENING movement
    db.transaction(() => {
      postLedger({
        item_id: item.id,
        txn_date: '2026-12-09',
        txn_type: 'ADJUSTMENT',
        qty_change_milli: -5000,
        unit_cost_paise: 5000,
        source_type: 'adjustment',
        source_id: 999,
      });
    }).immediate();

    // Unit change must fail with UNIT_LOCKED
    expect(() =>
      itemsService.updateItem(item.id, {
        name: 'Steel Rod',
        sku: 'SR-01',
        unit: 'kg',
        cost_price_paise: 5000,
        selling_price_paise: 7000,
        gst_rate_bp: 1800,
        opening_stock_milli: 15000,
        reorder_level_milli: 2000,
      })
    ).toThrow(/unit cannot be changed/i);

    // Opening stock change must fail with OPENING_STOCK_LOCKED
    expect(() =>
      itemsService.updateItem(item.id, {
        name: 'Steel Rod',
        sku: 'SR-01',
        unit: 'pcs',
        cost_price_paise: 5000,
        selling_price_paise: 7000,
        gst_rate_bp: 1800,
        opening_stock_milli: 20000,
        reorder_level_milli: 2000,
      })
    ).toThrow(/Use Stock Adjustments/i);
  });

  it('low-stock filter matches raw SQL count', () => {
    itemsService.createItem({
      name: 'Low Item',
      sku: 'LOW-1',
      unit: 'pcs',
      cost_price_paise: 100,
      selling_price_paise: 200,
      gst_rate_bp: 1800,
      opening_stock_milli: 5000,
      reorder_level_milli: 5000,
    });
    itemsService.createItem({
      name: 'Healthy Item',
      sku: 'OK-1',
      unit: 'pcs',
      cost_price_paise: 100,
      selling_price_paise: 200,
      gst_rate_bp: 1800,
      opening_stock_milli: 10000,
      reorder_level_milli: 5000,
    });

    const list = itemsService.listItems({ page: 1, pageSize: 20, q: '', filter: 'low-stock' });
    const raw: any = db
      .prepare(
        'SELECT COUNT(*) as cnt FROM items WHERE is_active = 1 AND reorder_level_milli > 0 AND current_stock_milli <= reorder_level_milli'
      )
      .get();
    expect(list.total).toBe(raw.cnt);
    expect(list.total).toBe(1);
  });
});

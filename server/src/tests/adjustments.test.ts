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
import * as adjustmentsService from '../services/adjustments.service.js';
import * as dashboardService from '../services/dashboard.service.js';

function assertStockIntegrity(db: Database.Database) {
  const items: any[] = db.prepare('SELECT id, current_stock_milli FROM items').all();
  for (const item of items) {
    const sumRow: any = db
      .prepare('SELECT COALESCE(SUM(qty_change_milli), 0) as total FROM stock_ledger WHERE item_id = ?')
      .get(item.id);
    expect(item.current_stock_milli).toBe(sumRow.total);

    const lastRow: any = db
      .prepare('SELECT balance_after_milli FROM stock_ledger WHERE item_id = ? ORDER BY id DESC LIMIT 1')
      .get(item.id);
    if (lastRow) {
      expect(item.current_stock_milli).toBe(lastRow.balance_after_milli);
    }
  }
}

describe('Stock Adjustments Service (Stage 3 Gate)', () => {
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

  it('rolls back multi-line adjustment on failing line without burning sequence number', () => {
    const itemA = itemsService.createItem({
      name: 'Item A',
      sku: 'A-1',
      unit: 'pcs',
      cost_price_paise: 1000,
      selling_price_paise: 1500,
      gst_rate_bp: 1800,
      opening_stock_milli: 10000,
      reorder_level_milli: 5000,
    });
    const itemB = itemsService.createItem({
      name: 'Item B',
      sku: 'B-1',
      unit: 'pcs',
      cost_price_paise: 1000,
      selling_price_paise: 1500,
      gst_rate_bp: 1800,
      opening_stock_milli: 2000,
      reorder_level_milli: 1000,
    });

    expect(() =>
      adjustmentsService.createAdjustment({
        adj_date: '2026-12-09',
        reason: 'damaged',
        lines: [
          { item_id: itemA.id, direction: 'decrease', qty_milli: 5000 },
          { item_id: itemB.id, direction: 'decrease', qty_milli: 5000 }, // exceeds 2000
        ],
      })
    ).toThrow(/Insufficient stock/i);

    expect(itemsService.getItemById(itemA.id).current_stock_milli).toBe(10000);
    expect(itemsService.getItemById(itemB.id).current_stock_milli).toBe(2000);
    const seq = db.prepare("SELECT * FROM document_sequences WHERE doc_type = 'ADJ'").get();
    expect(seq).toBeUndefined();
    assertStockIntegrity(db);
  });

  it('posts adjustment, voids via REVERSAL, rejects second void, and updates dashboard', () => {
    const item = itemsService.createItem({
      name: 'Bolt M10',
      sku: 'BM-10',
      unit: 'pcs',
      cost_price_paise: 1000,
      selling_price_paise: 1500,
      gst_rate_bp: 1800,
      opening_stock_milli: 10000,
      reorder_level_milli: 6000,
    });

    const adj = adjustmentsService.createAdjustment({
      adj_date: '2026-12-09',
      reason: 'damaged',
      notes: 'Rusted',
      lines: [{ item_id: item.id, direction: 'decrease', qty_milli: 5000 }],
    });

    expect(adj.adj_number).toBe('ADJ/26-27/0001');
    expect(itemsService.getItemById(item.id).current_stock_milli).toBe(5000);
    expect(dashboardService.getPendingActions().below_reorder).toBe(1);
    expect(dashboardService.getTopStocked('qty').length).toBe(1);
    assertStockIntegrity(db);

    const voided = adjustmentsService.voidAdjustment(adj.id);
    expect(voided.status).toBe('void');
    expect(itemsService.getItemById(item.id).current_stock_milli).toBe(10000);
    expect(dashboardService.getPendingActions().below_reorder).toBe(0);
    assertStockIntegrity(db);

    expect(() => adjustmentsService.voidAdjustment(adj.id)).toThrow(/already void/i);
  });

  it('rejects adjustment in locked period', () => {
    db.prepare("UPDATE company_settings SET books_locked_until = '2026-11-30' WHERE id = 1").run();
    const item = itemsService.createItem({
      name: 'Bolt',
      sku: 'B-1',
      unit: 'pcs',
      cost_price_paise: 100,
      selling_price_paise: 200,
      gst_rate_bp: 1800,
      opening_stock_milli: 5000,
      reorder_level_milli: 0,
    });

    expect(() =>
      adjustmentsService.createAdjustment({
        adj_date: '2026-11-30',
        reason: 'stocktake_audit',
        lines: [{ item_id: item.id, direction: 'increase', qty_milli: 1000 }],
      })
    ).toThrow(/Books are locked/i);
    assertStockIntegrity(db);
  });
});

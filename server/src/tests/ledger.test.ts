import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { runMigrations } from '../db/migrate.js';
import { postLedger } from '../services/ledger.service.js';
import { GST_STATES } from 'stockbill-shared';

describe('Server Ledger & Triggers Tests', () => {
  let testDb: Database.Database;

  beforeEach(() => {
    testDb = new Database(':memory:');
    testDb.pragma('journal_mode = WAL');
    testDb.pragma('foreign_keys = ON');
    testDb.pragma('busy_timeout = 5000');

    // Run migrations on test database
    const fs = require('fs');
    const path = require('path');
    const sql = fs.readFileSync(path.resolve(__dirname, '../../../server/src/db/migrations/001_init.sql'), 'utf8');
    testDb.exec(sql);

    // Insert reference data
    const insertState = testDb.prepare('INSERT OR IGNORE INTO states (code, name) VALUES (?, ?)');
    for (const [code, name] of Object.entries(GST_STATES)) {
      insertState.run(code, name);
    }
    testDb.prepare('INSERT OR IGNORE INTO units (code, name) VALUES (?, ?)').run('pcs', 'Pieces');
    testDb.prepare('INSERT OR IGNORE INTO tax_rates (rate_bp, label, is_active) VALUES (?, ?, ?)').run(1800, '18%', 1);
    testDb.prepare('INSERT INTO company_settings (id, legal_name, state_code, allow_negative_stock, allow_over_receipt) VALUES (1, ?, ?, 0, 0)').run('Test Co', '29');
  });

  afterEach(() => {
    testDb.close();
  });

  function testPostLedger(input: any): number {
    const currentStockRow: any = testDb.prepare('SELECT current_stock_milli FROM items WHERE id = ?').get(input.item_id);
    if (!currentStockRow) {
      throw new Error(`Item ID ${input.item_id} not found`);
    }

    const currentStock = currentStockRow.current_stock_milli;
    const balanceAfter = currentStock + input.qty_change_milli;

    const result = testDb.prepare(`
      INSERT INTO stock_ledger (
        item_id, txn_date, txn_type, qty_change_milli, unit_cost_paise,
        balance_after_milli, source_type, source_id, source_line_id, reverse_of_id, note
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.item_id,
      input.txn_date,
      input.txn_type,
      input.qty_change_milli,
      input.unit_cost_paise || 0,
      balanceAfter,
      input.source_type,
      input.source_id,
      input.source_line_id || null,
      input.reverse_of_id || null,
      input.note || null
    );

    return Number(result.lastInsertRowid);
  }

  it('should reject direct UPDATE or DELETE on stock_ledger', () => {
    const itemRes = testDb.prepare(`
      INSERT INTO items (sku, name, unit, gst_rate_bp, current_stock_milli)
      VALUES ('TEST-ITEM-1', 'Test Item', 'pcs', 1800, 1000)
    `).run();
    const itemId = Number(itemRes.lastInsertRowid);

    const ledgerId = testPostLedger({
      item_id: itemId,
      txn_date: '2026-01-01',
      txn_type: 'OPENING',
      qty_change_milli: 1000,
      source_type: 'item',
      source_id: itemId,
    });

    expect(() => {
      testDb.prepare('UPDATE stock_ledger SET note = "changed" WHERE id = ?').run(ledgerId);
    }).toThrow();

    expect(() => {
      testDb.prepare('DELETE FROM stock_ledger WHERE id = ?').run(ledgerId);
    }).toThrow();
  });

  it('should reject stock-out beyond available stock with INSUFFICIENT_STOCK', () => {
    const itemRes = testDb.prepare(`
      INSERT INTO items (sku, name, unit, gst_rate_bp, current_stock_milli)
      VALUES ('TEST-ITEM-2', 'Test Item 2', 'pcs', 1800, 500)
    `).run();
    const itemId = Number(itemRes.lastInsertRowid);

    testPostLedger({
      item_id: itemId,
      txn_date: '2026-01-01',
      txn_type: 'OPENING',
      qty_change_milli: 500,
      source_type: 'item',
      source_id: itemId,
    });

    expect(() => {
      testPostLedger({
        item_id: itemId,
        txn_date: '2026-01-02',
        txn_type: 'SALE_INVOICE',
        qty_change_milli: -1500, // trying to sell 1500 when only 1000 available
        source_type: 'invoice',
        source_id: 1,
      });
    }).toThrow(/INSUFFICIENT_STOCK/);
  });

  it('should reject direct UPDATE on items.current_stock_milli', () => {
    const itemRes = testDb.prepare(`
      INSERT INTO items (sku, name, unit, gst_rate_bp, current_stock_milli)
      VALUES ('TEST-ITEM-3', 'Test Item 3', 'pcs', 1800, 100)
    `).run();
    const itemId = Number(itemRes.lastInsertRowid);

    expect(() => {
      testDb.prepare('UPDATE items SET current_stock_milli = 9999 WHERE id = ?').run(itemId);
    }).toThrow();
  });
});

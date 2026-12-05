import db from '../db/connection.js';
import { runMigrations } from '../db/migrate.js';

interface ItemRow {
  id: number;
  sku: string;
  name: string;
  current_stock_milli: number;
}

export function verifyStockIntegrity(): { passed: boolean; report: string[] } {
  runMigrations();
  const items = db.prepare('SELECT id, sku, name, current_stock_milli FROM items').all() as ItemRow[];
  const report: string[] = [];
  let allPassed = true;

  for (const item of items) {
    const ledgerSum: any = db.prepare(
      'SELECT SUM(qty_change_milli) as total FROM stock_ledger WHERE item_id = ?'
    ).get(item.id);
    const sumMilli = ledgerSum.total || 0;

    const lastLedger: any = db.prepare(
      'SELECT balance_after_milli FROM stock_ledger WHERE item_id = ? ORDER BY id DESC LIMIT 1'
    ).get(item.id);
    const lastBalance = lastLedger ? lastLedger.balance_after_milli : 0;

    if (item.current_stock_milli !== sumMilli || item.current_stock_milli !== lastBalance) {
      allPassed = false;
      report.push(`FAIL: Item ${item.sku} (${item.name}) - cache=${item.current_stock_milli}, sum=${sumMilli}, last=${lastBalance}`);
    } else {
      report.push(`PASS: Item ${item.sku} - stock = ${sumMilli}`);
    }
  }

  return { passed: allPassed, report };
}

if (process.argv[1] && process.argv[1].endsWith('verify-stock.ts')) {
  const result = verifyStockIntegrity();
  for (const line of result.report) {
    console.log(line);
  }
  if (!result.passed) {
    console.error('Stock verification FAILED');
    process.exit(1);
  } else {
    console.log('Stock verification PASS for all items');
  }
}


import db from '../db/connection.js';

export interface ItemVerifyResult {
  id: number;
  sku: string;
  name: string;
  status: 'PASS' | 'FAIL';
  current_stock_milli: number;
  ledger_sum_milli: number;
  last_balance_milli: number | null;
  diff_milli: number;
  issues: string[];
}

export function verifyStock(): {
  status: 'PASS' | 'FAIL';
  items: ItemVerifyResult[];
  invoice_issues: string[];
} {
  const items: any[] = db
    .prepare('SELECT id, sku, name, current_stock_milli FROM items ORDER BY id ASC')
    .all();

  const results: ItemVerifyResult[] = [];
  let allPass = true;

  for (const item of items) {
    const issues: string[] = [];
    const sumRow: any = db
      .prepare('SELECT COALESCE(SUM(qty_change_milli), 0) as total FROM stock_ledger WHERE item_id = ?')
      .get(item.id);
    const lastRow: any = db
      .prepare('SELECT balance_after_milli FROM stock_ledger WHERE item_id = ? ORDER BY id DESC LIMIT 1')
      .get(item.id);

    const ledgerSum = sumRow.total;
    const lastBalance = lastRow ? lastRow.balance_after_milli : 0;
    const diff = item.current_stock_milli - ledgerSum;

    if (diff !== 0) {
      issues.push(`current_stock_milli (${item.current_stock_milli}) != ledger sum (${ledgerSum})`);
    }
    if (lastRow && item.current_stock_milli !== lastBalance) {
      issues.push(`current_stock_milli (${item.current_stock_milli}) != last balance (${lastBalance})`);
    }

    const status = issues.length === 0 ? 'PASS' : 'FAIL';
    if (status === 'FAIL') allPass = false;

    results.push({
      id: item.id,
      sku: item.sku,
      name: item.name,
      status,
      current_stock_milli: item.current_stock_milli,
      ledger_sum_milli: ledgerSum,
      last_balance_milli: lastRow ? lastBalance : null,
      diff_milli: diff,
      issues,
    });
  }

  const invoice_issues: string[] = [];
  const issuedInvoices: any[] = db
    .prepare("SELECT id, invoice_number FROM invoices WHERE status = 'issued'")
    .all();

  for (const inv of issuedInvoices) {
    const invItemsSum: any = db
      .prepare('SELECT COALESCE(SUM(qty_milli), 0) as total FROM invoice_items WHERE invoice_id = ?')
      .get(inv.id);
    const ledgerNet: any = db
      .prepare(
        "SELECT COALESCE(SUM(-qty_change_milli), 0) as total FROM stock_ledger WHERE source_type = 'invoice' AND source_id = ?"
      )
      .get(inv.id);
    if (invItemsSum.total !== ledgerNet.total) {
      allPass = false;
      invoice_issues.push(
        `Invoice ${inv.invoice_number}: items qty (${invItemsSum.total}) != net ledger (${ledgerNet.total})`
      );
    }
  }

  return {
    status: allPass ? 'PASS' : 'FAIL',
    items: results,
    invoice_issues,
  };
}

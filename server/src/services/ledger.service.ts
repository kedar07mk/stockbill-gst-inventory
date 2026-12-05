import db from '../db/connection.js';

export interface PostLedgerInput {
  item_id: number;
  txn_date: string;
  txn_type: 'OPENING' | 'PURCHASE_RECEIVE' | 'SALE_INVOICE' | 'ADJUSTMENT' | 'REVERSAL';
  qty_change_milli: number;
  unit_cost_paise?: number;
  source_type: string;
  source_id: number;
  source_line_id?: number;
  reverse_of_id?: number;
  note?: string;
}

export function postLedger(input: PostLedgerInput): number {
  const currentStockRow: any = db.prepare('SELECT current_stock_milli FROM items WHERE id = ?').get(input.item_id);
  if (!currentStockRow) {
    throw new Error(`Item ID ${input.item_id} not found`);
  }

  const currentStock = currentStockRow.current_stock_milli;
  const balanceAfter = currentStock + input.qty_change_milli;

  const result = db.prepare(`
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

export function reverseLedgerForSource(sourceType: string, sourceId: number, txnDate: string): void {
  const rows: any[] = db.prepare(
    'SELECT * FROM stock_ledger WHERE source_type = ? AND source_id = ? AND reverse_of_id IS NULL'
  ).all(sourceType, sourceId);

  for (const row of rows) {
    postLedger({
      item_id: row.item_id,
      txn_date: txnDate,
      txn_type: 'REVERSAL',
      qty_change_milli: -row.qty_change_milli,
      unit_cost_paise: row.unit_cost_paise,
      source_type: row.source_type,
      source_id: row.source_id,
      source_line_id: row.source_line_id,
      reverse_of_id: row.id,
      note: `Reversal of ledger ID ${row.id}`,
    });
  }
}

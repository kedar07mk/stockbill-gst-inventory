import db from '../db/connection.js';
import { AppError } from '../middleware/error.middleware.js';
import { postLedger, reverseLedgerForSource } from './ledger.service.js';
import { logActivity } from './activity.service.js';
import { buildOrderBy, getPagination } from '../lib/list.js';
import type { ItemInput, ListQuery, Paginated } from 'stockbill-shared';

const ITEM_SORT_MAP: Record<string, string> = {
  name: 'name',
  sku: 'sku',
  current_stock_milli: 'current_stock_milli',
  cost_price_paise: 'cost_price_paise',
  selling_price_paise: 'selling_price_paise',
  created_at: 'created_at',
};

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function calcStockValuePaise(stockMilli: number, avgCostPaise: number): number {
  if (stockMilli <= 0 || avgCostPaise <= 0) return 0;
  return Math.floor((2 * stockMilli * avgCostPaise + 1000) / 2000);
}

export function listItems(query: ListQuery): Paginated<any> {
  const conditions: string[] = [];
  const params: any[] = [];

  switch (query.filter) {
    case 'all':
      break;
    case 'inactive':
      conditions.push('is_active = 0');
      break;
    case 'low-stock':
      conditions.push('is_active = 1 AND reorder_level_milli > 0 AND current_stock_milli <= reorder_level_milli');
      break;
    case 'out-of-stock':
      conditions.push('is_active = 1 AND current_stock_milli <= 0');
      break;
    default:
      conditions.push('is_active = 1');
      break;
  }

  if (query.q) {
    conditions.push('(name LIKE ? COLLATE NOCASE OR sku LIKE ? COLLATE NOCASE)');
    const like = `%${query.q}%`;
    params.push(like, like);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderBy = buildOrderBy(query.sort, ITEM_SORT_MAP, 'name ASC');
  const { limit, offset } = getPagination(query.page, query.pageSize);

  const totalRow: any = db.prepare(`SELECT COUNT(*) as total FROM items ${where}`).get(...params);
  const rows: any[] = db
    .prepare(`SELECT * FROM items ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
    .all(...params, limit, offset);

  const data = rows.map((r) => ({
    ...r,
    stock_value_paise: calcStockValuePaise(r.current_stock_milli, r.avg_cost_paise),
  }));

  return {
    data,
    total: totalRow.total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export function getItemById(id: number): any {
  const item: any = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
  if (!item) {
    throw new AppError(404, 'NOT_FOUND', `Item #${id} not found.`);
  }

  const mov: any = db
    .prepare('SELECT COUNT(*) as cnt, MAX(created_at) as last_movement_at FROM stock_ledger WHERE item_id = ?')
    .get(id);

  return {
    ...item,
    stock_value_paise: calcStockValuePaise(item.current_stock_milli, item.avg_cost_paise),
    has_movements: mov.cnt > 0,
    last_movement_at: mov.last_movement_at || null,
  };
}

export function getItemLedger(id: number, query: ListQuery): Paginated<any> {
  const item = db.prepare('SELECT id FROM items WHERE id = ?').get(id);
  if (!item) {
    throw new AppError(404, 'NOT_FOUND', `Item #${id} not found.`);
  }

  const { limit, offset } = getPagination(query.page, query.pageSize);
  const totalRow: any = db
    .prepare('SELECT COUNT(*) as total FROM stock_ledger WHERE item_id = ?')
    .get(id);

  const rows: any[] = db
    .prepare(
      `SELECT l.*,
        CASE
          WHEN l.source_type = 'item' THEN 'Opening stock'
          WHEN l.source_type = 'adjustment' THEN 'Adjustment ' || COALESCE((SELECT adj_number FROM stock_adjustments WHERE id = l.source_id), '#' || l.source_id)
          WHEN l.source_type = 'receive' THEN 'Receive ' || COALESCE((SELECT receive_number FROM purchase_receives WHERE id = l.source_id), '#' || l.source_id)
          WHEN l.source_type = 'invoice' THEN 'Invoice ' || COALESCE((SELECT invoice_number FROM invoices WHERE id = l.source_id), '#' || l.source_id)
          ELSE l.source_type
        END AS source_label
       FROM stock_ledger l
       WHERE l.item_id = ?
       ORDER BY l.id DESC
       LIMIT ? OFFSET ?`
    )
    .all(id, limit, offset);

  return {
    data: rows,
    total: totalRow.total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export function createItem(input: ItemInput): any {
  return db.transaction(() => {
    const dup = db.prepare('SELECT id FROM items WHERE sku = ? COLLATE NOCASE').get(input.sku);
    if (dup) {
      throw new AppError(409, 'DUPLICATE_SKU', `An item with SKU "${input.sku}" already exists.`);
    }

    const res = db
      .prepare(
        `INSERT INTO items (
          sku, name, description, hsn_code, unit,
          cost_price_paise, selling_price_paise, gst_rate_bp,
          opening_stock_milli, reorder_level_milli,
          current_stock_milli, avg_cost_paise
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(
        input.sku,
        input.name,
        input.description ?? null,
        input.hsn_code ?? null,
        input.unit,
        input.cost_price_paise,
        input.selling_price_paise,
        input.gst_rate_bp,
        input.opening_stock_milli ?? 0,
        input.reorder_level_milli ?? 0,
        input.cost_price_paise
      );

    const itemId = Number(res.lastInsertRowid);

    if ((input.opening_stock_milli ?? 0) > 0) {
      postLedger({
        item_id: itemId,
        txn_date: todayISO(),
        txn_type: 'OPENING',
        qty_change_milli: input.opening_stock_milli!,
        unit_cost_paise: input.cost_price_paise,
        source_type: 'item',
        source_id: itemId,
        note: 'Opening stock',
      });
    }

    logActivity('item', itemId, 'created', `Item ${input.sku} (${input.name}) created`);
    return getItemById(itemId);
  }).immediate();
}

export function updateItem(id: number, input: ItemInput): any {
  return db.transaction(() => {
    const existing: any = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', `Item #${id} not found.`);
    }

    const dup = db
      .prepare('SELECT id FROM items WHERE sku = ? COLLATE NOCASE AND id <> ?')
      .get(input.sku, id);
    if (dup) {
      throw new AppError(409, 'DUPLICATE_SKU', `An item with SKU "${input.sku}" already exists.`);
    }

    if (input.unit !== existing.unit) {
      const nonOpen = db
        .prepare("SELECT 1 FROM stock_ledger WHERE item_id = ? AND txn_type <> 'OPENING' LIMIT 1")
        .get(id);
      if (nonOpen) {
        throw new AppError(
          409,
          'UNIT_LOCKED',
          'Unit cannot be changed after stock movements have been recorded.'
        );
      }
    }

    const newOpening = input.opening_stock_milli ?? existing.opening_stock_milli;
    if (newOpening !== existing.opening_stock_milli) {
      const hasOtherMovements = db
        .prepare("SELECT 1 FROM stock_ledger WHERE item_id = ? AND source_type <> 'item' LIMIT 1")
        .get(id);
      if (hasOtherMovements) {
        throw new AppError(
          409,
          'OPENING_STOCK_LOCKED',
          'Opening stock cannot be edited after stock movements exist. Use Stock Adjustments instead.'
        );
      }

      reverseLedgerForSource('item', id, todayISO());
      if (newOpening > 0) {
        postLedger({
          item_id: id,
          txn_date: todayISO(),
          txn_type: 'OPENING',
          qty_change_milli: newOpening,
          unit_cost_paise: input.cost_price_paise,
          source_type: 'item',
          source_id: id,
          note: 'Opening stock (updated)',
        });
      }
    }

    db.prepare(
      `UPDATE items SET
        sku = ?, name = ?, description = ?, hsn_code = ?, unit = ?,
        cost_price_paise = ?, selling_price_paise = ?, gst_rate_bp = ?,
        opening_stock_milli = ?, reorder_level_milli = ?,
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      input.sku,
      input.name,
      input.description ?? null,
      input.hsn_code ?? null,
      input.unit,
      input.cost_price_paise,
      input.selling_price_paise,
      input.gst_rate_bp,
      newOpening,
      input.reorder_level_milli ?? 0,
      id
    );

    logActivity('item', id, 'updated', `Item ${input.sku} (${input.name}) updated`);
    return getItemById(id);
  }).immediate();
}

export function deactivateItem(id: number): { data: any; warning?: string; stock_milli: number } {
  return db.transaction(() => {
    const existing: any = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', `Item #${id} not found.`);
    }

    db.prepare("UPDATE items SET is_active = 0, updated_at = datetime('now') WHERE id = ?").run(id);
    logActivity('item', id, 'deactivated', `Item ${existing.sku} (${existing.name}) deactivated`);

    const updated = getItemById(id);
    const result: { data: any; warning?: string; stock_milli: number } = {
      data: updated,
      stock_milli: updated.current_stock_milli,
    };
    if (updated.current_stock_milli > 0) {
      result.warning = 'HAS_STOCK';
    }
    return result;
  }).immediate();
}

export function activateItem(id: number): any {
  return db.transaction(() => {
    const existing: any = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', `Item #${id} not found.`);
    }

    db.prepare("UPDATE items SET is_active = 1, updated_at = datetime('now') WHERE id = ?").run(id);
    logActivity('item', id, 'activated', `Item ${existing.sku} (${existing.name}) activated`);
    return getItemById(id);
  }).immediate();
}

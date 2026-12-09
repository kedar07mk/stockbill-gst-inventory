import db from '../db/connection.js';
import { AppError } from '../middleware/error.middleware.js';
import { postLedger, reverseLedgerForSource } from './ledger.service.js';
import { getNextDocNumber } from './numbering.service.js';
import { logActivity } from './activity.service.js';
import { getPagination } from '../lib/list.js';
import type { AdjustmentInput, ListQuery, Paginated } from 'stockbill-shared';

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export interface AdjustmentListQuery extends ListQuery {
  reason?: string;
  from?: string;
  to?: string;
  status?: string;
}

export function listAdjustments(query: AdjustmentListQuery): Paginated<any> {
  const conditions: string[] = [];
  const params: any[] = [];

  if (query.q) {
    conditions.push('(sa.adj_number LIKE ? COLLATE NOCASE OR sa.notes LIKE ? COLLATE NOCASE)');
    const like = `%${query.q}%`;
    params.push(like, like);
  }
  if (query.reason) {
    conditions.push('sa.reason = ?');
    params.push(query.reason);
  }
  if (query.status) {
    conditions.push('sa.status = ?');
    params.push(query.status);
  }
  if (query.from) {
    conditions.push('sa.adj_date >= ?');
    params.push(query.from);
  }
  if (query.to) {
    conditions.push('sa.adj_date <= ?');
    params.push(query.to);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const { limit, offset } = getPagination(query.page, query.pageSize);

  const totalRow: any = db
    .prepare(`SELECT COUNT(*) as total FROM stock_adjustments sa ${where}`)
    .get(...params);

  const data: any[] = db
    .prepare(
      `SELECT sa.*,
        COUNT(sai.id) as line_count,
        COALESCE(SUM(sai.qty_change_milli), 0) as net_qty_milli
       FROM stock_adjustments sa
       LEFT JOIN stock_adjustment_items sai ON sai.adjustment_id = sa.id
       ${where}
       GROUP BY sa.id
       ORDER BY sa.adj_date DESC, sa.id DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  return { data, total: totalRow.total, page: query.page, pageSize: query.pageSize };
}

export function getAdjustmentById(id: number): any {
  const adj: any = db.prepare('SELECT * FROM stock_adjustments WHERE id = ?').get(id);
  if (!adj) {
    throw new AppError(404, 'NOT_FOUND', `Stock adjustment #${id} not found.`);
  }

  const lines: any[] = db
    .prepare(
      `SELECT sai.*, i.name as item_name, i.sku, i.unit
       FROM stock_adjustment_items sai
       JOIN items i ON i.id = sai.item_id
       WHERE sai.adjustment_id = ?
       ORDER BY sai.id ASC`
    )
    .all(id);

  const ledger_rows: any[] = db
    .prepare(
      `SELECT l.*, i.sku, i.name as item_name
       FROM stock_ledger l
       JOIN items i ON i.id = l.item_id
       WHERE l.source_type = 'adjustment' AND l.source_id = ?
       ORDER BY l.id ASC`
    )
    .all(id);

  return { ...adj, lines, ledger_rows };
}

export function createAdjustment(input: AdjustmentInput): any {
  return db.transaction(() => {
    const settings: any = db
      .prepare('SELECT books_locked_until, allow_negative_stock FROM company_settings WHERE id = 1')
      .get();

    if (settings?.books_locked_until && input.adj_date <= settings.books_locked_until) {
      throw new AppError(
        422,
        'PERIOD_LOCKED',
        `Books are locked until ${settings.books_locked_until}. Cannot post adjustment dated ${input.adj_date}.`
      );
    }

    const allowNeg = settings?.allow_negative_stock === 1;

    // Aggregate per item before posting
    const itemMap = new Map<number, { item: any; netDelta: number }>();
    for (const line of input.lines) {
      const item: any = db
        .prepare('SELECT id, sku, name, current_stock_milli, avg_cost_paise FROM items WHERE id = ?')
        .get(line.item_id);
      if (!item) {
        throw new AppError(404, 'NOT_FOUND', `Item #${line.item_id} not found.`);
      }
      const delta = line.direction === 'increase' ? line.qty_milli : -line.qty_milli;
      const existing = itemMap.get(line.item_id);
      if (existing) {
        existing.netDelta += delta;
      } else {
        itemMap.set(line.item_id, { item, netDelta: delta });
      }
    }

    if (!allowNeg) {
      for (const { item, netDelta } of itemMap.values()) {
        if (item.current_stock_milli + netDelta < 0) {
          const requestedMilli = -netDelta;
          throw new AppError(
            422,
            'INSUFFICIENT_STOCK',
            `Insufficient stock for ${item.sku} (${item.name}): available ${item.current_stock_milli / 1000}, requested ${requestedMilli / 1000}.`,
            {
              item: { id: item.id, sku: item.sku, name: item.name },
              available_milli: item.current_stock_milli,
              requested_milli: requestedMilli,
            }
          );
        }
      }
    }

    const adjNumber = getNextDocNumber('ADJ', input.adj_date);

    const headerRes = db
      .prepare(
        `INSERT INTO stock_adjustments (adj_number, adj_date, reason, notes, status)
         VALUES (?, ?, ?, ?, 'posted')`
      )
      .run(adjNumber, input.adj_date, input.reason, input.notes ?? null);

    const adjId = Number(headerRes.lastInsertRowid);
    const insertLine = db.prepare(
      `INSERT INTO stock_adjustment_items (adjustment_id, item_id, qty_change_milli)
       VALUES (?, ?, ?)`
    );

    for (const line of input.lines) {
      const signedQty = line.direction === 'increase' ? line.qty_milli : -line.qty_milli;
      const lineRes = insertLine.run(adjId, line.item_id, signedQty);
      const lineId = Number(lineRes.lastInsertRowid);
      const itemInfo = itemMap.get(line.item_id)!.item;

      postLedger({
        item_id: line.item_id,
        txn_date: input.adj_date,
        txn_type: 'ADJUSTMENT',
        qty_change_milli: signedQty,
        unit_cost_paise: itemInfo.avg_cost_paise,
        source_type: 'adjustment',
        source_id: adjId,
        source_line_id: lineId,
        note: input.notes || input.reason,
      });
    }

    logActivity('adjustment', adjId, 'adjusted', `Adjustment ${adjNumber} (${input.reason}) posted`);
    return getAdjustmentById(adjId);
  }).immediate();
}

export function voidAdjustment(id: number): any {
  return db.transaction(() => {
    const adj: any = db.prepare('SELECT * FROM stock_adjustments WHERE id = ?').get(id);
    if (!adj) {
      throw new AppError(404, 'NOT_FOUND', `Stock adjustment #${id} not found.`);
    }
    if (adj.status === 'void') {
      throw new AppError(409, 'ALREADY_VOID', `Adjustment ${adj.adj_number} is already void.`);
    }

    const settings: any = db
      .prepare('SELECT books_locked_until FROM company_settings WHERE id = 1')
      .get();
    if (settings?.books_locked_until && adj.adj_date <= settings.books_locked_until) {
      throw new AppError(
        422,
        'PERIOD_LOCKED',
        `Books are locked until ${settings.books_locked_until}. Cannot void adjustment dated ${adj.adj_date}.`
      );
    }

    reverseLedgerForSource('adjustment', id, todayISO());

    db.prepare(
      "UPDATE stock_adjustments SET status = 'void', voided_at = datetime('now') WHERE id = ?"
    ).run(id);

    logActivity('adjustment', id, 'voided', `Adjustment ${adj.adj_number} voided`);
    return getAdjustmentById(id);
  }).immediate();
}

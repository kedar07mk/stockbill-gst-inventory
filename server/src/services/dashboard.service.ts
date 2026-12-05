import db from '../db/connection.js';

export function getDashboardSummary() {
  const totalItems: any = db.prepare('SELECT COUNT(*) as count FROM items WHERE is_active = 1').get();
  
  // Stock value = sum(current_stock_milli * avg_cost_paise / 1000)
  const stockVal: any = db.prepare(`
    SELECT SUM((current_stock_milli * avg_cost_paise) / 1000) as val FROM items WHERE is_active = 1
  `).get();

  // Sales this month (issued invoices total)
  const salesMonth: any = db.prepare(`
    SELECT SUM(total_paise) as total FROM invoices 
    WHERE status = 'issued' AND strftime('%Y-%m', invoice_date) = strftime('%Y-%m', 'now', 'localtime')
  `).get();

  // Receivables outstanding (total_paise - amount_paid_paise for issued invoices)
  const receivables: any = db.prepare(`
    SELECT SUM(balance_paise) as total FROM v_invoice_payment_status s
    JOIN invoices i ON i.id = s.id
    WHERE i.status = 'issued' AND s.balance_paise > 0
  `).get();

  return {
    total_items: totalItems.count || 0,
    stock_value_paise: stockVal.val || 0,
    sales_this_month_paise: salesMonth.total || 0,
    receivables_outstanding_paise: receivables.total || 0,
  };
}

export function getTopSelling(by: 'qty' | 'value', limit: number = 5) {
  if (by === 'qty') {
    return db.prepare(`
      SELECT i.id, i.sku, i.name, i.unit, SUM(ii.qty_milli) as metric_qty, SUM(ii.line_total_paise) as metric_value
      FROM invoice_items ii
      JOIN invoices inv ON inv.id = ii.invoice_id
      JOIN items i ON i.id = ii.item_id
      WHERE inv.status = 'issued' AND inv.invoice_date >= date('now', '-30 days', 'localtime')
      GROUP BY i.id
      ORDER BY metric_qty DESC
      LIMIT ?
    `).all(limit);
  } else {
    return db.prepare(`
      SELECT i.id, i.sku, i.name, i.unit, SUM(ii.qty_milli) as metric_qty, SUM(ii.line_total_paise) as metric_value
      FROM invoice_items ii
      JOIN invoices inv ON inv.id = ii.invoice_id
      JOIN items i ON i.id = ii.item_id
      WHERE inv.status = 'issued' AND inv.invoice_date >= date('now', '-30 days', 'localtime')
      GROUP BY i.id
      ORDER BY metric_value DESC
      LIMIT ?
    `).all(limit);
  }
}

export function getTopStocked(by: 'qty' | 'value', limit: number = 5) {
  if (by === 'qty') {
    return db.prepare(`
      SELECT id, sku, name, unit, current_stock_milli as metric_qty, ((current_stock_milli * avg_cost_paise) / 1000) as metric_value
      FROM items
      WHERE is_active = 1
      ORDER BY current_stock_milli DESC
      LIMIT ?
    `).all(limit);
  } else {
    return db.prepare(`
      SELECT id, sku, name, unit, current_stock_milli as metric_qty, ((current_stock_milli * avg_cost_paise) / 1000) as metric_value
      FROM items
      WHERE is_active = 1
      ORDER BY metric_value DESC
      LIMIT ?
    `).all(limit);
  }
}

export function getSOSummary() {
  const statuses = ['draft', 'confirmed', 'partially_invoiced', 'invoiced', 'cancelled'];
  const summary: any = {};
  for (const status of statuses) {
    const row: any = db.prepare(`
      SELECT COUNT(*) as count, SUM(total_paise) as total FROM sales_orders WHERE status = ?
    `).get(status);
    summary[status] = { count: row.count || 0, total_paise: row.total || 0 };
  }
  return summary;
}

export function getReceiveHistory() {
  return db.prepare(`
    SELECT receive_date, COUNT(*) as count, SUM(pri.qty_milli) as total_qty
    FROM purchase_receives pr
    JOIN purchase_receive_items pri ON pri.receive_id = pr.id
    WHERE pr.status = 'received' AND pr.receive_date >= date('now', '-60 days', 'localtime')
    GROUP BY receive_date
    ORDER BY receive_date ASC
  `).all();
}

export function getPendingActions() {
  const toBeInvoiced: any = db.prepare(`
    SELECT COUNT(DISTINCT so.id) as count FROM sales_orders so
    JOIN sales_order_items soi ON soi.so_id = so.id
    WHERE so.status IN ('confirmed', 'partially_invoiced') AND soi.qty_milli > soi.qty_invoiced_milli
  `).get();

  const toBeReceived: any = db.prepare(`
    SELECT COUNT(DISTINCT po.id) as count FROM purchase_orders po
    JOIN purchase_order_items poi ON poi.po_id = po.id
    WHERE po.status IN ('issued', 'partially_received') AND poi.qty_milli > poi.qty_received_milli
  `).get();

  const lowStock: any = db.prepare(`
    SELECT COUNT(*) as count FROM items
    WHERE is_active = 1 AND reorder_level_milli > 0 AND current_stock_milli <= reorder_level_milli
  `).get();

  return {
    to_be_invoiced: toBeInvoiced.count || 0,
    to_be_received: toBeReceived.count || 0,
    below_reorder: lowStock.count || 0,
  };
}

export function getActivities(limit: number = 15) {
  return db.prepare(`
    SELECT id, at, entity_type, entity_id, action, summary, meta_json
    FROM activity_log
    ORDER BY id DESC
    LIMIT ?
  `).all(limit);
}

import db from '../db/connection.js';
import { AppError } from '../middleware/error.middleware.js';
import { logActivity } from './activity.service.js';
import { buildOrderBy, getPagination } from '../lib/list.js';
import type { CustomerInput, ListQuery, Paginated } from 'stockbill-shared';

const CUSTOMER_SORT_MAP: Record<string, string> = {
  name: 'name',
  city: 'city',
  created_at: 'created_at',
};

export function listCustomers(query: ListQuery): Paginated<any> {
  const conditions: string[] = [];
  const params: any[] = [];

  if (query.filter === 'inactive') {
    conditions.push('is_active = 0');
  } else if (query.filter !== 'all') {
    conditions.push('is_active = 1');
  }

  if (query.q) {
    conditions.push(
      '(name LIKE ? COLLATE NOCASE OR gstin LIKE ? COLLATE NOCASE OR phone LIKE ? OR city LIKE ? COLLATE NOCASE)'
    );
    const like = `%${query.q}%`;
    params.push(like, like, like, like);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderBy = buildOrderBy(query.sort, CUSTOMER_SORT_MAP, 'name ASC');
  const { limit, offset } = getPagination(query.page, query.pageSize);

  const totalRow: any = db.prepare(`SELECT COUNT(*) as total FROM customers ${where}`).get(...params);
  const data: any[] = db
    .prepare(`SELECT * FROM customers ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
    .all(...params, limit, offset);

  return { data, total: totalRow.total, page: query.page, pageSize: query.pageSize };
}

export function getCustomerById(id: number): any {
  const customer: any = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!customer) {
    throw new AppError(404, 'NOT_FOUND', `Customer #${id} not found.`);
  }
  return { ...customer, has_documents: false };
}

function checkCustomerDuplicates(input: CustomerInput, excludeId?: number): string[] {
  const warnings: string[] = [];
  if (input.gstin) {
    const sameNameAndGstin = excludeId
      ? db
          .prepare('SELECT id FROM customers WHERE name = ? COLLATE NOCASE AND gstin = ? AND id <> ?')
          .get(input.name, input.gstin, excludeId)
      : db
          .prepare('SELECT id FROM customers WHERE name = ? COLLATE NOCASE AND gstin = ?')
          .get(input.name, input.gstin);

    if (sameNameAndGstin) {
      throw new AppError(
        409,
        'DUPLICATE_PARTY',
        `A customer named "${input.name}" with GSTIN ${input.gstin} already exists.`
      );
    }

    const dupGstin = excludeId
      ? db
          .prepare('SELECT id FROM customers WHERE gstin = ? AND is_active = 1 AND id <> ? LIMIT 1')
          .get(input.gstin, excludeId)
      : db
          .prepare('SELECT id FROM customers WHERE gstin = ? AND is_active = 1 LIMIT 1')
          .get(input.gstin);

    if (dupGstin) {
      warnings.push('DUPLICATE_GSTIN');
    }
  }
  return warnings;
}

export function createCustomer(input: CustomerInput): { data: any; warnings: string[] } {
  return db.transaction(() => {
    const warnings = checkCustomerDuplicates(input);

    const res = db
      .prepare(
        `INSERT INTO customers (
          name, contact_person, phone, email, gstin, state_code,
          billing_address, shipping_address, city, pincode, payment_terms_days
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.name,
        input.contact_person ?? null,
        input.phone ?? null,
        input.email ?? null,
        input.gstin ?? null,
        input.state_code,
        input.billing_address ?? null,
        input.shipping_address ?? null,
        input.city ?? null,
        input.pincode ?? null,
        input.payment_terms_days ?? 30
      );

    const id = Number(res.lastInsertRowid);
    logActivity('customer', id, 'created', `Customer ${input.name} created`);
    return { data: getCustomerById(id), warnings };
  }).immediate();
}

export function updateCustomer(id: number, input: CustomerInput): { data: any; warnings: string[] } {
  return db.transaction(() => {
    const existing = db.prepare('SELECT id FROM customers WHERE id = ?').get(id);
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', `Customer #${id} not found.`);
    }

    const warnings = checkCustomerDuplicates(input, id);

    db.prepare(
      `UPDATE customers SET
        name = ?, contact_person = ?, phone = ?, email = ?, gstin = ?, state_code = ?,
        billing_address = ?, shipping_address = ?, city = ?, pincode = ?, payment_terms_days = ?
       WHERE id = ?`
    ).run(
      input.name,
      input.contact_person ?? null,
      input.phone ?? null,
      input.email ?? null,
      input.gstin ?? null,
      input.state_code,
      input.billing_address ?? null,
      input.shipping_address ?? null,
      input.city ?? null,
      input.pincode ?? null,
      input.payment_terms_days ?? 30,
      id
    );

    logActivity('customer', id, 'updated', `Customer ${input.name} updated`);
    return { data: getCustomerById(id), warnings };
  }).immediate();
}

export function deactivateCustomer(id: number): any {
  return db.transaction(() => {
    const existing: any = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', `Customer #${id} not found.`);
    }
    db.prepare('UPDATE customers SET is_active = 0 WHERE id = ?').run(id);
    logActivity('customer', id, 'deactivated', `Customer ${existing.name} deactivated`);
    return getCustomerById(id);
  }).immediate();
}

export function activateCustomer(id: number): any {
  return db.transaction(() => {
    const existing: any = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', `Customer #${id} not found.`);
    }
    db.prepare('UPDATE customers SET is_active = 1 WHERE id = ?').run(id);
    logActivity('customer', id, 'activated', `Customer ${existing.name} activated`);
    return getCustomerById(id);
  }).immediate();
}

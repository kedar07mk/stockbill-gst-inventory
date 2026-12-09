import db from '../db/connection.js';
import { AppError } from '../middleware/error.middleware.js';
import { logActivity } from './activity.service.js';
import { buildOrderBy, getPagination } from '../lib/list.js';
import type { ListQuery, Paginated, VendorInput } from 'stockbill-shared';

const VENDOR_SORT_MAP: Record<string, string> = {
  name: 'name',
  city: 'city',
  created_at: 'created_at',
};

export function listVendors(query: ListQuery): Paginated<any> {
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
  const orderBy = buildOrderBy(query.sort, VENDOR_SORT_MAP, 'name ASC');
  const { limit, offset } = getPagination(query.page, query.pageSize);

  const totalRow: any = db.prepare(`SELECT COUNT(*) as total FROM vendors ${where}`).get(...params);
  const data: any[] = db
    .prepare(`SELECT * FROM vendors ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
    .all(...params, limit, offset);

  return { data, total: totalRow.total, page: query.page, pageSize: query.pageSize };
}

export function getVendorById(id: number): any {
  const vendor: any = db.prepare('SELECT * FROM vendors WHERE id = ?').get(id);
  if (!vendor) {
    throw new AppError(404, 'NOT_FOUND', `Vendor #${id} not found.`);
  }
  return { ...vendor, has_documents: false };
}

function checkVendorDuplicates(input: VendorInput, excludeId?: number): string[] {
  const warnings: string[] = [];
  if (input.gstin) {
    const sameNameAndGstin = excludeId
      ? db
          .prepare('SELECT id FROM vendors WHERE name = ? COLLATE NOCASE AND gstin = ? AND id <> ?')
          .get(input.name, input.gstin, excludeId)
      : db
          .prepare('SELECT id FROM vendors WHERE name = ? COLLATE NOCASE AND gstin = ?')
          .get(input.name, input.gstin);

    if (sameNameAndGstin) {
      throw new AppError(
        409,
        'DUPLICATE_PARTY',
        `A vendor named "${input.name}" with GSTIN ${input.gstin} already exists.`
      );
    }

    const dupGstin = excludeId
      ? db
          .prepare('SELECT id FROM vendors WHERE gstin = ? AND is_active = 1 AND id <> ? LIMIT 1')
          .get(input.gstin, excludeId)
      : db
          .prepare('SELECT id FROM vendors WHERE gstin = ? AND is_active = 1 LIMIT 1')
          .get(input.gstin);

    if (dupGstin) {
      warnings.push('DUPLICATE_GSTIN');
    }
  }
  return warnings;
}

export function createVendor(input: VendorInput): { data: any; warnings: string[] } {
  return db.transaction(() => {
    const warnings = checkVendorDuplicates(input);

    const res = db
      .prepare(
        `INSERT INTO vendors (
          name, contact_person, phone, email, gstin, state_code,
          address_line1, address_line2, city, pincode, payment_terms_days
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.name,
        input.contact_person ?? null,
        input.phone ?? null,
        input.email ?? null,
        input.gstin ?? null,
        input.state_code,
        input.address_line1 ?? null,
        input.address_line2 ?? null,
        input.city ?? null,
        input.pincode ?? null,
        input.payment_terms_days ?? 30
      );

    const id = Number(res.lastInsertRowid);
    logActivity('vendor', id, 'created', `Vendor ${input.name} created`);
    return { data: getVendorById(id), warnings };
  }).immediate();
}

export function updateVendor(id: number, input: VendorInput): { data: any; warnings: string[] } {
  return db.transaction(() => {
    const existing = db.prepare('SELECT id FROM vendors WHERE id = ?').get(id);
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', `Vendor #${id} not found.`);
    }

    const warnings = checkVendorDuplicates(input, id);

    db.prepare(
      `UPDATE vendors SET
        name = ?, contact_person = ?, phone = ?, email = ?, gstin = ?, state_code = ?,
        address_line1 = ?, address_line2 = ?, city = ?, pincode = ?, payment_terms_days = ?
       WHERE id = ?`
    ).run(
      input.name,
      input.contact_person ?? null,
      input.phone ?? null,
      input.email ?? null,
      input.gstin ?? null,
      input.state_code,
      input.address_line1 ?? null,
      input.address_line2 ?? null,
      input.city ?? null,
      input.pincode ?? null,
      input.payment_terms_days ?? 30,
      id
    );

    logActivity('vendor', id, 'updated', `Vendor ${input.name} updated`);
    return { data: getVendorById(id), warnings };
  }).immediate();
}

export function deactivateVendor(id: number): any {
  return db.transaction(() => {
    const existing: any = db.prepare('SELECT * FROM vendors WHERE id = ?').get(id);
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', `Vendor #${id} not found.`);
    }
    db.prepare('UPDATE vendors SET is_active = 0 WHERE id = ?').run(id);
    logActivity('vendor', id, 'deactivated', `Vendor ${existing.name} deactivated`);
    return getVendorById(id);
  }).immediate();
}

export function activateVendor(id: number): any {
  return db.transaction(() => {
    const existing: any = db.prepare('SELECT * FROM vendors WHERE id = ?').get(id);
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', `Vendor #${id} not found.`);
    }
    db.prepare('UPDATE vendors SET is_active = 1 WHERE id = ?').run(id);
    logActivity('vendor', id, 'activated', `Vendor ${existing.name} activated`);
    return getVendorById(id);
  }).immediate();
}

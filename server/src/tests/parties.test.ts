import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { GST_STATES, vendorInputSchema, customerInputSchema } from 'stockbill-shared';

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

import * as vendorsService from '../services/vendors.service.js';
import * as customersService from '../services/customers.service.js';

describe('Vendors & Customers Service (Stage 2 Gate)', () => {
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
  });

  afterEach(() => {
    db.close();
  });

  it('rejects GSTIN/state mismatch via schema', () => {
    const res = vendorInputSchema.safeParse({
      name: 'Mismatch Co',
      gstin: '33AABCU9603R1ZM',
      state_code: '29',
    });
    expect(res.success).toBe(false);
  });

  it('CRUD + soft delete hides vendor from default list', () => {
    const input = vendorInputSchema.parse({
      name: 'Apex Suppliers',
      gstin: '29AABCU9603R1ZM',
      state_code: '29',
      city: 'Bengaluru',
    });
    const created = vendorsService.createVendor(input);
    expect(created.data.name).toBe('Apex Suppliers');
    expect(created.warnings).toEqual([]);

    expect(vendorsService.listVendors({ page: 1, pageSize: 20, q: '' }).total).toBe(1);

    vendorsService.deactivateVendor(created.data.id);
    expect(vendorsService.listVendors({ page: 1, pageSize: 20, q: '' }).total).toBe(0);
    expect(vendorsService.listVendors({ page: 1, pageSize: 20, q: '', filter: 'inactive' }).total).toBe(1);

    vendorsService.activateVendor(created.data.id);
    expect(vendorsService.listVendors({ page: 1, pageSize: 20, q: '' }).total).toBe(1);
  });

  it('warns on duplicate GSTIN with different name, blocks same name + same GSTIN', () => {
    const c1 = customerInputSchema.parse({
      name: 'Customer One',
      gstin: '29AABCU9603R1ZM',
      state_code: '29',
    });
    customersService.createCustomer(c1);

    const c2 = customerInputSchema.parse({
      name: 'Customer Two',
      gstin: '29AABCU9603R1ZM',
      state_code: '29',
    });
    const res2 = customersService.createCustomer(c2);
    expect(res2.warnings).toContain('DUPLICATE_GSTIN');

    expect(() => customersService.createCustomer(c1)).toThrow(/already exists/i);
  });
});

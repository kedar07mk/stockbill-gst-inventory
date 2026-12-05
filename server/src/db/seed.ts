import db from './connection.js';
import { runMigrations } from './migrate.js';
import { GST_STATES } from 'stockbill-shared';
import { postLedger } from '../services/ledger.service.js';
import { logActivity } from '../services/activity.service.js';

export function seedDatabase() {
  runMigrations();

  const checkCompany = db.prepare('SELECT id FROM company_settings WHERE id = 1').get();
  if (checkCompany) {
    console.log('Database already seeded.');
    return;
  }

  console.log('Seeding database with realistic industrial data...');

  const seedTx = db.transaction(() => {
    const insertState = db.prepare('INSERT OR IGNORE INTO states (code, name) VALUES (?, ?)');
    for (const [code, name] of Object.entries(GST_STATES)) {
      insertState.run(code, name);
    }

    const insertUnit = db.prepare('INSERT OR IGNORE INTO units (code, name) VALUES (?, ?)');
    const units = [
      ['pcs', 'Pieces'],
      ['kg', 'Kilogram'],
      ['ltr', 'Liter'],
      ['box', 'Box'],
      ['mtr', 'Meter'],
      ['pair', 'Pair'],
    ];
    for (const [code, name] of units) {
      insertUnit.run(code, name);
    }

    const insertTax = db.prepare('INSERT OR IGNORE INTO tax_rates (rate_bp, label, is_active) VALUES (?, ?, ?)');
    const taxRates = [
      [0, '0%', 1],
      [500, '5%', 1],
      [1200, '12%', 1],
      [1800, '18%', 1],
      [2800, '28%', 1],
      [4000, '40%', 1],
    ];
    for (const [rate, label, active] of taxRates) {
      insertTax.run(rate, label, active);
    }

    db.prepare(`
      INSERT INTO company_settings (
        id, legal_name, trade_name, gstin, pan, address_line1, address_line2, city, state_code, pincode,
        phone, email, bank_name, bank_account_no, bank_ifsc, bank_branch, invoice_terms, invoice_footer,
        default_payment_terms_days, allow_negative_stock, allow_over_receipt
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 30, 0, 0)
    `).run(
      'Shree Ganesh Industrial Supplies Pvt Ltd',
      'Shree Ganesh Supplies',
      '29AABCS1429B1Z8',
      'AABCS1429B',
      '#42, 1st Cross, Peenya Industrial Area',
      'Phase 3',
      'Bengaluru',
      '29',
      '560058',
      '+91 80 2345 6789',
      'accounts@shreeganeshsupplies.com',
      'HDFC Bank',
      '50200012345678',
      'HDFC0001234',
      'Peenya Branch',
      '1. Goods once sold will not be taken back. 2. Interest @ 18% p.a. will be charged if not paid within due date.',
      'Thank you for your business!'
    );
  });

  seedTx();
}

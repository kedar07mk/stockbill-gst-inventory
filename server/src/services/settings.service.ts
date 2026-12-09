import db from '../db/connection.js';
import { logActivity } from './activity.service.js';
import type { CompanySettingsInput } from 'stockbill-shared';

export function getSettings(): any {
  return db.prepare('SELECT * FROM company_settings WHERE id = 1').get();
}

export function updateSettings(input: CompanySettingsInput): { data: any; warnings: string[] } {
  return db.transaction(() => {
    const existing: any = db.prepare('SELECT state_code FROM company_settings WHERE id = 1').get();
    const warnings: string[] = [];

    if (existing && existing.state_code !== input.state_code) {
      warnings.push('Company state changed: this affects tax type (CGST+SGST vs IGST) on future documents only.');
    }

    db.prepare(
      `UPDATE company_settings SET
        legal_name = ?, trade_name = ?, gstin = ?, pan = ?,
        address_line1 = ?, address_line2 = ?, city = ?, state_code = ?, pincode = ?,
        phone = ?, email = ?,
        bank_name = ?, bank_account_no = ?, bank_ifsc = ?, bank_branch = ?,
        invoice_terms = ?, invoice_footer = ?,
        default_payment_terms_days = ?, allow_negative_stock = ?, allow_over_receipt = ?,
        books_locked_until = ?
       WHERE id = 1`
    ).run(
      input.legal_name,
      input.trade_name ?? null,
      input.gstin ?? null,
      input.pan ?? null,
      input.address_line1 ?? null,
      input.address_line2 ?? null,
      input.city ?? null,
      input.state_code,
      input.pincode ?? null,
      input.phone ?? null,
      input.email ?? null,
      input.bank_name ?? null,
      input.bank_account_no ?? null,
      input.bank_ifsc ?? null,
      input.bank_branch ?? null,
      input.invoice_terms ?? null,
      input.invoice_footer ?? null,
      input.default_payment_terms_days,
      input.allow_negative_stock,
      input.allow_over_receipt,
      input.books_locked_until ?? null
    );

    logActivity('settings', 1, 'updated', 'Settings changed');
    return { data: getSettings(), warnings };
  }).immediate();
}

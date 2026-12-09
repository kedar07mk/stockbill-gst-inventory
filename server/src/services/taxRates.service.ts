import db from '../db/connection.js';
import { AppError } from '../middleware/error.middleware.js';

export function listTaxRates(): any[] {
  return db.prepare('SELECT * FROM tax_rates ORDER BY rate_bp ASC').all();
}

export function createTaxRate(rateBp: number): any {
  const existing = db.prepare('SELECT id FROM tax_rates WHERE rate_bp = ?').get(rateBp);
  if (existing) {
    throw new AppError(409, 'DUPLICATE_TAX_RATE', `A tax rate of ${rateBp / 100}% already exists.`);
  }
  const label = `${rateBp / 100}%`;
  const res = db
    .prepare('INSERT INTO tax_rates (rate_bp, label, is_active) VALUES (?, ?, 1)')
    .run(rateBp, label);
  return db.prepare('SELECT * FROM tax_rates WHERE id = ?').get(Number(res.lastInsertRowid));
}

export function toggleTaxRate(id: number): any {
  return db.transaction(() => {
    const rate: any = db.prepare('SELECT * FROM tax_rates WHERE id = ?').get(id);
    if (!rate) {
      throw new AppError(404, 'NOT_FOUND', `Tax rate #${id} not found.`);
    }

    if (rate.is_active === 1) {
      const activeCount: any = db
        .prepare('SELECT COUNT(*) as cnt FROM tax_rates WHERE is_active = 1')
        .get();
      if (activeCount.cnt <= 1) {
        throw new AppError(
          422,
          'LAST_ACTIVE_TAX_RATE',
          'Cannot deactivate the last active tax rate.'
        );
      }
    }

    const nextActive = rate.is_active === 1 ? 0 : 1;
    db.prepare('UPDATE tax_rates SET is_active = ? WHERE id = ?').run(nextActive, id);
    return db.prepare('SELECT * FROM tax_rates WHERE id = ?').get(id);
  }).immediate();
}

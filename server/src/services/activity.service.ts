import db from '../db/connection.js';

export function logActivity(entityType: string, entityId: number, action: string, summary: string, meta?: any) {
  db.prepare(`
    INSERT INTO activity_log (entity_type, entity_id, action, summary, meta_json)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    entityType,
    entityId,
    action,
    summary,
    meta ? JSON.stringify(meta) : null
  );
}

import db from '../db/connection.js';
import { GST_STATES } from 'stockbill-shared';

export function getNextDocNumber(docType: string, docDate: string): string {
  // Determine fiscal year: April to March. E.g., 2026-05-10 -> FY '26-27'
  const date = new Date(docDate);
  const year = date.getFullYear();
  const month = date.getMonth() + 1; // 1-12
  let startYearYY: number;
  let endYearYY: number;

  if (month >= 4) {
    startYearYY = year % 100;
    endYearYY = (year + 1) % 100;
  } else {
    startYearYY = (year - 1) % 100;
    endYearYY = year % 100;
  }

  const fy = `${String(startYearYY).padStart(2, '0')}-${String(endYearYY).padStart(2, '0')}`;

  const row: any = db.prepare(
    'SELECT last_no FROM document_sequences WHERE doc_type = ? AND fy = ?'
  ).get(docType, fy);

  let nextNo = 1;
  if (row) {
    nextNo = row.last_no + 1;
    db.prepare(
      'UPDATE document_sequences SET last_no = ? WHERE doc_type = ? AND fy = ?'
    ).run(nextNo, docType, fy);
  } else {
    db.prepare(
      'INSERT INTO document_sequences (doc_type, fy, last_no) VALUES (?, ?, ?)'
    ).run(docType, fy, nextNo);
  }

  const paddedNo = String(nextNo).padStart(docType === 'INV' ? 5 : 4, '0');
  return `${docType}/${fy}/${paddedNo}`;
}

export function getFiscalYear(docDate: string): string {
  const date = new Date(docDate);
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const startYearYY = month >= 4 ? year % 100 : (year - 1) % 100;
  const endYearYY = month >= 4 ? (year + 1) % 100 : year % 100;
  return `${String(startYearYY).padStart(2, '0')}-${String(endYearYY).padStart(2, '0')}`;
}

const DOC_TYPES = ['PO', 'RCV', 'BILL', 'SO', 'INV', 'ADJ', 'PAY-IN', 'PAY-OUT'] as const;

export function previewNextDocNumbers(docDate?: string): { fy: string; preview: Record<string, string> } {
  const dateStr = docDate || new Date().toISOString().slice(0, 10);
  const fy = getFiscalYear(dateStr);
  const rows: any[] = db
    .prepare('SELECT doc_type, last_no FROM document_sequences WHERE fy = ?')
    .all(fy);

  const map = new Map<string, number>();
  for (const r of rows) {
    map.set(r.doc_type, r.last_no);
  }

  const preview: Record<string, string> = {};
  for (const dt of DOC_TYPES) {
    const nextNo = (map.get(dt) ?? 0) + 1;
    const padded = String(nextNo).padStart(dt === 'INV' ? 5 : 4, '0');
    preview[dt] = `${dt}/${fy}/${padded}`;
  }

  return { fy, preview };
}

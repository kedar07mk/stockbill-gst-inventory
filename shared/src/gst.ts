import { roundHalfUp } from './money.js';
import { amountInWordsINR } from './words.js';

export interface LineInput {
  qty_milli: number;
  rate_paise: number;
  discount_type?: 'percent' | 'amount' | null;
  discount_value?: number;
  gst_rate_bp: number;
  hsn_code?: string | null;
  description?: string | null;
  unit?: string;
}

export interface DocumentInput {
  lines: LineInput[];
  supply_type: 'intra' | 'inter';
  discount_type?: 'percent' | 'amount' | null;
  discount_value?: number;
}

export interface LineResult {
  line_no: number;
  gross_paise: number;
  line_discount_paise: number;
  line_net_paise: number;
  invoice_discount_share_paise: number;
  taxable_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  line_total_paise: number;
  gst_rate_bp: number;
}

export interface HsnSummaryItem {
  hsn_code: string;
  gst_rate_bp: number;
  taxable_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
}

export interface DocumentResult {
  lines: LineResult[];
  taxable_total_paise: number;
  cgst_total_paise: number;
  sgst_total_paise: number;
  igst_total_paise: number;
  document_discount_paise: number;
  pre_round_total_paise: number;
  round_off_paise: number;
  total_paise: number;
  hsn_summary: HsnSummaryItem[];
  amount_in_words: string;
}

export function calcDocument(input: DocumentInput): DocumentResult {
  const { lines, supply_type, discount_type, discount_value = 0 } = input;

  let totalLineNet = 0;
  const processedLines = lines.map((line, idx) => {
    const gross = roundHalfUp(line.qty_milli * line.rate_paise, 1000);
    let lineDisc = 0;
    if (line.discount_type === 'percent') {
      lineDisc = Math.min(roundHalfUp(gross * (line.discount_value || 0), 10000), gross);
    } else if (line.discount_type === 'amount') {
      lineDisc = Math.min(line.discount_value || 0, gross);
    }
    const lineNet = Math.max(0, gross - lineDisc);
    totalLineNet += lineNet;

    return {
      line_no: idx + 1,
      gross_paise: gross,
      line_discount_paise: lineDisc,
      line_net_paise: lineNet,
      gst_rate_bp: line.gst_rate_bp,
      hsn_code: line.hsn_code || 'Unclassified',
    };
  });

  // Document discount
  let docDisc = 0;
  if (discount_type === 'percent') {
    docDisc = Math.min(roundHalfUp(totalLineNet * discount_value, 10000), totalLineNet);
  } else if (discount_type === 'amount') {
    docDisc = Math.min(discount_value, totalLineNet);
  }

  // Allocate document discount pro-rata by line_net
  let allocatedDiscSum = 0;
  const linesWithShares = processedLines.map((l, idx) => {
    let share = 0;
    if (totalLineNet > 0 && docDisc > 0) {
      if (idx === processedLines.length - 1) {
        // Last line takes leftover to guarantee exact sum equal to docDisc
        share = docDisc - allocatedDiscSum;
      } else {
        share = Math.floor((docDisc * l.line_net_paise) / totalLineNet);
        allocatedDiscSum += share;
      }
    }
    const taxable = Math.max(0, l.line_net_paise - share);
    return {
      ...l,
      invoice_discount_share_paise: share,
      taxable_paise: taxable,
    };
  });

  let taxableTotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;

  const finalLines: LineResult[] = linesWithShares.map((l) => {
    let cgst = 0;
    let sgst = 0;
    let igst = 0;

    if (supply_type === 'intra') {
      cgst = roundHalfUp(l.taxable_paise * l.gst_rate_bp, 20000);
      sgst = cgst;
    } else {
      igst = roundHalfUp(l.taxable_paise * l.gst_rate_bp, 10000);
    }

    const lineTotal = l.taxable_paise + cgst + sgst + igst;

    taxableTotal += l.taxable_paise;
    cgstTotal += cgst;
    sgstTotal += sgst;
    igstTotal += igst;

    return {
      line_no: l.line_no,
      gross_paise: l.gross_paise,
      line_discount_paise: l.line_discount_paise,
      line_net_paise: l.line_net_paise,
      invoice_discount_share_paise: l.invoice_discount_share_paise,
      taxable_paise: l.taxable_paise,
      cgst_paise: cgst,
      sgst_paise: sgst,
      igst_paise: igst,
      line_total_paise: lineTotal,
      gst_rate_bp: l.gst_rate_bp,
    };
  });

  const preRound = taxableTotal + cgstTotal + sgstTotal + igstTotal;
  const total = roundHalfUp(preRound, 100) * 100;
  const roundOff = total - preRound;

  // HSN Summary (grouped by HSN + GST rate)
  const hsnMap: Record<string, HsnSummaryItem> = {};
  for (const l of finalLines) {
    const hsn = lines[l.line_no - 1].hsn_code || 'Unclassified';
    const key = `${hsn}::${l.gst_rate_bp}`;
    if (!hsnMap[key]) {
      hsnMap[key] = {
        hsn_code: hsn,
        gst_rate_bp: l.gst_rate_bp,
        taxable_paise: 0,
        cgst_paise: 0,
        sgst_paise: 0,
        igst_paise: 0,
      };
    }
    hsnMap[key].taxable_paise += l.taxable_paise;
    hsnMap[key].cgst_paise += l.cgst_paise;
    hsnMap[key].sgst_paise += l.sgst_paise;
    hsnMap[key].igst_paise += l.igst_paise;
  }

  return {
    lines: finalLines,
    taxable_total_paise: taxableTotal,
    cgst_total_paise: cgstTotal,
    sgst_total_paise: sgstTotal,
    igst_total_paise: igstTotal,
    document_discount_paise: docDisc,
    pre_round_total_paise: preRound,
    round_off_paise: roundOff,
    total_paise: total,
    hsn_summary: Object.values(hsnMap),
    amount_in_words: amountInWordsINR(total),
  };
}


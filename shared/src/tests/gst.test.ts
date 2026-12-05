import { describe, it, expect } from 'vitest';
import { calcDocument } from '../gst.js';
import { amountInWordsINR } from '../words.js';
import { validateGSTIN } from '../gstin.js';
import { roundHalfUp, roundHalfUpToDen, formatINR } from '../money.js';

describe('Shared Package Tests', () => {
  it('should calculate money roundHalfUp correctly', () => {
    expect(roundHalfUp(1565068, 100)).toBe(15651);
    expect(roundHalfUpToDen(1565068, 100)).toBe(1565100);
  });

  it('should format INR correctly', () => {
    expect(formatINR(12345678)).toBe('₹1,23,456.78');
  });

  it('should convert amount in words INR correctly', () => {
    expect(amountInWordsINR(0)).toBe('Rupees Zero Only');
    expect(amountInWordsINR(10100)).toBe('Rupees One Hundred and One Only');
    expect(amountInWordsINR(10000000)).toBe('Rupees One Lakh Only');
    expect(amountInWordsINR(1565100)).toBe('Rupees Fifteen Thousand Six Hundred and Fifty-One Only');
  });

  it('should validate GSTIN and state codes correctly', () => {
    expect(validateGSTIN('29AABCS1429B1Z8', '29').valid).toBe(true);
    expect(validateGSTIN('07AABCS1429B1Z8', '29').valid).toBe(false);
    expect(validateGSTIN('INVALIDGSTIN').valid).toBe(false);
  });

  it('should pass §6.3 Intra fixture', () => {
    const res = calcDocument({
      supply_type: 'intra',
      discount_type: 'amount',
      discount_value: 100000, // ₹1,000.00 flat
      lines: [
        {
          qty_milli: 10000, // 10 pcs
          rate_paise: 100000, // ₹1,000.00
          discount_type: 'percent',
          discount_value: 500, // 5%
          gst_rate_bp: 1800, // 18%
          hsn_code: '8482',
          description: 'Bearing 6204',
          unit: 'pcs',
        },
        {
          qty_milli: 2000, // 2 pcs
          rate_paise: 250000, // ₹2,500.00
          discount_type: null,
          discount_value: 0,
          gst_rate_bp: 1200, // 12%
          hsn_code: '4010',
          description: 'V-Belt B52',
          unit: 'pcs',
        },
      ],
    });

    expect(res.total_paise).toBe(1565100); // ₹15,651.00
    expect(res.round_off_paise).toBe(32); // +0.32
    expect(res.cgst_total_paise).toBe(107534);
    expect(res.sgst_total_paise).toBe(107534);
  });

  it('should pass §6.3 Inter fixture', () => {
    const res = calcDocument({
      supply_type: 'inter',
      discount_type: 'amount',
      discount_value: 100000,
      lines: [
        {
          qty_milli: 10000,
          rate_paise: 100000,
          discount_type: 'percent',
          discount_value: 500,
          gst_rate_bp: 1800,
          hsn_code: '8482',
        },
        {
          qty_milli: 2000,
          rate_paise: 250000,
          discount_type: null,
          discount_value: 0,
          gst_rate_bp: 1200,
          hsn_code: '4010',
        },
      ],
    });

    expect(res.total_paise).toBe(1565100); // ₹15,651.00
    expect(res.round_off_paise).toBe(31); // +0.31
    expect(res.igst_total_paise).toBe(215069);
  });

  it('property test: sum of discount shares equals document discount', () => {
    const res = calcDocument({
      supply_type: 'intra',
      discount_type: 'amount',
      discount_value: 12345, // ₹123.45
      lines: [
        { qty_milli: 5000, rate_paise: 45000, gst_rate_bp: 1800 },
        { qty_milli: 2500, rate_paise: 89000, gst_rate_bp: 1200 },
        { qty_milli: 10000, rate_paise: 12000, gst_rate_bp: 500 },
      ],
    });

    const sumShares = res.lines.reduce((acc: number, l: any) => acc + l.invoice_discount_share_paise, 0);
    expect(sumShares).toBe(12345);
  });
});

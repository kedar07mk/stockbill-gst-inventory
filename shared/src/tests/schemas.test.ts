import { describe, it, expect } from 'vitest';
import {
  itemInputSchema,
  vendorInputSchema,
  customerInputSchema,
  adjustmentInputSchema,
  companySettingsSchema,
  listQuerySchema,
} from '../schemas/index.js';

describe('Shared Zod Schemas', () => {
  describe('itemInputSchema', () => {
    it('accepts valid item and uppercases/trims SKU', () => {
      const parsed = itemInputSchema.parse({
        name: 'Hex Bolt M10',
        sku: '  hb-m10-ss  ',
        hsn_code: '73181500',
        unit: 'pcs',
        cost_price_paise: 1200,
        selling_price_paise: 1800,
        gst_rate_bp: 1800,
        opening_stock_milli: 50000,
        reorder_level_milli: 10000,
      });
      expect(parsed.sku).toBe('HB-M10-SS');
      expect(parsed.hsn_code).toBe('73181500');
    });

    it('rejects invalid HSN code (non-digits, too short, too long)', () => {
      const base = {
        name: 'Bolt',
        sku: 'B1',
        unit: 'pcs',
        cost_price_paise: 100,
        selling_price_paise: 200,
        gst_rate_bp: 1800,
      };
      expect(itemInputSchema.safeParse({ ...base, hsn_code: '731' }).success).toBe(false);
      expect(itemInputSchema.safeParse({ ...base, hsn_code: '123456789' }).success).toBe(false);
      expect(itemInputSchema.safeParse({ ...base, hsn_code: '73AB' }).success).toBe(false);
      expect(itemInputSchema.parse({ ...base, hsn_code: '' }).hsn_code).toBeNull();
    });
  });

  describe('partyInputSchema (vendor & customer)', () => {
    it('accepts valid vendor with matching GSTIN and state_code', () => {
      const parsed = vendorInputSchema.parse({
        name: 'Sri Lakshmi Steel',
        gstin: '29aabcu9603r1zm',
        state_code: '29',
        phone: '+91 9876543210',
        pincode: '560001',
        payment_terms_days: 30,
      });
      expect(parsed.gstin).toBe('29AABCU9603R1ZM');
    });

    it('converts empty GSTIN to null for unregistered B2C customer', () => {
      const parsed = customerInputSchema.parse({
        name: 'Walk-in Customer',
        gstin: '   ',
        state_code: '29',
      });
      expect(parsed.gstin).toBeNull();
    });

    it('rejects GSTIN with state prefix mismatch', () => {
      const res = vendorInputSchema.safeParse({
        name: 'Mismatch Vendor',
        gstin: '33AABCU9603R1ZM',
        state_code: '29',
      });
      expect(res.success).toBe(false);
    });

    it('rejects invalid GSTIN format and invalid state code', () => {
      expect(
        customerInputSchema.safeParse({
          name: 'Bad GSTIN',
          gstin: '29INVALID123',
          state_code: '29',
        }).success
      ).toBe(false);

      expect(
        customerInputSchema.safeParse({
          name: 'Bad State',
          state_code: '98',
        }).success
      ).toBe(false);
    });
  });

  describe('adjustmentInputSchema', () => {
    it('accepts valid adjustment with distinct items', () => {
      const parsed = adjustmentInputSchema.parse({
        adj_date: '2026-12-09',
        reason: 'damaged',
        lines: [
          { item_id: 1, direction: 'decrease', qty_milli: 2000 },
          { item_id: 2, direction: 'increase', qty_milli: 1000 },
        ],
      });
      expect(parsed.lines).toHaveLength(2);
    });

    it('rejects duplicate item_id in lines', () => {
      const res = adjustmentInputSchema.safeParse({
        adj_date: '2026-12-09',
        reason: 'stocktake_audit',
        lines: [
          { item_id: 1, direction: 'decrease', qty_milli: 1000 },
          { item_id: 1, direction: 'increase', qty_milli: 500 },
        ],
      });
      expect(res.success).toBe(false);
    });
  });

  describe('companySettingsSchema', () => {
    it('validates PAN and GSTIN against state_code', () => {
      const valid = companySettingsSchema.safeParse({
        legal_name: 'Apex Industrial',
        gstin: '29AABCU9603R1ZM',
        pan: 'aabcu9603r',
        state_code: '29',
        default_payment_terms_days: 30,
        allow_negative_stock: false,
        allow_over_receipt: false,
      });
      expect(valid.success).toBe(true);
      if (valid.success) {
        expect(valid.data.pan).toBe('AABCU9603R');
        expect(valid.data.allow_negative_stock).toBe(0);
      }

      const badPan = companySettingsSchema.safeParse({
        legal_name: 'Apex Industrial',
        pan: 'INVALIDPAN',
        state_code: '29',
      });
      expect(badPan.success).toBe(false);
    });
  });

  describe('listQuerySchema', () => {
    it('enforces pageSize <= 100 and defaults', () => {
      expect(listQuerySchema.parse({}).pageSize).toBe(20);
      expect(listQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false);
    });
  });
});

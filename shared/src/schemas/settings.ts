import { z } from 'zod';
import {
  emptyToNull,
  optionalEmailSchema,
  optionalGstinSchema,
  optionalPhoneSchema,
  optionalPincodeSchema,
  optionalString,
  stateCodeSchema,
} from './common.js';

export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

const boolOrBit = z
  .union([z.boolean(), z.literal(0), z.literal(1)])
  .transform((v) => (v === true || v === 1 ? 1 : 0));

export const companySettingsSchema = z
  .object({
    legal_name: z.string().trim().min(1, 'Legal name is required').max(200),
    trade_name: optionalString,
    gstin: optionalGstinSchema,
    pan: z.preprocess(
      (val) => {
        if (typeof val === 'string') {
          const trimmed = val.trim().toUpperCase();
          return trimmed === '' ? null : trimmed;
        }
        return val === undefined ? null : val;
      },
      z.string().regex(PAN_REGEX, 'Invalid PAN format (expected e.g. AABCU9603R)').nullable().optional()
    ),
    address_line1: optionalString,
    address_line2: optionalString,
    city: optionalString,
    state_code: stateCodeSchema,
    pincode: optionalPincodeSchema,
    phone: optionalPhoneSchema,
    email: optionalEmailSchema,
    bank_name: optionalString,
    bank_account_no: optionalString,
    bank_ifsc: optionalString,
    bank_branch: optionalString,
    invoice_terms: optionalString,
    invoice_footer: optionalString,
    default_payment_terms_days: z.number().int().min(0).max(365).default(30),
    allow_negative_stock: boolOrBit.default(0),
    allow_over_receipt: boolOrBit.default(0),
    books_locked_until: z.preprocess(
      emptyToNull,
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Lock date must be YYYY-MM-DD')
        .nullable()
        .optional()
    ),
  })
  .superRefine((data, ctx) => {
    if (data.gstin && data.gstin.substring(0, 2) !== data.state_code) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['gstin'],
        message: `GSTIN state prefix (${data.gstin.substring(0, 2)}) must match company state (${data.state_code})`,
      });
    }
  });

export type CompanySettingsInput = z.infer<typeof companySettingsSchema>;

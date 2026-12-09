import { z } from 'zod';
import {
  optionalEmailSchema,
  optionalGstinSchema,
  optionalPhoneSchema,
  optionalPincodeSchema,
  optionalString,
  stateCodeSchema,
} from './common.js';

const basePartyFields = {
  name: z.string().trim().min(1, 'Name is required').max(200),
  contact_person: optionalString,
  phone: optionalPhoneSchema,
  email: optionalEmailSchema,
  gstin: optionalGstinSchema,
  state_code: stateCodeSchema,
  city: optionalString,
  pincode: optionalPincodeSchema,
  payment_terms_days: z.number().int().min(0).max(365).default(30),
};

function checkGstinState(
  data: { gstin?: string | null; state_code: string },
  ctx: z.RefinementCtx
) {
  if (data.gstin && data.gstin.substring(0, 2) !== data.state_code) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['gstin'],
      message: `GSTIN state prefix (${data.gstin.substring(0, 2)}) must match selected state (${data.state_code})`,
    });
  }
}

const baseVendorSchema = z.object(basePartyFields).extend({
  address_line1: optionalString,
  address_line2: optionalString,
});

const baseCustomerSchema = z.object(basePartyFields).extend({
  billing_address: optionalString,
  shipping_address: optionalString,
});

export function partyInputSchema(kind: 'vendor'): z.ZodEffects<typeof baseVendorSchema>;
export function partyInputSchema(kind: 'customer'): z.ZodEffects<typeof baseCustomerSchema>;
export function partyInputSchema(kind: 'vendor' | 'customer') {
  if (kind === 'vendor') {
    return baseVendorSchema.superRefine(checkGstinState);
  }
  return baseCustomerSchema.superRefine(checkGstinState);
}

export const vendorInputSchema = partyInputSchema('vendor');
export const customerInputSchema = partyInputSchema('customer');

export type VendorInput = z.infer<typeof vendorInputSchema>;
export type CustomerInput = z.infer<typeof customerInputSchema>;

import { z } from 'zod';
import { emptyToNull, optionalString } from './common.js';

export const itemInputSchema = z.object({
  name: z.string().trim().min(1, 'Item name is required').max(200),
  sku: z
    .string()
    .trim()
    .min(1, 'SKU is required')
    .max(50)
    .transform((v) => v.toUpperCase()),
  description: optionalString,
  hsn_code: z.preprocess(
    emptyToNull,
    z
      .string()
      .regex(/^\d{4,8}$/, 'HSN code must be 4 to 8 digits')
      .nullable()
      .optional()
  ),
  unit: z.string().trim().min(1, 'Unit is required'),
  cost_price_paise: z.number().int().min(0, 'Cost price cannot be negative'),
  selling_price_paise: z.number().int().min(0, 'Selling price cannot be negative'),
  gst_rate_bp: z.number().int().min(0, 'GST rate cannot be negative'),
  opening_stock_milli: z.number().int().min(0, 'Opening stock cannot be negative').optional().default(0),
  reorder_level_milli: z.number().int().min(0, 'Reorder level cannot be negative').optional().default(0),
});

export type ItemInput = z.infer<typeof itemInputSchema>;

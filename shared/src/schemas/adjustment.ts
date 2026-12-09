import { z } from 'zod';
import { isoDateSchema, optionalString } from './common.js';

export const adjustmentLineSchema = z.object({
  item_id: z.number().int().positive('Item is required'),
  direction: z.enum(['increase', 'decrease']),
  qty_milli: z.number().int().positive('Quantity must be greater than zero'),
});

export const adjustmentInputSchema = z
  .object({
    adj_date: isoDateSchema,
    reason: z.enum(['damaged', 'stocktake_audit', 'internal_use']),
    notes: optionalString,
    lines: z.array(adjustmentLineSchema).min(1, 'At least one item line is required'),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<number>();
    data.lines.forEach((line, idx) => {
      if (seen.has(line.item_id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['lines', idx, 'item_id'],
          message: 'Duplicate item in adjustment lines',
        });
      }
      seen.add(line.item_id);
    });
  });

export type AdjustmentLineInput = z.infer<typeof adjustmentLineSchema>;
export type AdjustmentInput = z.infer<typeof adjustmentInputSchema>;

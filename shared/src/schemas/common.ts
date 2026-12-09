import { z } from 'zod';
import { GST_STATES } from '../states.js';

export const listQuerySchema = z.object({
  q: z.string().trim().optional().default(''),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.string().trim().optional(),
  filter: z.string().trim().optional(),
});

export type ListQuery = z.infer<typeof listQuerySchema>;

export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

export const emptyToNull = (val: unknown) => {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed === '' ? null : trimmed;
  }
  return val === undefined ? null : val;
};

export const optionalString = z.preprocess(
  emptyToNull,
  z.string().nullable().optional()
);

export const stateCodeSchema = z
  .string()
  .trim()
  .refine((val) => val in GST_STATES, {
    message: 'Invalid GST state code',
  });

export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const optionalGstinSchema = z.preprocess(
  (val) => {
    if (typeof val === 'string') {
      const trimmed = val.trim().toUpperCase();
      return trimmed === '' ? null : trimmed;
    }
    return val === undefined ? null : val;
  },
  z
    .string()
    .regex(GSTIN_REGEX, 'Invalid GSTIN format (expected e.g. 29AABCU9603R1ZM)')
    .nullable()
    .optional()
);

export const INDIAN_PHONE_REGEX = /^(\+91[\-\s]?)?[6-9]\d{9}$|^(\+91[\-\s]?)?0?\d{2,4}[\-\s]?\d{6,8}$/;

export const optionalPhoneSchema = z.preprocess(
  emptyToNull,
  z
    .string()
    .regex(INDIAN_PHONE_REGEX, 'Invalid Indian phone number')
    .nullable()
    .optional()
);

export const optionalEmailSchema = z.preprocess(
  emptyToNull,
  z.string().email('Invalid email address').nullable().optional()
);

export const optionalPincodeSchema = z.preprocess(
  emptyToNull,
  z
    .string()
    .regex(/^\d{6}$/, 'Pincode must be 6 digits')
    .nullable()
    .optional()
);

export const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

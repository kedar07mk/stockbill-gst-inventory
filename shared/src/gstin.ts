import { GST_STATES } from './states.js';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function validateGSTIN(gstin: string, expectedStateCode?: string): { valid: boolean; error?: string } {
  if (!gstin) return { valid: false, error: 'GSTIN is required' };
  const upper = gstin.trim().toUpperCase();
  if (!GSTIN_REGEX.test(upper)) {
    return { valid: false, error: 'Invalid GSTIN format. Expected format: 22AAAAA0000A1Z5' };
  }
  const stateCode = upper.substring(0, 2);
  if (!GST_STATES[stateCode]) {
    return { valid: false, error: `Invalid State Code prefix in GSTIN: ${stateCode}` };
  }
  if (expectedStateCode && stateCode !== expectedStateCode) {
    return { valid: false, error: `GSTIN state prefix (${stateCode}) does not match address state code (${expectedStateCode})` };
  }
  return { valid: true };
}

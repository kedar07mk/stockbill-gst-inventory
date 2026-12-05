export function toMilli(qty: number): number {
  return Math.round(qty * 1000);
}

export function fromMilli(milli: number): number {
  return milli / 1000;
}

export function formatQty(milli: number, unit: string): string {
  const val = milli / 1000;
  // If whole number, format without decimals, else up to 3 decimals
  const formatted = Number.isInteger(val) ? val.toString() : val.toFixed(3).replace(/\.?0+$/, '');
  return `${formatted} ${unit}`;
}

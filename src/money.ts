import { ValidationError } from './errors.js';

const AMOUNT_PATTERN = /^\d+(\.\d+)?$/;

/** Parse a human amount like "12", "12.5" or "12.50" into integer minor units. */
export function parseMoney(input: string, decimals = 2): number {
  const trimmed = input.trim();
  if (!AMOUNT_PATTERN.test(trimmed)) {
    throw new ValidationError(`"${input}" is not a valid amount`);
  }
  const [whole, frac = ''] = trimmed.split('.');
  if (frac.length > decimals) {
    throw new ValidationError(`amount has more than ${decimals} decimal places: "${input}"`);
  }
  const minor = Number(whole) * 10 ** decimals + Number(frac.padEnd(decimals, '0'));
  if (!Number.isSafeInteger(minor)) {
    throw new ValidationError('amount is too large');
  }
  return minor;
}

/** Render minor units back to a plain decimal string, e.g. 1234 -> "12.34". */
export function formatMoney(minor: number, decimals = 2): string {
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(minor);
  const factor = 10 ** decimals;
  const whole = Math.floor(abs / factor);
  if (decimals === 0) {
    return `${sign}${whole}`;
  }
  const frac = abs % factor;
  return `${sign}${whole}.${String(frac).padStart(decimals, '0')}`;
}

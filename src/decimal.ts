/**
 * Exact decimal arithmetic on top of `bigint`.
 *
 * Invoices are about money and rounding rules, so floating point is not acceptable:
 * `0.1 + 0.2` must be `0.3`. Values are held as integers scaled by 10^12, which is far
 * more precision than any FatturaPA amount (at most 8 decimals).
 */

const SCALE = 12;
const UNIT = 10n ** BigInt(SCALE);

/** A decimal number with 12 fractional digits of precision. */
export type Dec = bigint;

const DECIMAL_TEXT = /^([+-]?)(\d*)(?:\.(\d*))?$/;

/**
 * Parses a number or a decimal string. Returns `undefined` when the text is not a plain
 * decimal number (exponents, separators and empty strings are rejected).
 */
export function parseDec(value: number | string): Dec | undefined {
  const text = typeof value === 'number' ? numberToText(value) : value.trim();
  const match = DECIMAL_TEXT.exec(text);
  if (!match) return undefined;
  const [, sign = '', whole = '', fraction = ''] = match;
  if (whole === '' && fraction === '') return undefined;
  const scaled =
    BigInt(whole === '' ? '0' : whole) * UNIT + BigInt(fraction.slice(0, SCALE).padEnd(SCALE, '0'));
  return sign === '-' ? -scaled : scaled;
}

function numberToText(value: number): string {
  if (!Number.isFinite(value)) return 'NaN';
  const text = String(value);
  if (!/e/i.test(text)) return text;
  // Very large or very small numbers: expand the exponent form.
  return value.toFixed(SCALE);
}

/** Multiplies two decimals, rounding half away from zero at 12 digits. */
export function mul(a: Dec, b: Dec): Dec {
  return divRound(a * b, UNIT);
}

/** Divides two decimals, rounding half away from zero at 12 digits. */
export function div(a: Dec, b: Dec): Dec {
  return divRound(a * UNIT, b);
}

function divRound(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  const quotient = (n * 2n + d) / (d * 2n);
  return negative ? -quotient : quotient;
}

/**
 * Rounds to `places` decimals, half away from zero (the rule of the technical
 * specifications: the digit 5 rounds up).
 */
export function round(value: Dec, places: number): Dec {
  const unit = 10n ** BigInt(SCALE - places);
  return divRound(value, unit) * unit;
}

/** Absolute value. */
export function abs(value: Dec): Dec {
  return value < 0n ? -value : value;
}

/**
 * Formats with exactly `places` decimals, or with at least `min` and at most `max` when
 * given a range (trailing zeros beyond `min` are removed).
 */
export function format(value: Dec, min: number, max: number = min): string {
  const rounded = round(value, max);
  const negative = rounded < 0n;
  const digits = (negative ? -rounded : rounded).toString().padStart(SCALE + 1, '0');
  const whole = digits.slice(0, digits.length - SCALE);
  let fraction = digits.slice(digits.length - SCALE, digits.length - SCALE + max);
  while (fraction.length > min && fraction.endsWith('0')) fraction = fraction.slice(0, -1);
  const text = fraction === '' ? whole : `${whole}.${fraction}`;
  return negative && /[1-9]/.test(text) ? `-${text}` : text;
}

export const ZERO: Dec = 0n;
export const ONE: Dec = UNIT;
export const HUNDRED: Dec = 100n * UNIT;

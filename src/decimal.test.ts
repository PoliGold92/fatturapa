import { describe, expect, it } from 'vitest';
import { abs, div, format, mul, parseDec, round } from './decimal.js';

const d = (value: number | string): bigint => {
  const parsed = parseDec(value);
  if (parsed === undefined) throw new Error('bad test value');
  return parsed;
};

describe('decimal arithmetic', () => {
  it('is exact where floating point is not', () => {
    expect(format(d('0.1') + d('0.2'), 2)).toBe('0.30');
    expect(format(mul(d('1.1'), d('1.1')), 2, 8)).toBe('1.21');
  });

  it('parses numbers and strings, and refuses anything else', () => {
    expect(parseDec(12.5)).toBe(d('12.5'));
    expect(parseDec(' -3.25 ')).toBe(-d('3.25'));
    expect(parseDec('+7')).toBe(d('7'));
    expect(parseDec('.5')).toBe(d('0.5'));
    for (const bad of ['', '.', 'abc', '1,5', '1e3', '--1']) expect(parseDec(bad)).toBeUndefined();
    expect(parseDec(Number.NaN)).toBeUndefined();
    expect(parseDec(1e15)).toBe(d('1000000000000000'));
  });

  it('rounds half away from zero, as the specifications require', () => {
    expect(format(round(d('1500.2448'), 2), 2)).toBe('1500.24');
    expect(format(round(d('1500.245'), 2), 2)).toBe('1500.25');
    expect(format(round(d('-1500.245'), 2), 2)).toBe('-1500.25');
    expect(format(d('0.005'), 2)).toBe('0.01');
  });

  it('divides with rounding and handles signs', () => {
    expect(format(div(d('10'), d('4')), 2)).toBe('2.50');
    expect(format(div(d('-10'), d('4')), 2)).toBe('-2.50');
    expect(format(div(d('10'), d('-4')), 2)).toBe('-2.50');
    expect(abs(d('-5'))).toBe(d('5'));
    expect(abs(d('5'))).toBe(d('5'));
  });

  it('formats a range of decimals and never writes a negative zero', () => {
    expect(format(d('5'), 2, 8)).toBe('5.00');
    expect(format(d('5.5'), 2, 8)).toBe('5.50');
    expect(format(d('5.123456789'), 2, 8)).toBe('5.12345679');
    expect(format(d('7'), 0)).toBe('7');
    expect(format(d('-0.001'), 2)).toBe('0.00');
  });
});

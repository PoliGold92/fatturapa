import { describe, expect, it } from 'vitest';
import { toLexical } from './lexical.js';

describe('toLexical with numbers written in exponent form', () => {
  it('writes small amounts as plain decimals without trailing zeros', () => {
    expect(toLexical('xs:decimal', 1e-7)).toBe('0.0000001');
    expect(toLexical('xs:decimal', 1.5e-9)).toBe('0.0000000015');
    expect(toLexical('xs:decimal', -2.5e-8)).toBe('-0.000000025');
  });

  it('drops the decimal point when the amount rounds to zero', () => {
    expect(toLexical('xs:decimal', 1e-13)).toBe('0');
    expect(toLexical('xs:decimal', -1e-13)).toBe('-0');
  });

  it('leaves numbers too large for plain notation untouched', () => {
    expect(toLexical('xs:decimal', 1e100)).toBe('1e+100');
  });

  it('still pads plain numbers to the decimals the schema requires', () => {
    expect(toLexical('Amount2DecimalType', 10)).toBe('10.00');
    expect(toLexical('Amount2DecimalType', 1.5)).toBe('1.50');
  });
});

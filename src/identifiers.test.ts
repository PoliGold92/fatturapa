import { describe, expect, it } from 'vitest';
import {
  isValidCodiceFiscale,
  isValidItalianVat,
  isValidPersonalCodiceFiscale,
} from './identifiers.js';

describe('Italian identifiers', () => {
  it('checks the control character of a personal codice fiscale', () => {
    expect(isValidPersonalCodiceFiscale('RSSMRA85T10A562S')).toBe(true);
    expect(isValidPersonalCodiceFiscale('MRTMTT91D08F205J')).toBe(true);
    expect(isValidPersonalCodiceFiscale('RSSMRA85T10A562X')).toBe(false);
    expect(isValidPersonalCodiceFiscale('RSSMRA85T10A562')).toBe(false);
    expect(isValidPersonalCodiceFiscale('rssmra85t10a562s')).toBe(false);
  });

  it('accepts a Partita IVA as codice fiscale of a company', () => {
    expect(isValidCodiceFiscale('12345670017')).toBe(true);
    expect(isValidCodiceFiscale('12345670010')).toBe(false);
    expect(isValidCodiceFiscale('RSSMRA85T10A562S')).toBe(true);
  });

  it('checks the Partita IVA', () => {
    expect(isValidItalianVat('12345670017')).toBe(true);
    expect(isValidItalianVat('12345670010')).toBe(false);
    expect(isValidItalianVat('1234567001')).toBe(false);
  });
});

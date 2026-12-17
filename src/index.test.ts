import { describe, expect, it } from 'vitest';
import { completeInvoice, fileName, generateXml, validateInvoice } from './index.js';
import { sampleDraft } from './test-data.js';

describe('validateInvoice', () => {
  it('accepts a complete invoice', () => {
    expect(validateInvoice(completeInvoice(sampleDraft()))).toEqual({ valid: true, errors: [] });
  });

  it('reports schema problems first and does not run the business rules', () => {
    const invoice = completeInvoice(sampleDraft());
    invoice.FatturaElettronicaHeader.CedentePrestatore.Sede.CAP = '1';
    invoice.FatturaElettronicaBody[0]!.DatiBeniServizi.DatiRiepilogo[0]!.Imposta = '1.00';
    const result = validateInvoice(invoice);
    expect(result.valid).toBe(false);
    expect(result.errors.map((error) => error.code)).toEqual(['00200']);
    expect(result.errors[0]?.path).toBe('FatturaElettronicaHeader.CedentePrestatore.Sede.CAP');
  });

  it('runs the business rules when the schema passes', () => {
    const invoice = completeInvoice(sampleDraft());
    invoice.FatturaElettronicaBody[0]!.DatiBeniServizi.DatiRiepilogo[0]!.Imposta = '1.00';
    expect(validateInvoice(invoice).errors.map((error) => error.code)).toEqual(['00421']);
  });

  it('knows that RF21 exists only from schema 1.2.4', () => {
    const invoice = completeInvoice(sampleDraft());
    invoice.FatturaElettronicaHeader.CedentePrestatore.DatiAnagrafici.RegimeFiscale = 'RF21';
    expect(validateInvoice(invoice).valid).toBe(false);
    expect(validateInvoice(invoice, { schemaVersion: '1.2.4' }).valid).toBe(true);
  });
});

describe('generateXml', () => {
  it('returns the XML of a valid invoice', () => {
    const result = generateXml(completeInvoice(sampleDraft()));
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(
        result.xml.startsWith(
          '<?xml version="1.0" encoding="UTF-8"?>\n<p:FatturaElettronica versione="FPR12"',
        ),
      ).toBe(true);
      expect(result.xml).toContain('<Descrizione>Consulenza</Descrizione>');
      expect(result.xml).toContain('<ImponibileImporto>200.00</ImponibileImporto>');
      expect(result.xml).toContain('<Imposta>44.00</Imposta>');
    }
  });

  it('returns no XML for an invalid invoice', () => {
    const result = generateXml({});
    expect(result.valid).toBe(false);
    expect('xml' in result).toBe(false);
  });

  it('honours the indentation option', () => {
    const result = generateXml(completeInvoice(sampleDraft()), { indent: 0, declaration: false });
    expect(result.valid && result.xml.includes('\n')).toBe(false);
  });
});

describe('fileName', () => {
  it('builds the name the SdI expects', () => {
    expect(fileName('IT', '12345670017', '00001')).toBe('IT12345670017_00001.xml');
  });

  it('rejects a progressive that is too long or has symbols', () => {
    expect(() => fileName('IT', '12345670017', '123456')).toThrow(RangeError);
    expect(() => fileName('IT', '12345670017', 'a-1')).toThrow(RangeError);
  });
});

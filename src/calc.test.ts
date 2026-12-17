import { describe, expect, it } from 'vitest';
import { format } from './decimal.js';
import {
  amount,
  completeInvoice,
  lineTotal,
  summarize,
  summaryTotal,
  unitPriceAfterAdjustments,
  vatAmount,
} from './calc.js';
import { sampleDraft } from './test-data.js';

describe('unit price and line total', () => {
  it('cascades percentage discounts (example of the SdI controls list)', () => {
    const price = unitPriceAfterAdjustments('1000', [
      { Tipo: 'SC', Percentuale: '10.00' },
      { Tipo: 'SC', Percentuale: '5.00' },
    ]);
    expect(format(price, 2, 8)).toBe('855.00');
    expect(
      lineTotal({
        PrezzoUnitario: '1000',
        Quantita: '50',
        ScontoMaggiorazione: [
          { Tipo: 'SC', Percentuale: '10.00' },
          { Tipo: 'SC', Percentuale: '5.00' },
        ],
      }),
    ).toBe('42750.00');
  });

  it('lets an amount win over a percentage and handles surcharges', () => {
    expect(
      format(
        unitPriceAfterAdjustments('100', [{ Tipo: 'SC', Percentuale: '50', Importo: '5' }]),
        2,
      ),
    ).toBe('95.00');
    expect(format(unitPriceAfterAdjustments('100', [{ Tipo: 'MG', Percentuale: '10' }]), 2)).toBe(
      '110.00',
    );
    expect(format(unitPriceAfterAdjustments('100'), 2)).toBe('100.00');
  });

  it('treats a missing quantity as one and keeps up to 8 decimals', () => {
    expect(lineTotal({ PrezzoUnitario: '12.5' })).toBe('12.50');
    expect(lineTotal({ PrezzoUnitario: '0.123456789', Quantita: 1 })).toBe('0.12345679');
  });

  it('reads missing or malformed amounts as zero', () => {
    expect(amount(undefined)).toBe(0n);
    expect(amount('x')).toBe(0n);
  });
});

describe('VAT', () => {
  it('rounds the VAT to the cent, half away from zero', () => {
    expect(vatAmount('1500.2448', '10')).toBe('150.02');
    expect(vatAmount('1500.2458', '10')).toBe('150.02');
    expect(vatAmount('100.05', '10')).toBe('10.01');
    expect(vatAmount('200', '22')).toBe('44.00');
  });

  it('groups by rate and nature and includes pension fund contributions', () => {
    const summary = summarize(
      [
        { AliquotaIVA: '22', PrezzoTotale: '100.00' },
        { AliquotaIVA: '22.00', PrezzoTotale: '50.005' },
        { AliquotaIVA: '0', Natura: 'N4', PrezzoTotale: '30.00' },
        { AliquotaIVA: '0', Natura: 'N2.2', PrezzoTotale: '10.00' },
      ],
      [
        {
          TipoCassa: 'TC22',
          AlCassa: '4.00',
          ImportoContributoCassa: '6.00',
          AliquotaIVA: '22.00',
        },
      ],
    );
    expect(summary).toEqual([
      { AliquotaIVA: '22.00', ImponibileImporto: '156.01', Imposta: '34.32' },
      { AliquotaIVA: '0.00', Natura: 'N4', ImponibileImporto: '30.00', Imposta: '0.00' },
      { AliquotaIVA: '0.00', Natura: 'N2.2', ImponibileImporto: '10.00', Imposta: '0.00' },
    ]);
    expect(summaryTotal(summary)).toBe('230.33');
  });
});

describe('completeInvoice', () => {
  it('fills numbers, totals, summary, document total and version attribute', () => {
    const invoice = completeInvoice(sampleDraft());
    const body = invoice.FatturaElettronicaBody[0]!;
    expect(invoice.versione).toBe('FPR12');
    expect(body.DatiBeniServizi.DettaglioLinee[0]).toMatchObject({
      NumeroLinea: 1,
      PrezzoTotale: '200.00',
    });
    expect(body.DatiBeniServizi.DatiRiepilogo).toEqual([
      { AliquotaIVA: '22.00', ImponibileImporto: '200.00', Imposta: '44.00' },
    ]);
    expect(body.DatiGenerali.DatiGeneraliDocumento.ImportoTotaleDocumento).toBe('244.00');
  });

  it('leaves what the caller set and does not change the input', () => {
    const draft = sampleDraft();
    const body = draft.FatturaElettronicaBody[0]!;
    body.DatiBeniServizi.DettaglioLinee[0]!.NumeroLinea = 7;
    body.DatiBeniServizi.DettaglioLinee[0]!.PrezzoTotale = '199.99';
    body.DatiGenerali.DatiGeneraliDocumento.ImportoTotaleDocumento = '1.00';
    const before = JSON.stringify(draft);
    const invoice = completeInvoice(draft);
    expect(JSON.stringify(draft)).toBe(before);
    const line = invoice.FatturaElettronicaBody[0]!.DatiBeniServizi.DettaglioLinee[0]!;
    expect(line.NumeroLinea).toBe(7);
    expect(line.PrezzoTotale).toBe('199.99');
    expect(
      invoice.FatturaElettronicaBody[0]!.DatiGenerali.DatiGeneraliDocumento.ImportoTotaleDocumento,
    ).toBe('1.00');
  });
});

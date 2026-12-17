import { describe, expect, it } from 'vitest';
import { completeInvoice } from './calc.js';
import type { FatturaElettronica } from './generated/types.js';
import { checkSdiRules } from './sdi-controls.js';
import { sampleDraft } from './test-data.js';

type Mutate = (invoice: FatturaElettronica) => void;

function codes(mutate: Mutate, today?: string): string[] {
  const invoice = structuredClone(completeInvoice(sampleDraft()));
  mutate(invoice);
  return checkSdiRules(invoice, today === undefined ? {} : { today }).map((issue) => issue.code);
}

const body = (invoice: FatturaElettronica) => invoice.FatturaElettronicaBody[0]!;
const doc = (invoice: FatturaElettronica) => body(invoice).DatiGenerali.DatiGeneraliDocumento;
const line = (invoice: FatturaElettronica) => body(invoice).DatiBeniServizi.DettaglioLinee[0]!;
const summary = (invoice: FatturaElettronica) => body(invoice).DatiBeniServizi.DatiRiepilogo[0]!;
const header = (invoice: FatturaElettronica) => invoice.FatturaElettronicaHeader;
const seller = (invoice: FatturaElettronica) => header(invoice).CedentePrestatore.DatiAnagrafici;
const buyer = (invoice: FatturaElettronica) =>
  header(invoice).CessionarioCommittente.DatiAnagrafici;

/** Makes a line and its summary agree on a zero rate with a nature. */
const exempt =
  (nature: string): Mutate =>
  (invoice) => {
    Object.assign(line(invoice), { AliquotaIVA: '0.00', Natura: nature });
    Object.assign(summary(invoice), { AliquotaIVA: '0.00', Natura: nature, Imposta: '0.00' });
  };

describe('checkSdiRules', () => {
  it('passes a correct invoice', () => {
    expect(codes(() => undefined)).toEqual([]);
  });

  describe('transmission', () => {
    it('00427: the recipient code length depends on the format', () => {
      expect(codes((i) => (header(i).DatiTrasmissione.CodiceDestinatario = 'ABCDEF'))).toContain(
        '00427',
      );
      expect(
        codes((i) => {
          i.versione = 'FPA12';
          header(i).DatiTrasmissione.FormatoTrasmissione = 'FPA12';
        }),
      ).toContain('00427');
      expect(
        codes((i) => {
          i.versione = 'FPA12';
          const transmission = header(i).DatiTrasmissione;
          transmission.FormatoTrasmissione = 'FPA12';
          transmission.CodiceDestinatario = 'UFABCD';
        }),
      ).toEqual([]);
    });

    it('00428: the format must match the versione attribute', () => {
      expect(codes((i) => (i.versione = 'FPA12'))).toContain('00428');
    });
  });

  describe('tax identifiers', () => {
    it('00301/00305: Italian VAT numbers need a valid check digit', () => {
      expect(codes((i) => (seller(i).IdFiscaleIVA.IdCodice = '12345670010'))).toContain('00301');
      expect(codes((i) => (buyer(i).IdFiscaleIVA!.IdCodice = '00743110150'))).toContain('00305');
    });

    it('00300: the sender id is checked too', () => {
      expect(
        codes((i) => (header(i).DatiTrasmissione.IdTrasmittente.IdCodice = '12345670010')),
      ).toContain('00300');
    });

    it('00302/00306: codice fiscale must have a valid format', () => {
      expect(codes((i) => (seller(i).CodiceFiscale = 'ABC'))).toContain('00302');
      expect(codes((i) => (buyer(i).CodiceFiscale = 'ABC'))).toContain('00306');
      expect(codes((i) => (buyer(i).CodiceFiscale = 'RSSMRA85T10A562S'))).toEqual([]);
      expect(codes((i) => (buyer(i).CodiceFiscale = 'RSSMRA85T10A562X'))).toContain('00306');
    });

    it('ignores foreign identifiers', () => {
      expect(
        codes((i) => Object.assign(buyer(i).IdFiscaleIVA!, { IdPaese: 'DE', IdCodice: '123' })),
      ).toEqual([]);
    });
  });

  describe('document type', () => {
    it('00471/00472: seller and buyer must differ, except for TD21', () => {
      const same: Mutate = (i) => {
        header(i).CessionarioCommittente.DatiAnagrafici.IdFiscaleIVA = {
          ...seller(i).IdFiscaleIVA,
        };
      };
      expect(
        codes((i) => {
          same(i);
          doc(i).TipoDocumento = 'TD16';
        }),
      ).toContain('00471');
      expect(codes((i) => (doc(i).TipoDocumento = 'TD21'))).toContain('00472');
    });

    it('00473: TD17/18/19/28 need a foreign seller, TD29 an Italian one', () => {
      expect(codes((i) => (doc(i).TipoDocumento = 'TD17'))).toContain('00473');
      expect(codes((i) => (doc(i).TipoDocumento = 'TD29'))).not.toContain('00473');
      expect(
        codes((i) => {
          doc(i).TipoDocumento = 'TD29';
          seller(i).IdFiscaleIVA.IdPaese = 'DE';
        }),
      ).toContain('00473');
    });

    it('00475: some documents need the buyer VAT number', () => {
      expect(
        codes((i) => {
          doc(i).TipoDocumento = 'TD28';
          delete buyer(i).IdFiscaleIVA;
        }),
      ).toContain('00475');
    });

    it('00474: TD21 does not allow lines with zero VAT', () => {
      expect(
        codes((i) => {
          doc(i).TipoDocumento = 'TD21';
          exempt('N4')(i);
        }),
      ).toContain('00474');
    });
  });

  describe('document data', () => {
    it('00403: the date cannot be after today (only when today is given)', () => {
      expect(codes(() => undefined, '2026-11-30')).toContain('00403');
      expect(codes(() => undefined, '2026-12-01')).toEqual([]);
      expect(codes(() => undefined)).toEqual([]);
    });

    it('00425: the number needs a digit', () => {
      expect(codes((i) => (doc(i).Numero = 'ABC'))).toContain('00425');
    });

    it('00418: a credit note cannot be older than the invoice it corrects', () => {
      expect(
        codes((i) => {
          doc(i).TipoDocumento = 'TD04';
          body(i).DatiGenerali.DatiFattureCollegate = [{ IdDocumento: '9', Data: '2026-12-02' }];
        }),
      ).toContain('00418');
      expect(
        codes((i) => {
          doc(i).TipoDocumento = 'TD04';
          body(i).DatiGenerali.DatiFattureCollegate = [{ IdDocumento: '9', Data: '2026-11-02' }];
        }),
      ).not.toContain('00418');
    });

    it('00437: a document discount needs an amount or a percentage consistent with its type', () => {
      expect(codes((i) => (doc(i).ScontoMaggiorazione = [{ Tipo: 'SC' }]))).toContain('00437');
    });
  });

  describe('withholding', () => {
    it('00411: a line with Ritenuta needs DatiRitenuta', () => {
      expect(codes((i) => (line(i).Ritenuta = 'SI'))).toContain('00411');
      expect(
        codes((i) => {
          line(i).Ritenuta = 'SI';
          doc(i).DatiRitenuta = [
            {
              TipoRitenuta: 'RT01',
              ImportoRitenuta: '40.00',
              AliquotaRitenuta: '20.00',
              CausalePagamento: 'A',
            },
          ];
        }),
      ).not.toContain('00411');
    });

    it('00415: a pension fund with Ritenuta needs DatiRitenuta', () => {
      expect(
        codes((i) => {
          doc(i).DatiCassaPrevidenziale = [
            {
              TipoCassa: 'TC22',
              AlCassa: '4.00',
              ImportoContributoCassa: '8.00',
              AliquotaIVA: '22.00',
              Ritenuta: 'SI',
            },
          ];
        }),
      ).toContain('00415');
    });
  });

  describe('lines', () => {
    it('00400/00401: Natura goes with a zero rate and only with it', () => {
      expect(codes((i) => Object.assign(line(i), { AliquotaIVA: '0.00' }))).toContain('00400');
      expect(codes((i) => Object.assign(line(i), { Natura: 'N4' }))).toContain('00401');
    });

    it('00424: a rate under 1 is probably a fraction', () => {
      expect(codes((i) => (line(i).AliquotaIVA = '0.22'))).toContain('00424');
    });

    it('00445: generic natures are no longer accepted', () => {
      for (const nature of ['N2', 'N3', 'N6']) expect(codes(exempt(nature))).toContain('00445');
      expect(codes(exempt('N2.1'))).toEqual([]);
    });

    it('00423: PrezzoTotale must match price, discounts and quantity', () => {
      expect(codes((i) => (line(i).PrezzoTotale = '199.00'))).toContain('00423');
      expect(codes((i) => (line(i).PrezzoTotale = '200.01'))).not.toContain('00423');
      expect(
        codes((i) => {
          line(i).ScontoMaggiorazione = [{ Tipo: 'SC', Percentuale: '10.00' }];
        }),
      ).toContain('00423');
    });

    it('00438: line discounts need an amount or a percentage', () => {
      expect(codes((i) => (line(i).ScontoMaggiorazione = [{ Tipo: 'SC' }]))).toContain('00438');
    });

    it('00413/00414: pension fund Natura follows its rate', () => {
      const fund =
        (extra: Record<string, string>): Mutate =>
        (i) => {
          doc(i).DatiCassaPrevidenziale = [
            {
              TipoCassa: 'TC22',
              AlCassa: '4.00',
              ImportoContributoCassa: '8.00',
              AliquotaIVA: '22.00',
              ...extra,
            },
          ];
          summary(i).ImponibileImporto = '208.00';
          summary(i).Imposta = '45.76';
        };
      expect(
        codes((i) => {
          fund({ AliquotaIVA: '0.00' })(i);
        }),
      ).toContain('00413');
      expect(codes(fund({ Natura: 'N4' }))).toContain('00414');
    });
  });

  describe('summary', () => {
    it('00419/00443/00444: lines and summary must agree', () => {
      expect(codes((i) => (summary(i).AliquotaIVA = '10.00'))).toContain('00443');
      expect(
        codes((i) => {
          body(i).DatiBeniServizi.DettaglioLinee.push({
            ...line(i),
            NumeroLinea: 2,
            AliquotaIVA: '10.00',
          });
        }),
      ).toContain('00419');
      expect(
        codes((i) => {
          exempt('N4')(i);
          summary(i).Natura = 'N2.1';
        }),
      ).toEqual(expect.arrayContaining(['00444']));
    });

    it('00429/00430: Natura only for a zero rate', () => {
      expect(
        codes((i) => Object.assign(summary(i), { AliquotaIVA: '0.00', Imposta: '0.00' })),
      ).toContain('00429');
      expect(codes((i) => Object.assign(summary(i), { Natura: 'N4' }))).toContain('00430');
    });

    it('00420: reverse charge cannot be split payment', () => {
      expect(
        codes((i) => {
          exempt('N6.3')(i);
          summary(i).EsigibilitaIVA = 'S';
        }),
      ).toContain('00420');
    });

    it('00421: the VAT must be rate x taxable amount, to the cent', () => {
      expect(codes((i) => (summary(i).Imposta = '44.02'))).toContain('00421');
      expect(codes((i) => (summary(i).Imposta = '44.01'))).not.toContain('00421');
    });

    it('00422: the taxable amount must match the lines within one euro', () => {
      expect(
        codes((i) => Object.assign(summary(i), { ImponibileImporto: '201.50', Imposta: '44.33' })),
      ).toContain('00422');
      expect(
        codes((i) => Object.assign(summary(i), { ImponibileImporto: '200.50', Imposta: '44.11' })),
      ).not.toContain('00422');
    });

    it('00424: a summary rate under 1 is reported as well', () => {
      expect(codes((i) => Object.assign(summary(i), { AliquotaIVA: '0.50' }))).toContain('00424');
    });
  });

  it('reports issues of every body with its path', () => {
    const invoice = structuredClone(completeInvoice(sampleDraft()));
    invoice.FatturaElettronicaBody.push(structuredClone(invoice.FatturaElettronicaBody[0]!));
    invoice.FatturaElettronicaBody[1]!.DatiGenerali.DatiGeneraliDocumento.Numero = 'X';
    const issues = checkSdiRules(invoice);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: '00425' });
    expect(issues[0]?.path).toContain('FatturaElettronicaBody[1]');
  });
});

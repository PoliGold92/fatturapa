import type { DraftInvoice } from './calc.js';

/** A small, valid invoice used by the tests: one line at 22% VAT. */
export function sampleDraft(): DraftInvoice {
  return {
    FatturaElettronicaHeader: {
      DatiTrasmissione: {
        IdTrasmittente: { IdPaese: 'IT', IdCodice: '12345670017' },
        ProgressivoInvio: '00001',
        FormatoTrasmissione: 'FPR12',
        CodiceDestinatario: 'ABCDEFG',
      },
      CedentePrestatore: {
        DatiAnagrafici: {
          IdFiscaleIVA: { IdPaese: 'IT', IdCodice: '12345670017' },
          Anagrafica: { Denominazione: 'Rossi Servizi SRL' },
          RegimeFiscale: 'RF01',
        },
        Sede: {
          Indirizzo: 'Via Roma 1',
          CAP: '00100',
          Comune: 'Roma',
          Provincia: 'RM',
          Nazione: 'IT',
        },
      },
      CessionarioCommittente: {
        DatiAnagrafici: {
          IdFiscaleIVA: { IdPaese: 'IT', IdCodice: '00743110157' },
          Anagrafica: { Denominazione: 'Bianchi SPA' },
        },
        Sede: {
          Indirizzo: 'Via Milano 2',
          CAP: '20100',
          Comune: 'Milano',
          Provincia: 'MI',
          Nazione: 'IT',
        },
      },
    },
    FatturaElettronicaBody: [
      {
        DatiGenerali: {
          DatiGeneraliDocumento: {
            TipoDocumento: 'TD01',
            Divisa: 'EUR',
            Data: '2026-12-01',
            Numero: '1',
          },
        },
        DatiBeniServizi: {
          DettaglioLinee: [
            {
              Descrizione: 'Consulenza',
              Quantita: '2.00',
              PrezzoUnitario: '100.00',
              AliquotaIVA: '22.00',
            },
          ],
        },
      },
    ],
  };
}

import { abs, format, HUNDRED, mul, div, ZERO } from './decimal.js';
import type { Dec } from './decimal.js';
import { amount, vatAmount, unitPriceAfterAdjustments } from './calc.js';
import type {
  DatiCassaPrevidenziale,
  DatiRiepilogo,
  DettaglioLinee,
  FatturaElettronica,
  FatturaElettronicaBody,
  IdFiscale,
} from './generated/types.js';
import { isValidCodiceFiscale, isValidItalianVat } from './identifiers.js';
import type { InvoiceIssue } from './validate-schema.js';

/** Options for the business checks. */
export interface ControlOptions {
  /**
   * Today's date as `YYYY-MM-DD`. When given, an invoice dated after it is reported
   * (code 00403, which the SdI applies against the date it receives the file).
   */
  readonly today?: string;
}

const CENT: Dec = 10n ** 10n;
const EURO: Dec = 10n ** 12n;

const TD_NOT_SAME_PARTY = new Set(['TD16', 'TD17', 'TD18', 'TD19', 'TD20', 'TD29']);
const TD_NEEDS_BUYER_VAT = new Set([
  'TD16',
  'TD17',
  'TD18',
  'TD19',
  'TD20',
  'TD22',
  'TD23',
  'TD28',
  'TD29',
]);
const TD_FOREIGN_SELLER = new Set(['TD17', 'TD18', 'TD19', 'TD28']);

/**
 * The business rules of the SdI's "Elenco controlli" (version 2.1) that can be checked
 * without a network: the ones on the content (004xx) and the format of tax identifiers
 * (003xx). Run it on an invoice that already passed the schema check.
 *
 * Not covered, because they need the Agenzia delle Entrate databases: whether a tax code
 * exists, the IPA registry, duplicates and the letter-of-intent list (00477).
 */
export function checkSdiRules(
  invoice: FatturaElettronica,
  options: ControlOptions = {},
): InvoiceIssue[] {
  const issues: InvoiceIssue[] = [];
  const add = (code: string, path: string, message: string): void => {
    issues.push({ code, path, message });
  };
  const header = invoice.FatturaElettronicaHeader;

  checkTransmission(invoice, add);
  checkIdentifiers(invoice, add);

  const seller = header.CedentePrestatore.DatiAnagrafici.IdFiscaleIVA;
  const buyerData = header.CessionarioCommittente.DatiAnagrafici;
  const buyer = buyerData.IdFiscaleIVA;
  if (buyer === undefined && buyerData.CodiceFiscale === undefined) {
    add(
      '00417',
      'FatturaElettronicaHeader.CessionarioCommittente.DatiAnagrafici',
      'IdFiscaleIVA and CodiceFiscale are both missing: at least one is required',
    );
  }
  if (seller.IdPaese !== 'IT' && buyer !== undefined && buyer.IdPaese !== 'IT') {
    add(
      '00476',
      'FatturaElettronicaHeader.CessionarioCommittente.DatiAnagrafici.IdFiscaleIVA.IdPaese',
      'seller and buyer cannot both have a country other than IT',
    );
  }

  invoice.FatturaElettronicaBody.forEach((body, index) => {
    const path = `FatturaElettronicaBody[${String(index)}]`;
    checkDocumentType(body, seller, buyer, buyerData.CodiceFiscale, path, add);
    checkBody(body, path, options, add);
  });
  return issues;
}

type Add = (code: string, path: string, message: string) => void;

function checkTransmission(invoice: FatturaElettronica, add: Add): void {
  const transmission = invoice.FatturaElettronicaHeader.DatiTrasmissione;
  const path = 'FatturaElettronicaHeader.DatiTrasmissione';
  const length = transmission.CodiceDestinatario.length;
  if (transmission.FormatoTrasmissione === 'FPA12' ? length === 7 : length === 6) {
    add(
      '00427',
      `${path}.CodiceDestinatario`,
      transmission.FormatoTrasmissione === 'FPA12'
        ? 'a public-administration invoice (FPA12) needs a 6-character code'
        : 'an invoice to a private party (FPR12) needs a 7-character code',
    );
  }
  if (invoice.versione !== transmission.FormatoTrasmissione) {
    add('00428', `${path}.FormatoTrasmissione`, 'does not match the versione attribute');
  }
}

function checkId(
  id: IdFiscale | undefined,
  codeVat: string,
  path: string,
  add: Add,
  allowPersonal = false,
): void {
  if (id?.IdPaese !== 'IT') return;
  const value = id.IdCodice;
  const valid = isValidItalianVat(value) || (allowPersonal && isValidCodiceFiscale(value));
  if (!valid) add(codeVat, `${path}.IdCodice`, 'not a valid Italian Partita IVA (check digit)');
}

function checkFiscalCode(value: string | undefined, code: string, path: string, add: Add): void {
  if (value !== undefined && !isValidCodiceFiscale(value)) {
    add(code, path, 'not a valid codice fiscale (check character)');
  }
}

function checkIdentifiers(invoice: FatturaElettronica, add: Add): void {
  const header = invoice.FatturaElettronicaHeader;
  const base = 'FatturaElettronicaHeader';
  checkId(
    header.DatiTrasmissione.IdTrasmittente,
    '00300',
    `${base}.DatiTrasmissione.IdTrasmittente`,
    add,
    true,
  );
  const seller = header.CedentePrestatore.DatiAnagrafici;
  checkId(
    seller.IdFiscaleIVA,
    '00301',
    `${base}.CedentePrestatore.DatiAnagrafici.IdFiscaleIVA`,
    add,
  );
  checkFiscalCode(
    seller.CodiceFiscale,
    '00302',
    `${base}.CedentePrestatore.DatiAnagrafici.CodiceFiscale`,
    add,
  );
  const representative = header.RappresentanteFiscale?.DatiAnagrafici;
  if (representative) {
    checkId(
      representative.IdFiscaleIVA,
      '00303',
      `${base}.RappresentanteFiscale.DatiAnagrafici.IdFiscaleIVA`,
      add,
    );
    checkFiscalCode(
      representative.CodiceFiscale,
      '00304',
      `${base}.RappresentanteFiscale.DatiAnagrafici.CodiceFiscale`,
      add,
    );
  }
  const buyer = header.CessionarioCommittente.DatiAnagrafici;
  checkId(
    buyer.IdFiscaleIVA,
    '00305',
    `${base}.CessionarioCommittente.DatiAnagrafici.IdFiscaleIVA`,
    add,
  );
  checkFiscalCode(
    buyer.CodiceFiscale,
    '00306',
    `${base}.CessionarioCommittente.DatiAnagrafici.CodiceFiscale`,
    add,
  );
  const buyerRepresentative = header.CessionarioCommittente.RappresentanteFiscale;
  if (buyerRepresentative) {
    checkId(
      buyerRepresentative.IdFiscaleIVA,
      '00303',
      `${base}.CessionarioCommittente.RappresentanteFiscale.IdFiscaleIVA`,
      add,
    );
  }
}

function sameId(a: IdFiscale, b: IdFiscale | undefined): boolean {
  return a.IdPaese === b?.IdPaese && a.IdCodice === b.IdCodice;
}

function checkDocumentType(
  body: FatturaElettronicaBody,
  seller: IdFiscale,
  buyer: IdFiscale | undefined,
  buyerFiscalCode: string | undefined,
  path: string,
  add: Add,
): void {
  const document = body.DatiGenerali.DatiGeneraliDocumento;
  const type = document.TipoDocumento;
  const where = `${path}.DatiGenerali.DatiGeneraliDocumento.TipoDocumento`;
  const sameParty =
    sameId(seller, buyer) || (buyer === undefined && buyerFiscalCode === seller.IdCodice);
  if (TD_NOT_SAME_PARTY.has(type) && sameParty) {
    add('00471', where, `for ${type} the seller cannot be the same as the buyer`);
  }
  if (type === 'TD21' && !sameParty) {
    add('00472', where, 'for TD21 the seller must be the same as the buyer');
  }
  if (TD_FOREIGN_SELLER.has(type) && seller.IdPaese === 'IT') {
    add('00473', where, `for ${type} the seller's IdPaese cannot be IT`);
  }
  if (type === 'TD29' && seller.IdPaese !== 'IT') {
    add('00473', where, "for TD29 the seller's IdPaese must be IT");
  }
  if (TD_NEEDS_BUYER_VAT.has(type) && buyer === undefined) {
    add('00475', where, `for ${type} the buyer's IdFiscaleIVA is required`);
  }
  if (type === 'TD21') {
    body.DatiBeniServizi.DettaglioLinee.forEach((line, index) => {
      if (amount(line.AliquotaIVA) === ZERO) {
        add(
          '00474',
          `${path}.DatiBeniServizi.DettaglioLinee[${String(index)}].AliquotaIVA`,
          'TD21 does not allow lines with a zero VAT rate',
        );
      }
    });
  }
}

const NATURE_N6 = /^N6(\.\d)?$/;
const NATURE_GENERIC = new Set(['N2', 'N3', 'N6']);

function checkBody(
  body: FatturaElettronicaBody,
  path: string,
  options: ControlOptions,
  add: Add,
): void {
  const document = body.DatiGenerali.DatiGeneraliDocumento;
  const docPath = `${path}.DatiGenerali.DatiGeneraliDocumento`;
  const lines = body.DatiBeniServizi.DettaglioLinee;
  const summary = body.DatiBeniServizi.DatiRiepilogo;
  const funds = document.DatiCassaPrevidenziale ?? [];

  if (options.today !== undefined && document.Data > options.today) {
    add('00403', `${docPath}.Data`, 'the invoice date is after today');
  }
  if (!/\d/.test(document.Numero)) {
    add('00425', `${docPath}.Numero`, 'the number must contain at least one digit');
  }
  if (document.TipoDocumento === 'TD04') {
    const linked = body.DatiGenerali.DatiFattureCollegate ?? [];
    linked.forEach((related, index) => {
      if (related.Data !== undefined && document.Data < related.Data) {
        add(
          '00418',
          `${docPath}.Data`,
          `credit note dated before the linked invoice ${String(index + 1)}`,
        );
      }
    });
  }
  checkAdjustments(document.ScontoMaggiorazione, `${docPath}.ScontoMaggiorazione`, '00437', add);

  lines.forEach((line, index) => {
    checkLine(line, `${path}.DatiBeniServizi.DettaglioLinee[${String(index)}]`, add);
  });
  if (lines.some((line) => line.Ritenuta === 'SI') && !document.DatiRitenuta?.length) {
    add(
      '00411',
      `${docPath}.DatiRitenuta`,
      'DatiRitenuta is required when a line has Ritenuta = SI',
    );
  }
  funds.forEach((fund, index) => {
    checkFund(fund, `${docPath}.DatiCassaPrevidenziale[${String(index)}]`, add);
  });
  if (funds.some((fund) => fund.Ritenuta === 'SI') && !document.DatiRitenuta?.length) {
    add(
      '00415',
      `${docPath}.DatiRitenuta`,
      'DatiRitenuta is required when a pension fund has Ritenuta = SI',
    );
  }

  checkSummary(summary, lines, funds, path, add);
}

function checkAdjustments(
  items: readonly { Percentuale?: unknown; Importo?: unknown }[] | undefined,
  path: string,
  code: string,
  add: Add,
): void {
  items?.forEach((item, index) => {
    if (item.Percentuale === undefined && item.Importo === undefined) {
      add(code, `${path}[${String(index)}]`, 'Percentuale or Importo is required with Tipo');
    }
  });
}

function checkRateAndNature(
  rate: Dec,
  nature: string | undefined,
  path: string,
  add: Add,
  codes: { missing: string; present: string },
): void {
  if (rate === ZERO && nature === undefined) {
    add(codes.missing, `${path}.Natura`, 'Natura is required when the VAT rate is zero');
  }
  if (rate !== ZERO && nature !== undefined) {
    add(codes.present, `${path}.Natura`, 'Natura must be left out when the VAT rate is not zero');
  }
  if (rate !== ZERO && rate < EURO) {
    add(
      '00424',
      `${path}.AliquotaIVA`,
      'the rate must be a percentage, for example 22.00 and not 0.22',
    );
  }
  if (nature !== undefined && NATURE_GENERIC.has(nature)) {
    add(
      '00445',
      `${path}.Natura`,
      `the generic nature ${nature} is no longer allowed: use a sub-code such as ${nature}.1`,
    );
  }
}

function checkLine(line: DettaglioLinee, path: string, add: Add): void {
  checkRateAndNature(amount(line.AliquotaIVA), line.Natura, path, add, {
    missing: '00400',
    present: '00401',
  });
  checkAdjustments(line.ScontoMaggiorazione, `${path}.ScontoMaggiorazione`, '00438', add);
  const quantity = line.Quantita === undefined ? EURO : amount(line.Quantita);
  const expected = mul(
    unitPriceAfterAdjustments(line.PrezzoUnitario, line.ScontoMaggiorazione),
    quantity,
  );
  if (abs(amount(line.PrezzoTotale) - expected) > CENT) {
    add(
      '00423',
      `${path}.PrezzoTotale`,
      `PrezzoTotale is ${String(line.PrezzoTotale)}, but unit price, discounts and quantity give ${format(expected, 2, 8)}`,
    );
  }
}

function checkFund(fund: DatiCassaPrevidenziale, path: string, add: Add): void {
  checkRateAndNature(amount(fund.AliquotaIVA), fund.Natura, path, add, {
    missing: '00413',
    present: '00414',
  });
}

function sum(values: readonly Dec[]): Dec {
  return values.reduce((total, value) => total + value, ZERO);
}

function checkSummary(
  summary: readonly DatiRiepilogo[],
  lines: readonly DettaglioLinee[],
  funds: readonly DatiCassaPrevidenziale[],
  path: string,
  add: Add,
): void {
  const base = `${path}.DatiBeniServizi.DatiRiepilogo`;
  const rates = new Set<Dec>();
  for (const line of lines) rates.add(amount(line.AliquotaIVA));
  for (const fund of funds) rates.add(amount(fund.AliquotaIVA));
  if (summary.length < rates.size) {
    add('00419', base, 'there must be a DatiRiepilogo for every VAT rate used in the lines');
  }
  const summaryRates = new Set(summary.map((block) => amount(block.AliquotaIVA)));
  const summaryNatures = new Set(summary.map((block) => block.Natura));
  lines.forEach((line, index) => {
    const where = `${path}.DatiBeniServizi.DettaglioLinee[${String(index)}]`;
    if (!summaryRates.has(amount(line.AliquotaIVA))) {
      add('00443', `${where}.AliquotaIVA`, 'no DatiRiepilogo has this VAT rate');
    }
    if (line.Natura !== undefined && !summaryNatures.has(line.Natura)) {
      add('00444', `${where}.Natura`, 'no DatiRiepilogo has this Natura');
    }
  });
  funds.forEach((fund, index) => {
    const where = `${path}.DatiGenerali.DatiGeneraliDocumento.DatiCassaPrevidenziale[${String(index)}]`;
    if (!summaryRates.has(amount(fund.AliquotaIVA))) {
      add('00443', `${where}.AliquotaIVA`, 'no DatiRiepilogo has this VAT rate');
    }
    if (fund.Natura !== undefined && !summaryNatures.has(fund.Natura)) {
      add('00444', `${where}.Natura`, 'no DatiRiepilogo has this Natura');
    }
  });

  summary.forEach((block, index) => {
    const where = `${base}[${String(index)}]`;
    const rate = amount(block.AliquotaIVA);
    if (rate !== ZERO && rate < EURO) {
      add(
        '00424',
        `${where}.AliquotaIVA`,
        'the rate must be a percentage, for example 22.00 and not 0.22',
      );
    }
    if (
      block.EsigibilitaIVA === 'S' &&
      block.Natura !== undefined &&
      NATURE_N6.test(block.Natura)
    ) {
      add(
        '00420',
        `${where}.Natura`,
        'a reverse-charge nature (N6) cannot be combined with split payment (S)',
      );
    }
    if (rate === ZERO && block.Natura === undefined) {
      add('00429', `${where}.Natura`, 'Natura is required when the VAT rate is zero');
    }
    if (rate !== ZERO && block.Natura !== undefined) {
      add('00430', `${where}.Natura`, 'Natura must be left out when the VAT rate is not zero');
    }
    if (block.Natura !== undefined && NATURE_GENERIC.has(block.Natura)) {
      add('00445', `${where}.Natura`, `the generic nature ${block.Natura} is no longer allowed`);
    }
    const expectedTax = div(mul(amount(block.ImponibileImporto), rate), HUNDRED);
    if (abs(amount(block.Imposta) - expectedTax) > CENT) {
      add(
        '00421',
        `${where}.Imposta`,
        `Imposta is ${String(block.Imposta)}, but ${String(block.ImponibileImporto)} at ${String(block.AliquotaIVA)}% is ${vatAmount(block.ImponibileImporto, block.AliquotaIVA)}`,
      );
    }
  });

  for (const rate of new Set([...rates, ...summaryRates])) {
    const reported = sum(
      summary
        .filter((block) => amount(block.AliquotaIVA) === rate)
        .map((block) => amount(block.ImponibileImporto)),
    );
    const rounding = sum(
      summary
        .filter((block) => amount(block.AliquotaIVA) === rate)
        .map((block) => amount(block.Arrotondamento)),
    );
    const calculated =
      sum(
        lines
          .filter((line) => amount(line.AliquotaIVA) === rate)
          .map((line) => amount(line.PrezzoTotale)),
      ) +
      sum(
        funds
          .filter((fund) => amount(fund.AliquotaIVA) === rate)
          .map((fund) => amount(fund.ImportoContributoCassa)),
      ) +
      rounding;
    if (abs(reported - calculated) > EURO) {
      add(
        '00422',
        base,
        `the taxable amounts at ${format(rate, 2)}% add up to ${format(reported, 2)}, but the lines give ${format(calculated, 2)}`,
      );
    }
  }
}

import type { Dec } from './decimal.js';
import { div, format, HUNDRED, mul, ONE, parseDec, round, ZERO } from './decimal.js';
import type {
  DatiCassaPrevidenziale,
  DatiRiepilogo,
  DettaglioLinee,
  FatturaElettronica,
  FatturaElettronicaBody,
  ScontoMaggiorazione,
} from './generated/types.js';

type Amount = number | string;

/** Parses an amount, treating a missing or malformed value as zero. */
export function amount(value: Amount | undefined): Dec {
  return value === undefined ? ZERO : (parseDec(value) ?? ZERO);
}

/**
 * The price of one unit after the discounts and surcharges, applied in order. Percentages
 * work on the running price (they cascade), an amount is subtracted or added as is. If a
 * block has both, the amount wins, as in the technical specifications.
 */
export function unitPriceAfterAdjustments(
  unitPrice: Amount,
  adjustments: readonly ScontoMaggiorazione[] = [],
): Dec {
  let price = amount(unitPrice);
  for (const adjustment of adjustments) {
    const delta =
      adjustment.Importo !== undefined
        ? amount(adjustment.Importo)
        : div(mul(price, amount(adjustment.Percentuale)), HUNDRED);
    price = adjustment.Tipo === 'SC' ? price - delta : price + delta;
  }
  return price;
}

/**
 * The `PrezzoTotale` of a line: (unit price after discounts) x quantity, as text with the
 * decimals the schema allows (2 to 8).
 */
export function lineTotal(line: {
  readonly PrezzoUnitario: Amount;
  readonly Quantita?: Amount | undefined;
  readonly ScontoMaggiorazione?: readonly ScontoMaggiorazione[] | undefined;
}): string {
  const quantity = line.Quantita === undefined ? ONE : amount(line.Quantita);
  const price = unitPriceAfterAdjustments(line.PrezzoUnitario, line.ScontoMaggiorazione);
  return format(mul(price, quantity), 2, 8);
}

/** The VAT on a taxable amount, rounded to the cent (half rounds up). */
export function vatAmount(taxable: Amount, rate: Amount): string {
  return format(div(mul(amount(taxable), amount(rate)), HUNDRED), 2);
}

/** A line as written by the caller: the number and the total can be left out. */
export type DraftLine = Omit<DettaglioLinee, 'NumeroLinea' | 'PrezzoTotale'> &
  Partial<Pick<DettaglioLinee, 'NumeroLinea' | 'PrezzoTotale'>>;

/** A body as written by the caller: line numbers, line totals and the VAT summary can be left out. */
export interface DraftBody extends Omit<FatturaElettronicaBody, 'DatiBeniServizi'> {
  DatiBeniServizi: {
    DettaglioLinee: DraftLine[];
    DatiRiepilogo?: DatiRiepilogo[];
  };
}

/** An invoice as written by the caller. `completeInvoice` fills in what is missing. */
export interface DraftInvoice extends Omit<
  FatturaElettronica,
  'FatturaElettronicaBody' | 'versione'
> {
  /** Left out, it is taken from `FormatoTrasmissione`. */
  versione?: FatturaElettronica['versione'];
  FatturaElettronicaBody: DraftBody[];
}

interface Group {
  rate: string;
  nature: string | undefined;
  taxable: Dec;
}

/**
 * Builds the `DatiRiepilogo` blocks from the lines and the pension fund contributions:
 * one block per VAT rate (and per nature, when the rate is zero).
 */
export function summarize(
  lines: readonly { AliquotaIVA: Amount; Natura?: string | undefined; PrezzoTotale: Amount }[],
  funds: readonly DatiCassaPrevidenziale[] = [],
): DatiRiepilogo[] {
  const groups = new Map<string, Group>();
  const add = (rate: Amount, nature: string | undefined, taxable: Dec): void => {
    const rateText = format(amount(rate), 2);
    const key = `${rateText}|${nature ?? ''}`;
    const group = groups.get(key) ?? { rate: rateText, nature, taxable: ZERO };
    group.taxable += taxable;
    groups.set(key, group);
  };
  for (const line of lines) add(line.AliquotaIVA, line.Natura, amount(line.PrezzoTotale));
  for (const fund of funds) {
    add(fund.AliquotaIVA, fund.Natura, amount(fund.ImportoContributoCassa));
  }
  return [...groups.values()].map((group) => {
    const taxable = format(round(group.taxable, 2), 2);
    return {
      AliquotaIVA: group.rate,
      ...(group.nature === undefined ? {} : { Natura: group.nature as DatiRiepilogo['Natura'] }),
      ImponibileImporto: taxable,
      Imposta: vatAmount(taxable, group.rate),
    } as DatiRiepilogo;
  });
}

/** The sum of taxable amounts and VAT of a summary: the amount the customer owes before stamp duty. */
export function summaryTotal(summary: readonly DatiRiepilogo[]): string {
  let total = ZERO;
  for (const block of summary) total += amount(block.ImponibileImporto) + amount(block.Imposta);
  return format(round(total, 2), 2);
}

/**
 * Fills in what can be calculated: line numbers, line totals, the VAT summary, the schema
 * attribute and the document total. Anything you set yourself is left alone. Returns a new
 * invoice and does not change the original.
 */
export function completeInvoice(draft: DraftInvoice): FatturaElettronica {
  const bodies = draft.FatturaElettronicaBody.map((body): FatturaElettronicaBody => {
    const lines = body.DatiBeniServizi.DettaglioLinee.map((line, index): DettaglioLinee => ({
      ...line,
      NumeroLinea: line.NumeroLinea ?? index + 1,
      PrezzoTotale: line.PrezzoTotale ?? lineTotal(line),
    }));
    const summary =
      body.DatiBeniServizi.DatiRiepilogo ??
      summarize(lines, body.DatiGenerali.DatiGeneraliDocumento.DatiCassaPrevidenziale ?? []);
    const document = body.DatiGenerali.DatiGeneraliDocumento;
    return {
      ...body,
      DatiGenerali: {
        ...body.DatiGenerali,
        DatiGeneraliDocumento: {
          ...document,
          ImportoTotaleDocumento: document.ImportoTotaleDocumento ?? summaryTotal(summary),
        },
      },
      DatiBeniServizi: { DettaglioLinee: lines, DatiRiepilogo: summary },
    };
  });
  return {
    ...draft,
    versione: draft.versione ?? draft.FatturaElettronicaHeader.DatiTrasmissione.FormatoTrasmissione,
    FatturaElettronicaBody: bodies,
  };
}

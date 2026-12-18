import { checkSdiRules } from './sdi-controls.js';
import type { ControlOptions } from './sdi-controls.js';
import type { SchemaVersion } from './generated/schema.js';
import type { FatturaElettronica } from './generated/types.js';
import { toXml } from './xml.js';
import type { ToXmlOptions } from './xml.js';
import { validateSchema } from './validate-schema.js';
import type { InvoiceIssue } from './validate-schema.js';

export {
  amount,
  completeInvoice,
  lineTotal,
  summarize,
  summaryTotal,
  unitPriceAfterAdjustments,
  vatAmount,
} from './calc.js';
export type { DraftBody, DraftInvoice, DraftLine } from './calc.js';
export { isValidCodiceFiscale, isValidItalianVat } from './identifiers.js';
export { FATTURAPA_NAMESPACE, toXml } from './xml.js';
export { parseXml } from './parse-xml.js';
export type { ParseResult, ParseXmlOptions } from './parse-xml.js';
export type { ToXmlOptions } from './xml.js';
export type { SchemaVersion } from './generated/schema.js';
export type * from './generated/types.js';
export type { ControlOptions } from './sdi-controls.js';
export type { InvoiceIssue } from './validate-schema.js';
export { checkSdiRules } from './sdi-controls.js';
export { validateSchema } from './validate-schema.js';

/** Options of {@link validateInvoice} and {@link generateXml}. */
export interface InvoiceOptions extends ControlOptions {
  /**
   * The schema version to validate against. `1.2.3` is in force until 10 January 2027 and
   * `1.2.4` from 11 January 2027. Default: `1.2.3`.
   */
  readonly schemaVersion?: SchemaVersion;
}

/** The outcome of validating an invoice. */
export type ValidationResult =
  | { readonly valid: true; readonly errors: readonly [] }
  | { readonly valid: false; readonly errors: readonly InvoiceIssue[] };

/**
 * Checks an invoice the way the SdI would, without sending it.
 *
 * First the structure and every value against the official schema (code `00200`). Only if
 * that passes, the business rules on the content (codes `00300` to `00476`). This is the
 * same order the SdI uses, which stops at the first failing stage.
 */
export function validateInvoice(invoice: unknown, options: InvoiceOptions = {}): ValidationResult {
  const version = options.schemaVersion ?? '1.2.3';
  const schemaIssues = validateSchema(invoice, version);
  if (schemaIssues.length > 0) return { valid: false, errors: schemaIssues };
  const errors = checkSdiRules(invoice as FatturaElettronica, options);
  return errors.length > 0 ? { valid: false, errors } : { valid: true, errors: [] };
}

/** The outcome of {@link generateXml}. */
export type GenerateResult =
  | { readonly valid: true; readonly xml: string; readonly errors: readonly [] }
  | { readonly valid: false; readonly errors: readonly InvoiceIssue[] };

/**
 * Validates an invoice and, if it is valid, returns the XML ready to send to the SdI.
 * An invalid invoice returns the list of problems and no XML.
 */
export function generateXml(
  invoice: unknown,
  options: InvoiceOptions & ToXmlOptions = {},
): GenerateResult {
  const result = validateInvoice(invoice, options);
  if (!result.valid) return result;
  return { valid: true, xml: toXml(invoice, options), errors: [] };
}

/**
 * The file name the SdI expects: country code and fiscal code of the sender, an underscore
 * and a progressive of up to 5 letters or digits, as in `IT01234567890_00001.xml`.
 */
export function fileName(idPaese: string, idCodice: string, progressivo: string): string {
  if (!/^[A-Za-z0-9]{1,5}$/.test(progressivo)) {
    throw new RangeError('The progressive must be 1 to 5 letters or digits.');
  }
  return `${idPaese}${idCodice}_${progressivo}.xml`;
}

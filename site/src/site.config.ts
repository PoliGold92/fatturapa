/**
 * Everything that is specific to this library lives here and in `playground.ts`.
 * The rest of the site is generic.
 */
interface Stat {
  readonly value: number;
  readonly label: string;
  readonly suffix: string;
  readonly decimals?: number;
}

interface DemoLine {
  readonly code: string;
  readonly out: string;
  readonly ok: boolean;
}

export const site = {
  name: 'fatturapa',
  packageName: '@poligold/fatturapa',
  mainExport: 'generateXml',
  version: '0.1',
  tagline: 'Italian e-invoices (FatturaPA), checked before the SdI sees them.',
  description:
    'Build the invoice as a typed object, let the library work out totals and VAT, check it against the official XSD and the SdI business rules, and get the XML. Offline, no XML library, runs in Node.js and the browser.',
  repo: 'https://github.com/PoliGold92/fatturapa',
  npm: 'https://www.npmjs.com/package/@poligold/fatturapa',
  requirements:
    'Requires Node.js 22 or newer, or any modern browser. Ships ESM and CommonJS with type definitions.',
  badges: ['MIT', 'Schema 1.2.3 and 1.2.4', 'ESM + CJS', 'TypeScript'],
  stats: [
    { value: 2, label: 'official schema versions', suffix: '' },
    { value: 30, label: 'SdI business rules', suffix: '+' },
    { value: 30600, label: 'cases checked against the XSD', suffix: '' },
    { value: 100, label: 'offline', suffix: '%' },
  ] as readonly Stat[],
  featuresTitle: 'Why this library',
  featuresLead:
    'An invoice the SdI rejects costs you days. Find the problem on your side, in milliseconds.',
  features: [
    {
      icon: '✓',
      title: 'Checked like the SdI does',
      text: 'The official schema, plus the business rules of the “Elenco controlli”: VAT amounts, Natura, withholding, document types, tax identifiers.',
    },
    {
      icon: '∑',
      title: 'Exact totals',
      text: 'Line totals, cascading discounts, the VAT summary and the document total are computed with decimal arithmetic, never floating point.',
    },
    {
      icon: '⚖',
      title: 'Proven against an independent oracle',
      text: 'Tens of thousands of random and broken invoices were run through libxml2 with the official XSD. The verdicts and the XML bytes match.',
    },
    {
      icon: '🛡',
      title: 'Supply chain you can audit',
      text: 'Published from CI with provenance and a CycloneDX SBOM. One runtime dependency, written by the same author.',
    },
  ],
  demo: [
    {
      code: 'validateInvoice(invoice).valid',
      out: 'true',
      ok: true,
    },
    {
      code: 'validateInvoice(wrongVat).errors[0].code',
      out: '"00421": VAT is 44.02, expected 44.00',
      ok: false,
    },
    {
      code: 'fileName("IT", "12345670017", "00001")',
      out: '"IT12345670017_00001.xml"',
      ok: true,
    },
  ] as readonly DemoLine[],
  install: [
    { label: 'npm', code: 'npm install @poligold/fatturapa' },
    { label: 'pnpm', code: 'pnpm add @poligold/fatturapa' },
    { label: 'yarn', code: 'yarn add @poligold/fatturapa' },
    { label: 'bun', code: 'bun add @poligold/fatturapa' },
    {
      label: 'Browser',
      code: `<script type="module">\n  import { generateXml } from 'https://esm.sh/@poligold/fatturapa';\n</script>`,
    },
  ],
  examples: [
    {
      label: 'Node.js',
      language: 'ts',
      file: 'invoice.ts',
      code: `import { completeInvoice, fileName, generateXml } from '@poligold/fatturapa';
import { writeFile } from 'node:fs/promises';

const invoice = completeInvoice({
  FatturaElettronicaHeader: { /* seller, buyer, transmission */ },
  FatturaElettronicaBody: [{
    DatiGenerali: { DatiGeneraliDocumento: { TipoDocumento: 'TD01', Divisa: 'EUR', Data: '2026-12-01', Numero: '1' } },
    DatiBeniServizi: {
      DettaglioLinee: [{ Descrizione: 'Consulenza', Quantita: '2.00', PrezzoUnitario: '100.00', AliquotaIVA: '22.00' }],
    },
  }],
});

const result = generateXml(invoice);
if (result.valid) await writeFile(fileName('IT', '12345670017', '00001'), result.xml);
else console.error(result.errors);`,
    },
    {
      label: 'Angular',
      language: 'ts',
      file: 'invoice.service.ts',
      code: `import { Injectable } from '@angular/core';
import { validateInvoice, type FatturaElettronica } from '@poligold/fatturapa';

@Injectable({ providedIn: 'root' })
export class InvoiceService {
  check(invoice: FatturaElettronica) {
    return validateInvoice(invoice, { today: new Date().toISOString().slice(0, 10) });
  }
}`,
    },
    {
      label: 'React',
      language: 'tsx',
      file: 'InvoiceCheck.tsx',
      code: `import { validateInvoice, type FatturaElettronica } from '@poligold/fatturapa';

export function InvoiceCheck({ invoice }: { invoice: FatturaElettronica }) {
  const { valid, errors } = validateInvoice(invoice);
  return valid ? <p>Ready to send</p> : (
    <ul>{errors.map((e) => <li key={e.code + e.path}>{e.code} {e.path}: {e.message}</li>)}</ul>
  );
}`,
    },
    {
      label: 'Vue',
      language: 'ts',
      file: 'useInvoice.ts',
      code: `import { computed, type Ref } from 'vue';
import { validateInvoice, type FatturaElettronica } from '@poligold/fatturapa';

export const useInvoiceCheck = (invoice: Ref<FatturaElettronica>) =>
  computed(() => validateInvoice(invoice.value));`,
    },
  ],
  api: [
    {
      name: 'completeInvoice(draft)',
      returns: 'FatturaElettronica',
      text: 'Fills in line numbers, line totals, the VAT summary, the document total and the version attribute. What you set yourself is kept.',
    },
    {
      name: 'validateInvoice(invoice, options?)',
      returns: '{ valid, errors }',
      text: 'Checks the schema first, then the SdI business rules. Each error has a code, a path and a message. Options: schemaVersion (1.2.3 or 1.2.4) and today.',
    },
    {
      name: 'generateXml(invoice, options?)',
      returns: '{ valid: true, xml } | { valid: false, errors }',
      text: 'Validates and, only when the invoice is correct, returns the XML. Never gives you a file the SdI will reject for a rule it knows.',
    },
    {
      name: 'toXml(invoice, options?)',
      returns: 'string',
      text: 'Serialises without validating. Indentation and the XML declaration are optional.',
    },
    {
      name: 'fileName(idPaese, idCodice, progressivo)',
      returns: 'string',
      text: 'The name the SdI expects, such as IT12345670017_00001.xml.',
    },
    {
      name: 'lineTotal, vatAmount, summarize, summaryTotal',
      returns: 'string',
      text: 'The calculation helpers used by completeInvoice, exposed for forms that show totals live.',
    },
    {
      name: 'isValidItalianVat, isValidCodiceFiscale',
      returns: 'boolean',
      text: 'Check digits for the Italian tax identifiers, as the SdI applies them.',
    },
  ],
  faq: [
    {
      q: 'Does it send the invoice to the SdI?',
      a: 'No. It prepares and checks the file. Signing and sending (PEC, SDICoop, a provider) are separate steps and are not in this version.',
    },
    {
      q: 'Which schema version should I use?',
      a: 'Version 1.2.3 is the one in force and the default. Version 1.2.4 applies from 11 January 2027 and only adds the tax regime RF21. Pass schemaVersion: "1.2.4" to check against it.',
    },
    {
      q: 'Is it a guarantee that the SdI accepts the file?',
      a: 'No. It checks everything that can be checked offline. Rules that need Agenzia delle Entrate databases, such as whether a tax code exists, are only checked in the SdI.',
    },
    {
      q: 'Can it read an XML invoice?',
      a: 'Not yet. Reading is planned for the next version.',
    },
    {
      q: 'Why are amounts strings?',
      a: 'The schema asks for exact decimal text. Numbers are accepted too, but strings avoid floating point surprises.',
    },
  ],
} as const;

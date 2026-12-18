<p align="center">
  <img src="docs/assets/banner.svg" alt="fatturapa: Italian e-invoices, checked before the SdI sees them." width="100%" />
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@poligold/fatturapa"><img alt="npm version" src="https://img.shields.io/npm/v/@poligold/fatturapa?color=7c5cff&label=npm" /></a>
  <a href="https://www.npmjs.com/package/@poligold/fatturapa"><img alt="downloads" src="https://img.shields.io/npm/dm/@poligold/fatturapa?color=22d3b6" /></a>
  <a href="https://github.com/PoliGold92/fatturapa/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/PoliGold92/fatturapa/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="https://sonarcloud.io/project/overview?id=PoliGold92_fatturapa"><img alt="Quality gate" src="https://sonarcloud.io/api/project_badges/measure?project=PoliGold92_fatturapa&metric=alert_status" /></a>
  <a href="https://securityscorecards.dev/viewer/?uri=github.com/PoliGold92/fatturapa"><img alt="OpenSSF Scorecard" src="https://api.scorecard.dev/projects/github.com/PoliGold92/fatturapa/badge" /></a>
  <img alt="types included" src="https://img.shields.io/badge/types-included-3178c6" />
  <a href="./LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue" /></a>
</p>

<p align="center">
  <a href="https://poligold92.github.io/fatturapa/"><strong>Live playground</strong></a> ·
  <a href="#install">Install</a> ·
  <a href="#use-it-in-your-framework">Examples</a> ·
  <a href="#api">API</a> ·
  <a href="#what-is-checked">What is checked</a>
</p>

---

**fatturapa** builds and checks Italian electronic invoices (FatturaPA, the XML format of the Sistema di Interscambio) **offline**. You describe the invoice as a typed object, it works out line totals, VAT and the document total, checks the result against the **official XSD** and the **business rules of the SdI**, and gives you the XML. No XML library, no network, and it runs the same in Node.js, the browser, Angular, React and Vue.

```ts
import { completeInvoice, fileName, generateXml } from '@poligold/fatturapa';

const invoice = completeInvoice({
  FatturaElettronicaHeader: {/* transmission, seller, buyer */},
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
});

const result = generateXml(invoice);
if (result.valid) save(fileName('IT', '12345670017', '00001'), result.xml);
else console.log(result.errors); // [{ code: '00421', path: '…', message: '…' }]
```

Reading an existing invoice back:

```ts
import { parseXml, validateInvoice } from '@poligold/fatturapa';

const read = parseXml(xmlText); // any namespace prefix; a DOCTYPE is refused
if (read.ok)
  console.log(
    read.invoice.FatturaElettronicaBody[0]?.DatiGenerali,
    validateInvoice(read.invoice).valid,
  );
```

## Why

- **Find the problem before the SdI does.** A rejected invoice comes back hours later with a code. Here you get the same codes in milliseconds, with the path of the field.
- **Exact totals.** Line totals, cascading discounts, the VAT summary and the document total use decimal arithmetic, never floating point.
- **Both schema versions.** 1.2.3 is in force. 1.2.4 applies from 11 January 2027 (it only adds the tax regime `RF21`) and you can check against either.
- **Typed from the official schema.** The types and the checks are generated from the Agenzia delle Entrate XSD, so a typo in a field name is a compile error.
- **One small dependency**, [`@poligold/eu-identifiers`](https://github.com/PoliGold92/eu-identifiers), for the Partita IVA check digit.

> [!IMPORTANT]
> This version prepares and checks the file. It does **not** sign it and does **not** send it to the SdI (PEC, SDICoop or a provider do that). Rules that need Agenzia delle Entrate databases, such as whether a tax code exists, can only be checked by the SdI.

## Install

```sh
npm install @poligold/fatturapa
# or: pnpm add @poligold/fatturapa · yarn add @poligold/fatturapa · bun add @poligold/fatturapa
```

Requires Node.js 22 or newer, or any modern browser. Ships ESM and CommonJS with type definitions.

## Use it in your framework

<details open>
<summary><strong>Node.js</strong></summary>

```ts
import { writeFile } from 'node:fs/promises';
import { completeInvoice, fileName, generateXml, type DraftInvoice } from '@poligold/fatturapa';

export async function saveInvoice(draft: DraftInvoice): Promise<string> {
  const result = generateXml(completeInvoice(draft), { schemaVersion: '1.2.3' });
  if (!result.valid) throw new Error(result.errors.map((e) => `${e.code} ${e.path}`).join('\n'));
  const name = fileName(
    'IT',
    draft.FatturaElettronicaHeader.DatiTrasmissione.IdTrasmittente.IdCodice,
    '00001',
  );
  await writeFile(name, result.xml, 'utf8');
  return name;
}
```

</details>

<details>
<summary><strong>Angular</strong></summary>

```ts
import { Injectable } from '@angular/core';
import { validateInvoice, type FatturaElettronica } from '@poligold/fatturapa';

@Injectable({ providedIn: 'root' })
export class InvoiceService {
  check(invoice: FatturaElettronica) {
    return validateInvoice(invoice, { today: new Date().toISOString().slice(0, 10) });
  }
}
```

</details>

<details>
<summary><strong>React</strong></summary>

```tsx
import { validateInvoice, type FatturaElettronica } from '@poligold/fatturapa';

export function InvoiceCheck({ invoice }: { invoice: FatturaElettronica }) {
  const { valid, errors } = validateInvoice(invoice);
  return valid ? (
    <p>Ready to send</p>
  ) : (
    <ul>
      {errors.map((e) => (
        <li key={e.code + e.path}>
          {e.code} {e.path}: {e.message}
        </li>
      ))}
    </ul>
  );
}
```

</details>

<details>
<summary><strong>Vue</strong></summary>

```ts
import { computed, type Ref } from 'vue';
import { validateInvoice, type FatturaElettronica } from '@poligold/fatturapa';

export const useInvoiceCheck = (invoice: Ref<FatturaElettronica>) =>
  computed(() => validateInvoice(invoice.value));
```

</details>

## API

| Export                                                | What it does                                                                                                                                                      |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `completeInvoice(draft)`                              | Fills in line numbers, `PrezzoTotale`, the `DatiRiepilogo` summary, `ImportoTotaleDocumento` and `versione`. What you set yourself is kept. Returns a new object. |
| `validateInvoice(invoice, options?)`                  | Schema first, then the SdI rules. Returns `{ valid, errors }`; each error has `code`, `path`, `message`.                                                          |
| `generateXml(invoice, options?)`                      | Validates, and only for a correct invoice returns `{ valid: true, xml }`.                                                                                         |
| `toXml(invoice, { indent, declaration })`             | Serialises without validating.                                                                                                                                    |
| `parseXml(xml, { maxDepth })`                         | Reads an XML invoice into the typed object, with any namespace prefix. Does not validate: pass the result to `validateInvoice`. Refuses a DOCTYPE.                |
| `fileName(idPaese, idCodice, progressivo)`            | The file name the SdI expects, such as `IT12345670017_00001.xml`.                                                                                                 |
| `lineTotal`, `vatAmount`, `summarize`, `summaryTotal` | The calculations behind `completeInvoice`, for forms that show totals live.                                                                                       |
| `isValidItalianVat`, `isValidCodiceFiscale`           | Check digits of the Italian tax identifiers.                                                                                                                      |
| `validateSchema`, `checkSdiRules`                     | The two stages of `validateInvoice`, on their own.                                                                                                                |

Options: `schemaVersion` (`'1.2.3'` default, or `'1.2.4'`) and `today` (`YYYY-MM-DD`; when given, an invoice dated in the future is reported as `00403`).

Amounts can be strings or numbers. Strings are recommended: the schema asks for exact decimal text.

## What is checked

**Schema (code `00200`).** Every element, attribute, length, pattern, enumeration and cardinality of the official XSD, and the choice between `Denominazione` and `Nome` + `Cognome`.

**Business rules from the SdI “Elenco controlli” v2.1 that work offline:**

| Area              | Codes                                                                  |
| ----------------- | ---------------------------------------------------------------------- |
| Tax identifiers   | `00300`–`00306` (VAT and codice fiscale format and check digit)        |
| Transmission      | `00427`, `00428`                                                       |
| Document type     | `00471`–`00475`, `00417`, `00418`                                      |
| Document          | `00403`, `00425`, `00437`                                              |
| Withholding, fund | `00411`, `00413`–`00415`                                               |
| Lines             | `00400`, `00401`, `00423`, `00424`, `00438`, `00445`                   |
| VAT summary       | `00419`, `00420`, `00421`, `00422`, `00429`, `00430`, `00443`, `00444` |

Not covered, because they need Agenzia delle Entrate data: existence of a tax code, the IPA registry, duplicate invoices and the letter-of-intent list.

## How we know it is right

The schema check is compared with an independent implementation: **libxml2 running the official XSD from the Agenzia delle Entrate.** A script generates random invoices from the XSD itself, breaks them in many ways, and records libxml2’s verdict for both schema versions. The library must give the same verdict on every case, and the XML it writes must have the same SHA-256 as the one produced by an independent Python serializer. We ran **30,600 cases, with no differences.** 600 of them are committed as [fixtures](./test-fixtures/schema.json) and run in CI on every change; the heavy run is `tests/large-differential.test.ts`.

The business rules were written from the published “Elenco controlli”, including its worked examples for cascading discounts and rounding, and are covered by their own tests. The official schemas and specifications used are kept in [`reference/`](./reference).

Where the specification is ambiguous we choose the lenient reading, so a valid invoice is not blocked: for the tolerances of rules `00421` to `00423`, a difference equal to the tolerance is accepted.

## Security and supply chain

- Published from GitHub Actions with [npm provenance](https://docs.npmjs.com/generating-provenance-statements) and a build attestation. Verify with `npm audit signatures`.
- A CycloneDX **SBOM** is attached to every GitHub Release.
- Every pull request to `main` runs CodeQL, Semgrep and Trivy, plus a SonarQube Cloud quality gate.
- Invoices are personal and commercial data. The library never makes a network call and never logs.
- Found a vulnerability? Please follow [SECURITY.md](./SECURITY.md) and do not open a public issue.

## Roadmap

- [x] `0.1`: generate and validate, schema 1.2.3 and 1.2.4
- [x] `0.2`: read an XML invoice back into the typed object (`parseXml`)
- [ ] `0.2`: make 1.2.4 the default after 11 January 2027
- [ ] Simplified invoices (FSM10) and other document families

Ideas and pull requests are welcome: see [CONTRIBUTING.md](./CONTRIBUTING.md).

## Documentation site

The playground and guides live in [`site/`](./site) and are published to GitHub Pages. Run it locally with `pnpm site:dev`.

## License

[MIT](./LICENSE) © PoliGold92. The files in `reference/` are public documents of the Agenzia delle Entrate and keep their own terms.

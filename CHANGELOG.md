# @poligold/fatturapa

## 0.3.0

### Minor Changes

- [#20](https://github.com/PoliGold92/fatturapa/pull/20) [`3eabb94`](https://github.com/PoliGold92/fatturapa/commit/3eabb94954377e6eae4afcb5e878ff8259a1daa5) Thanks [@PoliGold92](https://github.com/PoliGold92)! - Add `parseXml`, which reads an existing FatturaPA XML invoice into the typed model. It accepts any namespace prefix, refuses a DOCTYPE and over-deep files, keeps values exactly as written, and reports unknown elements as warnings. Read the result back with `toXml` or check it with `validateInvoice`.

## 0.2.0

### Minor Changes

- [#20](https://github.com/PoliGold92/fatturapa/pull/20) [`3eabb94`](https://github.com/PoliGold92/fatturapa/commit/3eabb94954377e6eae4afcb5e878ff8259a1daa5) Thanks [@PoliGold92](https://github.com/PoliGold92)! - Add `parseXml`, which reads an existing FatturaPA XML invoice into the typed model. It accepts any namespace prefix, refuses a DOCTYPE and over-deep files, keeps values exactly as written, and reports unknown elements as warnings. Read the result back with `toXml` or check it with `validateInvoice`.

## 0.1.1

### Patch Changes

- [#8](https://github.com/PoliGold92/fatturapa/pull/8) [`1d3f02a`](https://github.com/PoliGold92/fatturapa/commit/1d3f02a4f6c9142ca52c3c790a83940e581ec5fd) Thanks [@PoliGold92](https://github.com/PoliGold92)! - Write numbers given in exponent form without a backtracking regex. A value that rounds to zero is now written as `0` instead of `0.`, and a number too large for plain notation keeps its exponent.

## 0.1.0

### Minor Changes

- [`d918469`](https://github.com/PoliGold92/fatturapa/commit/d9184690707f05f5a4657d360dfb12f4adffd5b3) Thanks [@PoliGold92](https://github.com/PoliGold92)! - First release: generate and validate Italian FatturaPA invoices (schema 1.2.3 and 1.2.4) with the SdI business rules, exact totals and an XML writer.

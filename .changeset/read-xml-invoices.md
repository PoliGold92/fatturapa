---
'@poligold/fatturapa': minor
---

Add `parseXml`, which reads an existing FatturaPA XML invoice into the typed model. It accepts any namespace prefix, refuses a DOCTYPE and over-deep files, keeps values exactly as written, and reports unknown elements as warnings. Read the result back with `toXml` or check it with `validateInvoice`.

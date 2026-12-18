import type { ChoiceDef, ElementDef } from './generated/schema.js';
import { COMPLEX_TYPES, ROOT_ELEMENT, ROOT_TYPE } from './generated/schema.js';
import { toLexical } from './lexical.js';

/** The XML namespace of the FatturaPA schema. */
export const FATTURAPA_NAMESPACE = 'http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2'; // NOSONAR the namespace is an identifier fixed by the standard

const SCHEMA_LOCATION =
  'http://www.fatturapa.gov.it/export/fatturazione/sdi/fatturapa/v1.2/Schema_del_file_xml_FatturaPA_versione_1.2.xsd'; // NOSONAR the location hint is part of the standard

export interface ToXmlOptions {
  /** Spaces per indentation level. Use `0` for a single line. Default: `2`. */
  readonly indent?: number;
  /** Write the `<?xml ... ?>` declaration. Default: `true`. */
  readonly declaration?: boolean;
}

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isChoice(child: ElementDef | ChoiceDef): child is ChoiceDef {
  return 'choice' in child;
}

/**
 * Converts an invoice object into the FatturaPA XML.
 *
 * Elements are written in the order the schema requires, whatever the order of the keys.
 * This function does not validate: use `generateXml` to check the invoice first.
 */
export function toXml(invoice: unknown, options: ToXmlOptions = {}): string {
  const indent = options.indent ?? 2;
  const out: string[] = [];
  const newline = indent > 0 ? '\n' : '';
  const pad = (depth: number): string => ' '.repeat(indent * depth);

  const element = (type: string, name: string, value: unknown, depth: number): void => {
    if (type in COMPLEX_TYPES) {
      const record = isRecord(value) ? value : {};
      const open = out.length;
      children(type, record, depth + 1);
      if (out.length === open) {
        out.push(`${pad(depth)}<${name}></${name}>${newline}`);
      } else {
        out.splice(open, 0, `${pad(depth)}<${name}>${newline}`);
        out.push(`${pad(depth)}</${name}>${newline}`);
      }
      return;
    }
    const text = toLexical(type, value) ?? '';
    out.push(`${pad(depth)}<${name}>${escapeXml(text)}</${name}>${newline}`);
  };

  const listed = (el: ElementDef, record: Record<string, unknown>, depth: number): void => {
    const [name, type] = el;
    const value = record[name];
    if (value === undefined) return;
    for (const item of Array.isArray(value) ? value : [value]) element(type, name, item, depth);
  };

  const children = (type: string, record: Record<string, unknown>, depth: number): void => {
    const def = COMPLEX_TYPES[type];
    if (!def) return;
    for (const child of def.children) {
      if (!isChoice(child)) {
        listed(child, record, depth);
        continue;
      }
      const option =
        child.choice.find((candidate) => candidate.some(([name]) => record[name] !== undefined)) ??
        [];
      for (const el of option) listed(el, record, depth);
    }
  };

  const root = isRecord(invoice) ? invoice : {};
  const header = isRecord(root['FatturaElettronicaHeader']) ? root['FatturaElettronicaHeader'] : {};
  const transmission = isRecord(header['DatiTrasmissione']) ? header['DatiTrasmissione'] : {};
  const declared = root['versione'] ?? transmission['FormatoTrasmissione'];
  const versione = typeof declared === 'string' ? declared : '';
  const emitter = root['SistemaEmittente'];

  const attributes = [
    `versione="${escapeXml(versione)}"`,
    ...(typeof emitter === 'string' ? [`SistemaEmittente="${escapeXml(emitter)}"`] : []),
    'xmlns:ds="http://www.w3.org/2000/09/xmldsig#"',
    `xmlns:p="${FATTURAPA_NAMESPACE}"`,
    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"',
    `xsi:schemaLocation="${FATTURAPA_NAMESPACE} ${SCHEMA_LOCATION}"`,
  ];

  if (options.declaration !== false) out.push(`<?xml version="1.0" encoding="UTF-8"?>${newline}`);
  out.push(`<p:${ROOT_ELEMENT} ${attributes.join(' ')}>${newline}`);
  children(ROOT_TYPE, root, 1);
  out.push(`</p:${ROOT_ELEMENT}>${newline}`);
  return out.join('');
}

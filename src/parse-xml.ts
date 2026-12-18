import type { ChoiceDef, ElementDef } from './generated/schema.js';
import { COMPLEX_TYPES, ROOT_ELEMENT, ROOT_TYPE } from './generated/schema.js';
import type { FatturaElettronica } from './generated/types.js';
import type { InvoiceIssue } from './validate-schema.js';

/** Options of {@link parseXml}. */
export interface ParseXmlOptions {
  /** Deepest element nesting accepted before the file is refused. Default: `64`. */
  readonly maxDepth?: number;
}

/** The outcome of {@link parseXml}. */
export type ParseResult =
  | {
      readonly ok: true;
      /** The invoice as a typed object. Every value is the text found in the file. */
      readonly invoice: FatturaElettronica;
      /** Things in the file that the model cannot hold, such as an unknown element. */
      readonly warnings: readonly InvoiceIssue[];
    }
  | { readonly ok: false; readonly errors: readonly InvoiceIssue[] };

interface XmlNode {
  readonly name: string;
  readonly attributes: Record<string, string>;
  readonly children: XmlNode[];
  text: string;
}

class XmlSyntaxError extends Error {}

const NAME_START = /[A-Za-z_:\u00C0-\uFFFF]/;
const NAME_CHAR = /[\w:.\-\u00B7\u00C0-\uFFFF]/;
const WHITESPACE = /[ \t\r\n]/;
const PREDEFINED: Readonly<Record<string, string>> = {
  lt: '<',
  gt: '>',
  amp: '&',
  quot: '"',
  apos: "'",
};

function isChoice(child: ElementDef | ChoiceDef): child is ChoiceDef {
  return 'choice' in child;
}

function isXmlChar(code: number): boolean {
  return (
    code === 0x9 ||
    code === 0xa ||
    code === 0xd ||
    (code >= 0x20 && code <= 0xd7ff) ||
    (code >= 0xe000 && code <= 0xfffd) ||
    (code >= 0x10000 && code <= 0x10ffff)
  );
}

/** Removes a namespace prefix: `p:Numero` becomes `Numero`. */
function localName(name: string): string {
  const colon = name.indexOf(':');
  return colon === -1 ? name : name.slice(colon + 1);
}

function decodeEntities(text: string): string {
  if (!text.includes('&')) return text;
  return text.replaceAll(
    /&(#x[0-9A-Fa-f]+|#[0-9]+|[A-Za-z][A-Za-z0-9]*);/g,
    (match, body: string) => {
      if (body.startsWith('#')) {
        const code = body.startsWith('#x')
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
        if (!isXmlChar(code)) throw new XmlSyntaxError(`invalid character reference ${match}`);
        return String.fromCodePoint(code);
      }
      const replacement = PREDEFINED[body];
      if (replacement === undefined) throw new XmlSyntaxError(`unknown entity ${match}`);
      return replacement;
    },
  );
}

/** Reads the XML into a tree of elements. Throws {@link XmlSyntaxError} when it is not well formed. */
function readTree(source: string, maxDepth: number): XmlNode {
  const text = source.startsWith('\uFEFF') ? source.slice(1) : source;
  const stack: XmlNode[] = [];
  let root: XmlNode | undefined;
  let pos = 0;

  const fail = (message: string): never => {
    const before = text.slice(0, pos);
    const line = before.split('\n').length;
    const column = pos - before.lastIndexOf('\n');
    throw new XmlSyntaxError(`${message} (line ${String(line)}, column ${String(column)})`);
  };
  const skipSpace = (): void => {
    while (pos < text.length && WHITESPACE.test(text.charAt(pos))) pos += 1;
  };
  const skipPast = (end: string, what: string): string => {
    const at = text.indexOf(end, pos);
    if (at === -1) return fail(`unterminated ${what}`);
    const body = text.slice(pos, at);
    pos = at + end.length;
    return body;
  };
  const readName = (): string => {
    const start = pos;
    if (!NAME_START.test(text.charAt(pos))) return fail('expected a name');
    while (pos < text.length && NAME_CHAR.test(text.charAt(pos))) pos += 1;
    return text.slice(start, pos);
  };
  const readAttributes = (): Record<string, string> => {
    const attributes: Record<string, string> = {};
    for (;;) {
      const hadSpace = WHITESPACE.test(text.charAt(pos));
      skipSpace();
      const next = text.charAt(pos);
      if (next === '>' || next === '/' || pos >= text.length) return attributes;
      if (!hadSpace) fail('expected a space between attributes');
      const name = readName();
      skipSpace();
      if (text.charAt(pos) !== '=') fail(`attribute ${name} has no value`);
      pos += 1;
      skipSpace();
      const quote = text.charAt(pos);
      if (quote !== '"' && quote !== "'") fail(`the value of ${name} must be quoted`);
      pos += 1;
      const raw = skipPast(quote, `value of ${name}`);
      if (raw.includes('<')) fail(`the value of ${name} contains '<'`);
      if (name in attributes) fail(`attribute ${name} is repeated`);
      attributes[name] = decodeEntities(raw.replaceAll(/[\t\n\r]/g, ' '));
    }
  };
  const addText = (value: string): void => {
    const top = stack[stack.length - 1];
    if (top) top.text += value;
    else if (value.trim() !== '') fail('text outside the root element');
  };

  while (pos < text.length) {
    if (text.charAt(pos) !== '<') {
      const end = text.indexOf('<', pos);
      const stop = end === -1 ? text.length : end;
      const chunk = text.slice(pos, stop);
      if (chunk.includes(']]>')) fail("']]>' is not allowed in text");
      addText(decodeEntities(chunk));
      pos = stop;
    } else if (text.startsWith('<!--', pos)) {
      pos += 4;
      skipPast('-->', 'comment');
    } else if (text.startsWith('<![CDATA[', pos)) {
      pos += 9;
      if (stack.length === 0) fail('CDATA outside the root element');
      addText(skipPast(']]>', 'CDATA section'));
    } else if (text.startsWith('<?', pos)) {
      pos += 2;
      skipPast('?>', 'processing instruction');
    } else if (text.startsWith('<!', pos)) {
      fail('DOCTYPE and entity declarations are not accepted');
    } else if (text.startsWith('</', pos)) {
      pos += 2;
      const name = readName();
      skipSpace();
      if (text.charAt(pos) !== '>') fail('expected >');
      pos += 1;
      const open = stack.pop();
      if (open?.name !== name) fail(`</${name}> does not close ${open ? open.name : 'anything'}`);
    } else {
      pos += 1;
      const name = readName();
      const attributes = readAttributes();
      const selfClosing = text.charAt(pos) === '/';
      if (selfClosing) pos += 1;
      if (text.charAt(pos) !== '>') fail('expected >');
      pos += 1;
      const node: XmlNode = { name, attributes, children: [], text: '' };
      const parent = stack[stack.length - 1];
      if (parent) parent.children.push(node);
      else if (root) fail('more than one root element');
      else root = node;
      if (!selfClosing) {
        stack.push(node);
        if (stack.length > maxDepth) fail(`more than ${String(maxDepth)} levels of elements`);
      }
    }
  }
  if (stack.length > 0) fail(`${stack[stack.length - 1]?.name ?? 'element'} is not closed`);
  return root ?? fail('no root element');
}

/**
 * Reads a FatturaPA XML invoice into the typed object the rest of the library uses.
 *
 * It is the inverse of {@link toXml}: the result can be given to `validateInvoice`,
 * `summarize` or `toXml`. Any namespace prefix is accepted (`p:`, `ns3:` or none), as are
 * comments, CDATA and character references. Elements are matched to the official schema,
 * so a repeatable element is always a list. Values stay as the text found in the file, so
 * nothing is rounded or reformatted. The file is **not validated**: call `validateInvoice`
 * on the result.
 *
 * It refuses a file with a DOCTYPE (no external entities are ever read), with more than
 * `maxDepth` nested levels, or whose root is not `FatturaElettronica`. A signed `.p7m` file
 * must be unwrapped first. Elements the schema does not know, and the `ds:Signature` block,
 * are left out; unknown ones are reported in `warnings`.
 *
 * @example
 * ```ts
 * const read = parseXml(xmlText);
 * if (read.ok) {
 *   const result = validateInvoice(read.invoice);
 *   console.log(read.invoice.FatturaElettronicaBody[0]?.DatiGenerali, result.valid);
 * }
 * ```
 */
export function parseXml(xml: string, options: ParseXmlOptions = {}): ParseResult {
  let tree: XmlNode;
  try {
    tree = readTree(xml, options.maxDepth ?? 64);
  } catch (error) {
    if (!(error instanceof XmlSyntaxError)) throw error;
    return { ok: false, errors: [{ code: 'XML', path: '', message: error.message }] };
  }
  if (localName(tree.name) !== ROOT_ELEMENT) {
    return {
      ok: false,
      errors: [{ code: 'XML', path: '', message: `the root element must be ${ROOT_ELEMENT}` }],
    };
  }

  const warnings: InvoiceIssue[] = [];
  const warn = (path: string, message: string): void => {
    warnings.push({ code: 'XML', path, message });
  };

  const known = (typeName: string): Map<string, ElementDef> => {
    const map = new Map<string, ElementDef>();
    for (const child of COMPLEX_TYPES[typeName]?.children ?? []) {
      if (isChoice(child)) {
        for (const option of child.choice) for (const el of option) map.set(el[0], el);
      } else map.set(child[0], child);
    }
    return map;
  };

  const convert = (typeName: string, node: XmlNode, path: string): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    const elements = known(typeName);
    if (node.text.trim() !== '') warn(path, 'text between elements was ignored');
    const counts = new Map<string, number>();
    for (const child of node.children) {
      const name = localName(child.name);
      const here = path === '' ? name : `${path}.${name}`;
      const def = elements.get(name);
      if (!def) {
        if (name !== 'Signature') warn(here, 'is not part of the schema and was ignored');
        continue;
      }
      const [, type, , max] = def;
      const seen = counts.get(name) ?? 0;
      counts.set(name, seen + 1);
      const itemPath = max === 1 ? here : `${here}[${String(seen)}]`;
      if (max === 1 && seen > 0) {
        warn(here, 'appears more than once; only the first was kept');
        continue;
      }
      let value: unknown;
      if (type in COMPLEX_TYPES) value = convert(type, child, itemPath);
      else {
        if (child.children.length > 0)
          warn(itemPath, 'has elements inside a plain value; they were ignored');
        value = child.text;
      }
      if (max === 1) out[name] = value;
      else {
        const list = out[name];
        if (Array.isArray(list)) list.push(value);
        else out[name] = [value];
      }
    }
    for (const [name] of COMPLEX_TYPES[typeName]?.attributes ?? []) {
      const attribute = Object.hasOwn(node.attributes, name) ? node.attributes[name] : undefined;
      if (attribute !== undefined) out[name] = attribute;
    }
    return out;
  };

  const invoice = convert(ROOT_TYPE, tree, '') as unknown as FatturaElettronica;
  return { ok: true, invoice, warnings };
}

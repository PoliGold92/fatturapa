import type { ChoiceDef, ComplexDef, ElementDef, SchemaVersion } from './generated/schema.js';
import { COMPLEX_TYPES, ROOT_TYPE } from './generated/schema.js';
import { checkSimple, toLexical } from './lexical.js';

/** One problem found in an invoice. */
export interface InvoiceIssue {
  /**
   * The SdI error code that would reject the file: `00200` for a schema violation, or the
   * code of the business rule (for example `00421`).
   */
  readonly code: string;
  /** Where the problem is, as a path such as `FatturaElettronicaBody[0].DatiGenerali.Numero`. */
  readonly path: string;
  readonly message: string;
}

const MAX_ISSUES = 50;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isChoice(child: ElementDef | ChoiceDef): child is ChoiceDef {
  return 'choice' in child;
}

/**
 * Validates an invoice object against the official XSD, offline.
 *
 * The result is the same as validating the generated XML with the Agenzia delle Entrate
 * schema, which is what the SdI does first. Like the SdI, it stops reporting after 50
 * problems.
 */
export function validateSchema(invoice: unknown, version: SchemaVersion): InvoiceIssue[] {
  const issues: InvoiceIssue[] = [];
  const add = (path: string, message: string): void => {
    if (issues.length < MAX_ISSUES) issues.push({ code: '00200', path, message });
  };

  const walk = (typeName: string, value: unknown, path: string): void => {
    const def = COMPLEX_TYPES[typeName];
    if (!def) return;
    if (!isRecord(value)) {
      add(path, 'expected an object');
      return;
    }
    checkComplex(def, value, path);
  };

  const checkElement = (
    element: ElementDef,
    parent: Record<string, unknown>,
    path: string,
  ): void => {
    const [name, type, min, max] = element;
    const here = path === '' ? name : `${path}.${name}`;
    const raw = parent[name];
    if (raw === undefined) {
      if (min > 0) add(here, 'is required');
      return;
    }
    const items: unknown[] = Array.isArray(raw) ? raw : [raw];
    if (max !== 1 && !Array.isArray(raw)) {
      add(here, 'must be a list');
      return;
    }
    if (items.length < min) add(here, `needs at least ${String(min)} occurrence(s)`);
    if (max !== -1 && items.length > max) add(here, `allows at most ${String(max)} occurrence(s)`);
    items.forEach((item, index) => {
      const itemPath = max === 1 ? here : `${here}[${String(index)}]`;
      if (type in COMPLEX_TYPES) {
        walk(type, item, itemPath);
        return;
      }
      const lexical = toLexical(type, item);
      if (lexical === undefined) {
        add(itemPath, 'expected a text or number value');
        return;
      }
      const problem = checkSimple(type, lexical, version);
      if (problem) add(itemPath, problem);
    });
  };

  const checkComplex = (def: ComplexDef, value: Record<string, unknown>, path: string): void => {
    const known = new Set<string>(def.attributes.map(([name]) => name));
    for (const [name, use, type] of def.attributes) {
      const attr = value[name];
      const here = path === '' ? name : `${path}.${name}`;
      if (attr === undefined) {
        if (use === 'required') add(here, 'is required');
      } else if (typeof attr !== 'string') {
        add(here, 'expected a text value');
      } else {
        const problem = checkSimple(type, attr, version);
        if (problem) add(here, problem);
      }
    }
    for (const child of def.children) {
      if (isChoice(child)) {
        const present = child.choice.map((option) =>
          option.filter(([name]) => value[name] !== undefined),
        );
        const complete = child.choice.filter(
          (option, index) => option.length === present[index]?.length,
        );
        const used = present.filter((option) => option.length > 0).length;
        const labels = child.choice.map((option) => option.map(([name]) => name).join(' + '));
        for (const option of child.choice) for (const [name] of option) known.add(name);
        if (used !== 1 || complete.length !== 1) {
          add(path, `exactly one of these must be given: ${labels.join(' or ')}`);
        } else {
          for (const element of complete[0] ?? []) checkElement(element, value, path);
        }
      } else {
        known.add(child[0]);
        checkElement(child, value, path);
      }
    }
    for (const key of Object.keys(value)) {
      if (!known.has(key)) add(path === '' ? key : `${path}.${key}`, 'is not part of the schema');
    }
  };

  walk(ROOT_TYPE, invoice, '');
  return issues;
}

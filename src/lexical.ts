import type { SchemaVersion, SimpleDef } from './generated/schema.js';
import { SIMPLE_TYPES } from './generated/schema.js';

/** Characters that cannot appear in an XML 1.0 document, even escaped. */
// eslint-disable-next-line no-control-regex
const INVALID_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})(Z|[+-]\d{2}:\d{2})?$/;
const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** The schema definition of a named simple type, or of a built-in `xs:` type. */
export function simpleDef(type: string): SimpleDef | undefined {
  if (type.startsWith('xs:')) {
    return { base: type.slice(3) as SimpleDef['base'] };
  }
  return SIMPLE_TYPES[type];
}

/**
 * Removes the zeros at the end of a plain decimal, and the point if nothing is left after
 * it. Text in exponent form is returned as is, because its zeros are part of the exponent.
 */
function stripTrailingZeros(text: string): string {
  if (!text.includes('.') || /e/i.test(text)) return text;
  let end = text.length;
  while (end > 0 && text.charAt(end - 1) === '0') end -= 1;
  if (text.charAt(end - 1) === '.') end -= 1;
  return text.slice(0, end);
}

/**
 * Turns a JavaScript value into the text that will appear in the XML, or `undefined` when
 * the value cannot be a scalar. A number gets the decimals the schema requires, so `10`
 * becomes `10.00` for an amount and `22` becomes `22.00` for a rate. A string is kept as is.
 */
export function toLexical(type: string, value: unknown): string | undefined {
  let text: string;
  if (typeof value === 'string') text = value;
  else if (typeof value === 'number') {
    if (!Number.isFinite(value)) return undefined;
    text = Number.isInteger(value) ? value.toFixed(0) : String(value);
    if (/e/i.test(text)) text = stripTrailingZeros(value.toFixed(12));
  } else return undefined;

  const def = simpleDef(type);
  // Numbers get the decimals the schema requires; text is written exactly as given.
  if (typeof value === 'number' && def?.decimals && /^-?\d+(\.\d+)?$/.test(text)) {
    const [whole = '', fraction = ''] = text.split('.');
    const missing = def.decimals[0] - fraction.length;
    if (missing > 0) text = `${whole}.${fraction}${'0'.repeat(missing)}`;
  }
  return text;
}

function normalize(def: SimpleDef, text: string): string {
  if (def.base === 'token')
    return text
      .replace(/[\t\n\r]/g, ' ')
      .replace(/ +/g, ' ')
      .trim();
  if (def.base === 'normalizedString') return text.replace(/[\t\n\r]/g, ' ');
  if (def.base === 'string') return text;
  return text
    .replace(/[\t\n\r]/g, ' ')
    .replace(/ +/g, ' ')
    .trim();
}

function isRealDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/**
 * Checks a lexical value against a simple type, the way an XSD validator would. Returns a
 * message describing the first violation, or `undefined` when the value is valid.
 */
export function checkSimple(
  type: string,
  rawText: string,
  version: SchemaVersion,
): string | undefined {
  const def = simpleDef(type);
  if (!def) return `unknown type ${type}`;
  if (INVALID_XML_CHARS.test(rawText)) return 'contains characters that XML cannot represent';
  const text = normalize(def, rawText);

  switch (def.base) {
    case 'date': {
      const m = DATE.exec(text);
      if (!m || !isRealDate(Number(m[1]), Number(m[2]), Number(m[3]))) {
        return 'not a valid date (expected YYYY-MM-DD)';
      }
      if (typeof def.minInclusive === 'string' && text.slice(0, 10) < def.minInclusive) {
        return `date must not be earlier than ${def.minInclusive}`;
      }
      return undefined;
    }
    case 'dateTime': {
      const m = DATE_TIME.exec(text);
      if (
        !m ||
        !isRealDate(Number(m[1]), Number(m[2]), Number(m[3])) ||
        Number(m[4]) > 23 ||
        Number(m[5]) > 59 ||
        Number(m[6]) > 59
      ) {
        return 'not a valid date and time (expected YYYY-MM-DDThh:mm:ss)';
      }
      return undefined;
    }
    case 'base64Binary': {
      const compact = text.replace(/\s+/g, '');
      return BASE64.test(compact) && compact.length % 4 === 0 ? undefined : 'not valid base64';
    }
    case 'integer': {
      if (!/^[+-]?\d+$/.test(text)) return 'not an integer';
      const n = Number(text);
      if (typeof def.minInclusive === 'number' && n < def.minInclusive) {
        return `must be at least ${String(def.minInclusive)}`;
      }
      if (typeof def.maxInclusive === 'number' && n > def.maxInclusive) {
        return `must be at most ${String(def.maxInclusive)}`;
      }
      return undefined;
    }
    case 'decimal': {
      if (def.pattern && !new RegExp(`^(?:${def.pattern})$`).test(text)) {
        return def.decimals
          ? `must have ${decimalsLabel(def.decimals)} decimals, a '.' separator and no more than the digits allowed`
          : 'does not match the required format';
      }
      if (!/^[+-]?\d+(\.\d+)?$/.test(text)) return 'not a decimal number';
      if (typeof def.maxInclusive === 'number' && Number(text) > def.maxInclusive) {
        return `must be at most ${String(def.maxInclusive)}`;
      }
      return undefined;
    }
    default:
      return checkString(def, text, version);
  }
}

function decimalsLabel([min, max]: readonly [number, number]): string {
  return min === max ? String(min) : `${String(min)} to ${String(max)}`;
}

function checkString(def: SimpleDef, text: string, version: SchemaVersion): string | undefined {
  // eslint-disable-next-line @typescript-eslint/no-misused-spread -- the XSD counts code points, not UTF-16 units
  const length = [...text].length;
  if (def.length !== undefined && length !== def.length) {
    return `must be exactly ${String(def.length)} characters long`;
  }
  if (def.minLength !== undefined && length < def.minLength) {
    return `must be at least ${String(def.minLength)} characters long`;
  }
  if (def.maxLength !== undefined && length > def.maxLength) {
    return `must be at most ${String(def.maxLength)} characters long`;
  }
  if (def.pattern && !new RegExp(`^(?:${def.pattern})$`).test(text)) {
    return 'does not match the required format';
  }
  if (def.enum) {
    const entry = def.enum.find((candidate) => candidate[0] === text);
    if (!entry) return `must be one of ${def.enum.map((candidate) => candidate[0]).join(', ')}`;
    if (entry[1] !== undefined && version < entry[1]) {
      return `${text} exists only from schema version ${entry[1]}`;
    }
  }
  return undefined;
}

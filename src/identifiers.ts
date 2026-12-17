import { validatePartitaIva } from '@poligold/eu-identifiers';

const ODD: Readonly<Record<string, number>> = {
  '0': 1,
  '1': 0,
  '2': 5,
  '3': 7,
  '4': 9,
  '5': 13,
  '6': 15,
  '7': 17,
  '8': 19,
  '9': 21,
  A: 1,
  B: 0,
  C: 5,
  D: 7,
  E: 9,
  F: 13,
  G: 15,
  H: 17,
  I: 19,
  J: 21,
  K: 2,
  L: 4,
  M: 18,
  N: 20,
  O: 11,
  P: 3,
  Q: 6,
  R: 8,
  S: 12,
  T: 14,
  U: 16,
  V: 10,
  W: 22,
  X: 25,
  Y: 24,
  Z: 23,
};

/** Value of a character in an even position: digits count as themselves, A is 0, B is 1... */
function evenValue(char: string): number {
  return /\d/.test(char) ? Number(char) : char.charCodeAt(0) - 65;
}

/**
 * Checks the control character of a 16-character Italian codice fiscale. Letters that
 * replace digits for homonyms (omocodia) are handled by the same table.
 */
export function isValidPersonalCodiceFiscale(value: string): boolean {
  if (!/^[A-Z0-9]{16}$/.test(value)) return false;
  let sum = 0;
  for (let index = 0; index < 15; index++) {
    const char = value.charAt(index);
    sum += index % 2 === 0 ? (ODD[char] ?? 0) : evenValue(char);
  }
  return String.fromCharCode(65 + (sum % 26)) === value.charAt(15);
}

/**
 * An Italian codice fiscale: 16 characters for a person, or 11 digits (a Partita IVA
 * number) for a company.
 */
export function isValidCodiceFiscale(value: string): boolean {
  if (/^\d{11}$/.test(value)) return validatePartitaIva(value).valid;
  return isValidPersonalCodiceFiscale(value);
}

/** An Italian Partita IVA: 11 digits with a correct control digit. */
export function isValidItalianVat(value: string): boolean {
  return /^\d{11}$/.test(value) && validatePartitaIva(value).valid;
}

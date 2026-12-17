import { describe, expect, it } from 'vitest';
import type { SchemaVersion } from './generated/schema.js';
import { toXml } from './xml.js';
import { validateSchema } from './validate-schema.js';
import cases from '../test-fixtures/schema.json';

interface Case {
  invoice: unknown;
  valid: Record<SchemaVersion, boolean>;
  sha256?: string;
}

const fixtures = cases as Case[];
const VERSIONS: SchemaVersion[] = ['1.2.3', '1.2.4'];

async function sha256(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Differential test. Each fixture was run through libxml2 with the official Agenzia delle
 * Entrate XSD (scripts/generate-fixtures.py), which is the independent oracle: the verdict
 * of the TypeScript validator must be the same, for both schema versions, and the XML
 * writer must produce exactly the bytes of an independent serializer.
 */
describe('schema validation against the official XSD', () => {
  it('has a useful mix of valid and invalid cases', () => {
    const valid = fixtures.filter((c) => c.valid['1.2.4']).length;
    expect(fixtures.length).toBeGreaterThanOrEqual(600);
    expect(valid).toBeGreaterThan(100);
    expect(fixtures.length - valid).toBeGreaterThan(100);
  });

  for (const version of VERSIONS) {
    it(`agrees with libxml2 on every case (schema ${version})`, () => {
      const disagreements: string[] = [];
      fixtures.forEach((fixture, index) => {
        const issues = validateSchema(fixture.invoice, version);
        if ((issues.length === 0) !== fixture.valid[version]) {
          disagreements.push(
            `#${String(index)}: oracle says ${String(fixture.valid[version])}, got ${JSON.stringify(issues.slice(0, 2))}`,
          );
        }
      });
      expect(disagreements.slice(0, 5)).toEqual([]);
    });
  }

  it('writes the same XML as the independent serializer', async () => {
    const mismatches: number[] = [];
    for (const [index, fixture] of fixtures.entries()) {
      if (fixture.sha256 === undefined) continue;
      if ((await sha256(toXml(fixture.invoice))) !== fixture.sha256) mismatches.push(index);
    }
    expect(mismatches.slice(0, 10)).toEqual([]);
  });
});

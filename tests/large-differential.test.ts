import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { SchemaVersion } from '../src/generated/schema.js';
import { validateSchema } from '../src/validate-schema.js';
import { toXml } from '../src/xml.js';

interface Case {
  invoice: unknown;
  valid: Record<SchemaVersion, boolean>;
  sha256?: string;
}

const VERSIONS: SchemaVersion[] = ['1.2.3', '1.2.4'];

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Optional heavy run. Generate files (they are not committed) with
 * `python3 scripts/generate-fixtures.py --count 30000 --out test-fixtures/large-1.json`
 * and every case in them is compared with libxml2 and the official XSD, as in
 * `src/schema.fixtures.test.ts`. Without such files the suite is skipped.
 */
const directory = fileURLToPath(new URL('../test-fixtures/', import.meta.url));
const files = readdirSync(directory).filter((name) => /^large.*\.json$/.test(name));

describe.skipIf(files.length === 0)('large differential run', () => {
  it('agrees with libxml2 on every generated case', async () => {
    let checked = 0;
    const bad: string[] = [];
    for (const name of files) {
      const cases = JSON.parse(readFileSync(join(directory, name), 'utf8')) as Case[];
      for (const [index, fixture] of cases.entries()) {
        for (const version of VERSIONS) {
          if ((validateSchema(fixture.invoice, version).length === 0) !== fixture.valid[version]) {
            bad.push(`${name}#${String(index)}@${version}`);
          }
        }
        if (
          fixture.sha256 !== undefined &&
          (await sha256(toXml(fixture.invoice))) !== fixture.sha256
        ) {
          bad.push(`${name}#${String(index)} xml`);
        }
        checked++;
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
    expect(checked).toBeGreaterThan(0);
  }, 600_000);
});

import { describe, expect, it } from 'vitest';
import { completeInvoice, generateXml, parseXml, toXml, validateInvoice } from './index.js';
import { sampleDraft } from './test-data.js';

function parsed(xml: string) {
  const result = parseXml(xml);
  if (!result.ok) throw new Error(result.errors.map((e) => e.message).join('; '));
  return result;
}

describe('parseXml', () => {
  it('reads back what toXml wrote', () => {
    const invoice = completeInvoice(sampleDraft());
    const xml = toXml(invoice);
    const read = parsed(xml);
    expect(read.warnings).toEqual([]);
    expect(toXml(read.invoice)).toBe(xml);
    expect(validateInvoice(read.invoice).valid).toBe(true);
  });

  it('round-trips a compact file with no declaration', () => {
    const xml = toXml(completeInvoice(sampleDraft()), { indent: 0, declaration: false });
    expect(toXml(parsed(xml).invoice, { indent: 0, declaration: false })).toBe(xml);
  });

  it('keeps repeatable elements as lists and single ones as values', () => {
    const { invoice } = parsed(generateXmlOf());
    expect(Array.isArray(invoice.FatturaElettronicaBody)).toBe(true);
    expect(Array.isArray(invoice.FatturaElettronicaBody[0]?.DatiBeniServizi.DettaglioLinee)).toBe(
      true,
    );
    expect(invoice.FatturaElettronicaHeader.DatiTrasmissione.ProgressivoInvio).toBe('00001');
  });

  it('accepts any namespace prefix, or none', () => {
    const xml = generateXmlOf();
    const renamed = xml.replace(/<(\/?)p:/g, '<$1ns3:').replace('xmlns:p=', 'xmlns:ns3=');
    const bare = xml.replace(/<(\/?)p:/g, '<$1').replace(/ xmlns:p="[^"]*"/, '');
    expect(parsed(renamed).invoice).toEqual(parsed(xml).invoice);
    expect(parsed(bare).invoice).toEqual(parsed(xml).invoice);
  });

  it('keeps the root attributes', () => {
    const xml = generateXmlOf().replace(
      'versione="FPR12"',
      'versione=\'FPR12\' SistemaEmittente="X"',
    );
    const { invoice } = parsed(xml);
    expect(invoice.versione).toBe('FPR12');
    expect(invoice.SistemaEmittente).toBe('X');
  });

  it('decodes entities, character references, CDATA and skips comments and instructions', () => {
    const xml = generateXmlOf().replace(
      '<Descrizione>Consulenza</Descrizione>',
      '<!-- c --><?pi x?><Descrizione>A &amp; B &lt;&#65;&#x42;&gt; &quot;&apos;<![CDATA[ <raw> & ]]></Descrizione>',
    );
    const line = parsed(xml).invoice.FatturaElettronicaBody[0]?.DatiBeniServizi.DettaglioLinee[0];
    expect(line?.Descrizione).toBe('A & B <AB> "\' <raw> & ');
  });

  it('reads an empty element as an empty value', () => {
    const xml = generateXmlOf().replace('<Descrizione>Consulenza</Descrizione>', '<Descrizione/>');
    const line = parsed(xml).invoice.FatturaElettronicaBody[0]?.DatiBeniServizi.DettaglioLinee[0];
    expect(line?.Descrizione).toBe('');
  });

  it('strips a byte order mark', () => {
    expect(parseXml(`\uFEFF${generateXmlOf()}`).ok).toBe(true);
  });

  it('ignores the signature silently and reports unknown elements', () => {
    const xml = generateXmlOf().replace(
      '</p:FatturaElettronica>',
      '<ds:Signature><ds:X/></ds:Signature><Extra/></p:FatturaElettronica>',
    );
    const read = parsed(xml);
    expect(read.warnings.map((w) => w.path)).toEqual(['Extra']);
  });

  it('warns about repeated single elements, stray text and nested elements in values', () => {
    const xml = generateXmlOf()
      .replace('<Numero>1</Numero>', '<Numero>1</Numero><Numero>2</Numero>')
      .replace('<DatiGenerali>', '<DatiGenerali>stray')
      .replace('<Divisa>EUR</Divisa>', '<Divisa>E<b/>UR</Divisa>');
    const read = parsed(xml);
    const messages = read.warnings.map((w) => w.message).join('|');
    expect(messages).toContain('more than once');
    expect(messages).toContain('text between elements');
    expect(messages).toContain('elements inside a plain value');
    expect(read.invoice.FatturaElettronicaBody[0]?.DatiGenerali.DatiGeneraliDocumento.Numero).toBe(
      '1',
    );
  });

  it('flags an invalid invoice only when validated, not when read', () => {
    const xml = generateXmlOf().replace('<Divisa>EUR</Divisa>', '<Divisa>EURO</Divisa>');
    const read = parsed(xml);
    expect(validateInvoice(read.invoice).valid).toBe(false);
  });

  describe('refuses', () => {
    const cases: [string, string, string][] = [
      ['an empty file', '', 'no root element'],
      ['text before the root', 'hello', 'text outside'],
      ['a DOCTYPE', '<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><a/>', 'DOCTYPE'],
      ['a wrong root', '<a/>', 'root element must be FatturaElettronica'],
      ['a prefixed wrong root', '<p:Other/>', 'root element must be'],
      ['two roots', '<FatturaElettronica/><FatturaElettronica/>', 'more than one root'],
      ['a mismatched tag', '<FatturaElettronica></x>', 'does not close'],
      ['a stray closing tag', '</a>', 'does not close anything'],
      ['an unclosed element', '<FatturaElettronica>', 'is not closed'],
      ['an unterminated comment', '<!-- x', 'unterminated comment'],
      ['an unterminated attribute', '<a b="x', 'unterminated value'],
      ['an unquoted attribute', '<a b=x/>', 'must be quoted'],
      ['an attribute without value', '<a b/>', 'has no value'],
      ['a repeated attribute', '<a b="1" b="2"/>', 'is repeated'],
      ['attributes with no space', '<a b="1"c="2"/>', 'expected a space'],
      ['a < in an attribute', '<a b="<"/>', "contains '<'"],
      ['a bad name', '<1/>', 'expected a name'],
      ['a missing >', '<a b="1"/ ', 'expected >'],
      ['a missing > in a closing tag', '<a></a x', 'expected >'],
      ['an unknown entity', '<FatturaElettronica>&nope;</FatturaElettronica>', 'unknown entity'],
      [
        'an invalid character reference',
        '<FatturaElettronica>&#0;</FatturaElettronica>',
        'invalid character',
      ],
      ['CDATA outside the root', '<![CDATA[x]]>', 'CDATA outside'],
      ['a stray ]]>', '<FatturaElettronica>]]></FatturaElettronica>', "']]>'"],
      ['an unterminated instruction', '<?x', 'unterminated processing'],
    ];
    it.each(cases)('%s', (_label, xml, message) => {
      const result = parseXml(xml);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors[0]?.message).toContain(message);
    });

    it('reports the line and column', () => {
      const result = parseXml('<FatturaElettronica>\n  <a>\n</b>');
      expect(!result.ok && result.errors[0]?.message).toContain('line 3');
    });

    it('a file that is nested too deeply', () => {
      const deep = '<a>'.repeat(10);
      const result = parseXml(deep, { maxDepth: 5 });
      expect(!result.ok && result.errors[0]?.message).toContain('more than 5 levels');
      expect(parseXml(`<a>${'<b>'.repeat(70)}`).ok).toBe(false);
    });
  });
});

function generateXmlOf(): string {
  const result = generateXml(completeInvoice(sampleDraft()));
  if (!result.valid) throw new Error('sample invoice is invalid');
  return result.xml;
}

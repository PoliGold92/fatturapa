#!/usr/bin/env python3
"""Generate differential-test fixtures for the schema validator and the XML writer.

The Agenzia delle Entrate XSD, run through libxml2 (via lxml), is the independent oracle:
it never shares code with the TypeScript implementation. For every case this script

  1. builds a random invoice (as a JSON-like object) by walking the XSD,
  2. sometimes damages it (wrong values, missing or extra elements, repeated elements),
  3. writes it to XML with its own small serializer,
  4. asks libxml2 whether the XML is valid for schema 1.2.3 and for 1.2.4,
  5. stores the object, both verdicts, and for valid cases the SHA-256 of the XML.

The tests then check that the TypeScript validator agrees on every verdict and that the
TypeScript XML writer produces the same bytes.

Usage: python3 scripts/generate-fixtures.py [--count N] [--seed S] [--out FILE]
"""
import argparse
import base64
import copy
import hashlib
import json
import random
import re
import string
import sys
import tempfile
from pathlib import Path

from lxml import etree

ROOT = Path(__file__).resolve().parent.parent
SCHEMAS = ROOT / 'reference' / 'schemas'
XS = 'http://www.w3.org/2001/XMLSchema'
NS = {'xs': XS}
TARGET = 'http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2'

DSIG_STUB = '''<?xml version="1.0"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"
  xmlns:ds="http://www.w3.org/2000/09/xmldsig#"
  targetNamespace="http://www.w3.org/2000/09/xmldsig#" elementFormDefault="qualified">
  <xs:element name="Signature" type="xs:anyType"/>
</xs:schema>
'''


def compile_schema(path, tmp):
    """Load an XSD, pointing the (network) xmldsig import at a local stub."""
    stub = Path(tmp) / 'xmldsig-stub.xsd'
    stub.write_text(DSIG_STUB)
    text = path.read_text(encoding='utf-8-sig')
    text = re.sub(r'schemaLocation="[^"]*xmldsig[^"]*"', 'schemaLocation="%s"' % stub.as_uri(), text)
    return etree.XMLSchema(etree.fromstring(text.encode('utf-8')))


class Model:
    """The XSD as the generator sees it."""

    def __init__(self, path):
        r = etree.parse(str(path)).getroot()
        self.simple = {s.get('name'): s for s in r.findall('xs:simpleType', NS)}
        self.complex = {c.get('name'): c for c in r.findall('xs:complexType', NS)}
        self.root = r.find('xs:element', NS)

    def facets(self, name):
        rs = self.simple[name].find('xs:restriction', NS)
        out = {'base': rs.get('base')}
        enums = []
        for f in rs:
            if not isinstance(f.tag, str):
                continue
            k = etree.QName(f).localname
            if k == 'enumeration':
                enums.append(f.get('value'))
            else:
                out[k] = f.get('value')
        if enums:
            out['enum'] = enums
        return out

    def children(self, ctype):
        """Yield ('el', name, type, min, max) or ('choice', [[...], [...]])."""
        out = []
        for item in self.complex[ctype].find('xs:sequence', NS):
            if not isinstance(item.tag, str):
                continue
            tag = etree.QName(item).localname
            if tag == 'element' and item.get('name'):
                mx = item.get('maxOccurs', '1')
                out.append(('el', item.get('name'), item.get('type'), int(item.get('minOccurs', '1')),
                            None if mx == 'unbounded' else int(mx)))
            elif tag == 'choice':
                opts = []
                for sub in item:
                    if isinstance(sub.tag, str):
                        opts.append([(x.get('name'), x.get('type')) for x in sub if isinstance(x.tag, str)])
                out.append(('choice', opts))
        return out

    def attributes(self, ctype):
        return [(a.get('name'), a.get('use', 'optional')) for a in self.complex[ctype].findall('xs:attribute', NS)]


LATIN = string.ascii_letters + string.digits + ' .,-/&<>"\'()'
LATIN_EXT = LATIN + 'àèéìòùÀÈÉÌÒÙçñ'
ALNUM_UP = string.ascii_uppercase + string.digits


class Gen:
    def __init__(self, model, rnd):
        self.m, self.r = model, rnd

    def text(self, n_min, n_max, alphabet):
        n = self.r.randint(n_min, min(n_max, n_min + 12))
        return ''.join(self.r.choice(alphabet) for _ in range(n)).strip() or 'a' * n_min

    def date(self, lo=1970):
        return '%04d-%02d-%02d' % (self.r.randint(max(lo, 1970), 2030), self.r.randint(1, 12), self.r.randint(1, 28))

    def simple_value(self, type_name):
        r = self.r
        if type_name.startswith('xs:'):
            b = type_name[3:]
            if b == 'date':
                return self.date()
            if b == 'dateTime':
                return self.date() + 'T%02d:%02d:%02d' % (r.randint(0, 23), r.randint(0, 59), r.randint(0, 59))
            if b == 'base64Binary':
                return base64.b64encode(bytes(r.randint(0, 255) for _ in range(r.randint(1, 30)))).decode()
            raise ValueError(type_name)
        f = self.m.facets(type_name)
        if 'enum' in f:
            return r.choice(f['enum'])
        base = f['base'][3:]
        pat = f.get('pattern', '')
        n = type_name
        if base == 'integer':
            return r.randint(int(f.get('minInclusive', 1)), int(f.get('maxInclusive', 999)))
        if base == 'date':
            return self.date(int(f['minInclusive'][:4]))
        if base == 'decimal':
            if n == 'RateType':
                return '%d.%02d' % (r.randint(0, 99), r.randint(0, 99))
            if n == 'PesoType':
                return '%d.%02d' % (r.randint(0, 9999), r.randint(0, 99))
            if n == 'QuantitaType':
                return '%d.%0*d' % (r.randint(0, 99999), (d := r.randint(2, 8)), r.randint(0, 10 ** d - 1))
            if n == 'Amount8DecimalType':
                return '%s%d.%0*d' % (r.choice(['', '-']), r.randint(0, 99999), (d := r.randint(2, 8)), r.randint(0, 10 ** d - 1))
            return '%s%d.%02d' % (r.choice(['', '-']), r.randint(0, 999999), r.randint(0, 99))
        simple = {
            'CodiceDestinatarioType': lambda: self.text(7, 7, ALNUM_UP).ljust(7, 'X')[:7] if r.random() < .7 else self.text(6, 6, ALNUM_UP).ljust(6, 'X')[:6],
            'CodiceType': lambda: self.text(1, 28, ALNUM_UP),
            'IBANType': lambda: 'IT%02d%s' % (r.randint(0, 99), ''.join(r.choice(ALNUM_UP) for _ in range(r.randint(11, 30)))),
            'BICType': lambda: ''.join(r.choice(string.ascii_uppercase) for _ in range(6)) + 'A' + 'B' + (self.text(3, 3, ALNUM_UP).ljust(3, 'X')[:3] if r.random() < .5 else ''),
            'CodiceFiscaleType': lambda: self.text(11, 16, ALNUM_UP).ljust(11, 'X'),
            'CodiceFiscalePFType': lambda: ''.join(r.choice(ALNUM_UP) for _ in range(16)),
            'CodEORIType': lambda: ''.join(r.choice(ALNUM_UP) for _ in range(r.randint(13, 17))),
            'ProvinciaType': lambda: ''.join(r.choice(string.ascii_uppercase) for _ in range(2)),
            'NazioneType': lambda: r.choice(['IT', 'IT', 'IT', 'FR', 'DE', 'ES']),
            'DivisaType': lambda: r.choice(['EUR', 'EUR', 'USD', 'GBP']),
            'TipoResaType': lambda: r.choice(['EXW', 'FOB', 'DAP']),
            'CAPType': lambda: '%05d' % r.randint(0, 99999),
            'ABIType': lambda: '%05d' % r.randint(0, 99999),
            'CABType': lambda: '%05d' % r.randint(0, 99999),
            'EmailType': lambda: 'user%d@example.it' % r.randint(1, 999),
            'EmailContattiType': lambda: 'user%d@example.it' % r.randint(1, 999),
            'TelFaxType': lambda: ''.join(r.choice(string.digits) for _ in range(r.randint(5, 12))),
            'String35LatinExtType': lambda: self.text(1, 35, LATIN_EXT),
        }
        if n in simple:
            return simple[n]()
        m = re.search(r'\{(\d+),(\d+)\}', pat)
        if m:
            lo, hi = int(m.group(1)), int(m.group(2))
            return self.text(lo, hi, LATIN_EXT if 'Latin-1' in pat else LATIN)
        raise ValueError('no generator for ' + type_name)

    def complex_value(self, ctype, optional_p=0.35):
        obj = {}
        for attr, use in self.m.attributes(ctype):
            if use == 'required' or self.r.random() < .3:
                obj[attr] = self.r.choice(['FPR12', 'FPA12']) if attr == 'versione' else self.r.choice(['CC', 'TZ'])
        for child in self.m.children(ctype):
            if child[0] == 'choice':
                for name, typ in self.r.choice(child[1]):
                    obj[name] = self.value(typ)
                continue
            _, name, typ, mn, mx = child
            if mn == 0 and self.r.random() > optional_p:
                continue
            count = 1 if mx == 1 else self.r.randint(max(mn, 1), 2 if mx is None else min(mx, 2))
            vals = [self.value(typ) for _ in range(count)]
            obj[name] = vals[0] if mx == 1 else vals
        return obj

    def value(self, typ):
        if typ in self.m.complex:
            return self.complex_value(typ)
        return self.simple_value(typ)


def to_xml(model, obj):
    """Independent serializer: elements in schema order, text as given."""
    def build(parent, ctype, o):
        for child in model.children(ctype):
            if child[0] == 'choice':
                names = [(n, t) for opt in child[1] for n, t in opt]
                for opt in child[1]:
                    if any(n in o for n, _ in opt):
                        emit(parent, opt, o)
                continue
            _, name, typ, _, _ = child
            if name in o:
                emit(parent, [(name, typ)], o)
        known = {n for c in model.children(ctype) for n in ([c[1]] if c[0] == 'el' else [n for opt in c[1] for n, _ in opt])}
        for k, v in o.items():
            if k not in known and k not in dict(model.attributes(ctype)):
                for item in (v if isinstance(v, list) else [v]):
                    etree.SubElement(parent, k).text = str(item)

    def emit(parent, pairs, o):
        for name, typ in pairs:
            if name not in o:
                continue
            vals = o[name] if isinstance(o[name], list) else [o[name]]
            for v in vals:
                el = etree.SubElement(parent, name)
                if typ in model.complex and isinstance(v, dict):
                    build(el, typ, v)
                else:
                    el.text = str(v)

    root = etree.Element('{%s}FatturaElettronica' % TARGET, nsmap={'p': TARGET, 'ds': 'http://www.w3.org/2000/09/xmldsig#', 'xsi': 'http://www.w3.org/2001/XMLSchema-instance'})
    rtype = model.root.get('type')
    for attr, _ in model.attributes(rtype):
        if attr in obj:
            root.set(attr, str(obj[attr]))
    build(root, rtype, obj)
    return root


def serialize_like_library(model, obj):
    """The bytes the TypeScript writer must produce: declaration, 2-space indent."""
    root = to_xml(model, obj)
    # Reorder root attributes: versione, [SistemaEmittente], xmlns:ds, xmlns:p, xmlns:xsi, schemaLocation.
    body = []

    def render(el, depth):
        tag = el.tag.split('}')[-1] if depth else 'p:' + el.tag.split('}')[-1]
        pad = '  ' * depth
        if len(el):
            body.append('%s<%s>\n' % (pad, tag))
            for c in el:
                render(c, depth + 1)
            body.append('%s</%s>\n' % (pad, tag))
        else:
            text = (el.text or '').replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;').replace("'", '&apos;')
            body.append('%s<%s>%s</%s>\n' % (pad, tag, text, tag))

    versione = obj.get('versione') or ''
    attrs = ['versione="%s"' % versione]
    if 'SistemaEmittente' in obj:
        attrs.append('SistemaEmittente="%s"' % obj['SistemaEmittente'])
    attrs += ['xmlns:ds="http://www.w3.org/2000/09/xmldsig#"', 'xmlns:p="%s"' % TARGET,
              'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"',
              'xsi:schemaLocation="%s http://www.fatturapa.gov.it/export/fatturazione/sdi/fatturapa/v1.2/Schema_del_file_xml_FatturaPA_versione_1.2.xsd"' % TARGET]
    out = ['<?xml version="1.0" encoding="UTF-8"?>\n', '<p:FatturaElettronica %s>\n' % ' '.join(attrs)]
    for c in root:
        render(c, 1)
    out += body + ['</p:FatturaElettronica>\n']
    return ''.join(out)


BAD_VALUES = ['', ' ', 'x', 'X' * 300, '-1', '0', '1.5', '12.345', '1234567890123.00', '2020-13-45', '1969-12-31',
              'ZZ', 'zz', 'EUR1', '0000', 'TD99', 'RF99', '999999', '100.01', '-0.00', '1e5', 'a\tb', 'é', '€', '\u00ff', '\u0100',
              'a@b', ' 12', '12 ', 'A' * 61, 'N9', 'SI', 'S', 'IT', 'it']


def leaves(obj, path=()):
    if isinstance(obj, dict):
        for k, v in obj.items():
            yield from leaves(v, path + (k,))
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            yield from leaves(v, path + (i,))
    else:
        yield path


def get(obj, path):
    for p in path:
        obj = obj[p]
    return obj


def mutate(obj, rnd, gen):
    obj = copy.deepcopy(obj)
    for _ in range(rnd.choice([1, 1, 1, 2, 3])):
        kind = rnd.choice(['value', 'value', 'value', 'delete', 'extra', 'duplicate', 'swap-choice'])
        paths = list(leaves(obj))
        if not paths:
            break
        path = rnd.choice(paths)
        parent = get(obj, path[:-1]) if len(path) > 1 else obj
        key = path[-1]
        if kind == 'value':
            parent[key] = rnd.choice(BAD_VALUES)
        elif kind == 'delete' and isinstance(parent, dict):
            parent.pop(key, None)
        elif kind == 'delete' and isinstance(parent, list) and len(parent) > 1:
            parent.pop(key)
        elif kind == 'extra':
            holder = get(obj, path[:-1]) if len(path) > 1 else obj
            if isinstance(holder, dict):
                holder['Extra' + str(rnd.randint(1, 9))] = 'x'
        elif kind == 'duplicate':
            holder = get(obj, path[:-1]) if len(path) > 1 else obj
            if isinstance(holder, dict) and not isinstance(holder.get(key), list):
                holder[key] = [holder[key], holder[key]]
        elif kind == 'swap-choice':
            def anag(o):
                if isinstance(o, dict):
                    if 'Denominazione' in o or 'Nome' in o:
                        return o
                    for v in o.values():
                        r = anag(v)
                        if r:
                            return r
                elif isinstance(o, list):
                    for v in o:
                        r = anag(v)
                        if r:
                            return r
            a = anag(obj)
            if a is not None:
                mode = rnd.choice(['both', 'none', 'partial'])
                if mode == 'both':
                    a.update({'Denominazione': 'X', 'Nome': 'A', 'Cognome': 'B'})
                elif mode == 'none':
                    for k in ('Denominazione', 'Nome', 'Cognome'):
                        a.pop(k, None)
                else:
                    a.pop('Cognome', None)
                    a.pop('Denominazione', None)
                    a['Nome'] = 'A'
    return obj


def strict_base64(obj):
    """True when every attachment is base64 in the strict sense of the XSD specification."""
    import re
    for a in (obj['FatturaElettronicaBody'][0].get('Allegati') or []):
        text = a.get('Attachment') if isinstance(a, dict) else None
        if isinstance(text, str):
            compact = re.sub(r'[ \t\r\n]', '', text)
            if not re.fullmatch(r'[A-Za-z0-9+/]*={0,2}', compact) or len(compact) % 4:
                return False
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--count', type=int, default=600)
    ap.add_argument('--seed', type=int, default=20261217)
    ap.add_argument('--out', default=str(ROOT / 'test-fixtures' / 'schema.json'))
    ap.add_argument('--valid-share', type=float, default=0.4)
    args = ap.parse_args()
    rnd = random.Random(args.seed)
    model = Model(SCHEMAS / 'FPA12_v1.2.4.xsd')
    gen = Gen(model, rnd)
    with tempfile.TemporaryDirectory() as tmp:
        schemas = {'1.2.3': compile_schema(SCHEMAS / 'FPA12_v1.2.3.xsd', tmp),
                   '1.2.4': compile_schema(SCHEMAS / 'FPA12_v1.2.4.xsd', tmp)}
        cases, stats = [], {'valid': 0, 'invalid': 0}
        while len(cases) < args.count:
            base = gen.complex_value(model.root.get('type'), optional_p=rnd.choice([0.05, 0.2, 0.5]))
            base['versione'] = base['FatturaElettronicaHeader']['DatiTrasmissione']['FormatoTrasmissione']
            # keep the document small: one body, at most two lines
            base['FatturaElettronicaBody'] = base['FatturaElettronicaBody'][:1]
            obj = base if rnd.random() < args.valid_share else mutate(base, rnd, gen)
            xml_root = to_xml(model, obj)
            verdict = {v: s.validate(xml_root) for v, s in schemas.items()}
            if any(verdict.values()) and not strict_base64(obj):
                continue  # libxml2 is lax about base64Binary: do not use it as the oracle there
            case = {'invoice': obj, 'valid': verdict}
            if verdict['1.2.4'] or verdict['1.2.3']:
                text = serialize_like_library(model, obj)
                case['sha256'] = hashlib.sha256(text.encode('utf-8')).hexdigest()
                stats['valid'] += 1
            else:
                stats['invalid'] += 1
            cases.append(case)
    Path(args.out).write_text(json.dumps(cases, ensure_ascii=False, separators=(',', ':')))
    print('wrote', args.out, len(cases), 'cases', stats, file=sys.stderr)


if __name__ == '__main__':
    main()

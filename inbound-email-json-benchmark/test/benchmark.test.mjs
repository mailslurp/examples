import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { scoreField, KINDS } from '../src/lib/scoring.mjs';
import { parseDate, parseAmount, detectCurrency } from '../src/lib/values.mjs';
import { CORPUS_DIR, TYPES, loadManifest, loadSchema, schemaValidator, ROOT } from '../src/lib/types.mjs';

test('scorer normalises names, identifiers, dates and amounts', () => {
  assert.equal(scoreField('name', 'Larchmont Print Co.', 'larchmont print co'), 'correct');
  assert.equal(scoreField('name', 'Bluegum Facilities Pty Ltd', 'Bluegum Facilities'), 'correct');
  assert.equal(scoreField('name', 'Orbit Bikes', 'Orbit'), 'name_variant');
  assert.equal(scoreField('name', 'Fernwood Outdoor', 'FW'), 'wrong_value');
  assert.equal(scoreField('id', 'PO-7731', 'po 7731'), 'correct');
  assert.equal(scoreField('id', 'HP 4402 9917 03', 'HP44029917 03'), 'correct');
  assert.equal(scoreField('date', '2026-03-14', '2026-03-14'), 'correct');
  assert.equal(scoreField('date', '2026-03-14', '14/03/2026'), 'wrong_format');
  assert.equal(scoreField('amount', 1234.56, 1234.561), 'correct');
  assert.equal(scoreField('amount', 1250, 3890), 'wrong_value');
  assert.equal(scoreField('amount', 1250, '1,250.00'), 'correct');
  assert.equal(scoreField('percent', 95.6, 95.62), 'correct');
  assert.equal(scoreField('int', 4, 4), 'correct');
  assert.equal(scoreField('enum', 'apple_pay', 'Apple_Pay'), 'correct');
});

test('scorer separates missing values from invented ones', () => {
  assert.equal(scoreField('amount', null, null), 'correct');
  assert.equal(scoreField('amount', null, ''), 'correct');
  assert.equal(scoreField('amount', null, 40), 'invented');
  assert.equal(scoreField('amount', 220, null), 'missing');
});

test('baseline value parsers read common formats', () => {
  assert.equal(parseDate('March 14, 2026'), '2026-03-14');
  assert.equal(parseDate('14 March 2026'), '2026-03-14');
  assert.equal(parseDate('03.03.2026'), '2026-03-03');
  assert.equal(parseDate('2026/03/18'), '2026-03-18');
  assert.equal(parseAmount('Total TTC  1 234,56 €'), 1234.56);
  assert.equal(parseAmount('Gesamtbetrag 2.915,50 EUR'), 2915.5);
  assert.equal(parseAmount('Total  $1,250.00'), 1250);
  assert.equal(parseAmount('VAT 20%  £236.00'), 236);
  assert.equal(detectCurrency('NZ$84.50'), 'NZD');
  assert.equal(detectCurrency('¥128,700'), 'JPY');
});

test('every expected JSON file matches its schema', () => {
  const manifest = loadManifest();
  assert.equal(manifest.length, 60);
  for (const type of TYPES) assert.equal(manifest.filter((m) => m.type === type).length, 10, type);
  for (const m of manifest) {
    const expected = JSON.parse(readFileSync(join(CORPUS_DIR, m.type, m.id, 'expected.json'), 'utf8'));
    assert.equal(schemaValidator(m.type)(expected), null, m.id);
    assert.deepEqual(Object.keys(expected).sort(), Object.keys(KINDS[m.type]).sort(), m.id);
    assert.deepEqual(Object.keys(loadSchema(m.type).properties).sort(), Object.keys(KINDS[m.type]).sort(), m.type);
  }
});

test('the generator is deterministic', () => {
  const hashAll = () => {
    const h = createHash('sha256');
    for (const type of readdirSync(CORPUS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
      for (const id of readdirSync(join(CORPUS_DIR, type)).sort()) h.update(readFileSync(join(CORPUS_DIR, type, id, 'message.eml')));
    }
    return h.digest('hex');
  };
  const before = hashAll();
  execFileSync(process.execPath, [join(ROOT, 'src/generate.mjs')], { stdio: 'ignore' });
  assert.equal(hashAll(), before);
});

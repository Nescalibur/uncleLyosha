'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseLine,
  normalizeCode,
  confusableSkeleton,
  classifyRow,
  analyzeRows,
  buildComparableAttributes
} = require('../assets/app.js');

const known = new Map([
  ['B06BAAP', { source: 'Q19' }],
  ['C06BAAP', { source: 'Q19' }],
  ['M17BAB', { source: 'Q19' }],
  ['N21BAB', { source: 'Q19' }]
]);

const verifiedProduct = {
  id: 'sku-a100', sku: 'A-100', title: 'Проверенная позиция', published: true,
  verification: { identity: 'confirmed', source: 'supplier-label-2026-12' },
  attributes: { wire_diameter: { value: 0.9, unit: 'mm', compareKey: 'wire_diameter' } }
};
const unverifiedProduct = {
  id: 'sku-b200', sku: 'B-200', title: 'Требует проверки', published: true,
  verification: { identity: 'requires_review', source: null }
};
const duplicateProducts = [
  { id: 'd1', sku: 'D-1', published: true, verification: { identity: 'confirmed', source: 'label-A' } },
  { id: 'd2', sku: 'D-1', published: true, verification: { identity: 'confirmed', source: 'label-B' } }
];

test('parses tab-separated Excel rows and keeps text/comments', () => {
  const row = parseLine('B06BAAP\t24\tдля каркаса / партия 2', 7);
  assert.equal(row.lineNumber, 7);
  assert.equal(row.raw, 'B06BAAP\t24\tдля каркаса / партия 2');
  assert.equal(row.code, 'B06BAAP');
  assert.equal(row.quantity, 24);
  assert.equal(row.comment, 'для каркаса / партия 2');
});

test('supports semicolon, pipe, comma and x/х/× quantity markers', () => {
  assert.deepEqual(
    [
      parseLine('C06BAAP; 10;sample', 1),
      parseLine('M17BAB | 20 | note', 2),
      parseLine('SKU-C, 5, comment', 3),
      parseLine('N21BAB х 30 box', 4),
      parseLine('SKU-D × 8 bag', 5)
    ].map(({ code, quantity, comment }) => ({ code, quantity, comment })),
    [
      { code: 'C06BAAP', quantity: 10, comment: 'sample' },
      { code: 'M17BAB', quantity: 20, comment: 'note' },
      { code: 'SKU-C', quantity: 5, comment: 'comment' },
      { code: 'N21BAB', quantity: 30, comment: 'box' },
      { code: 'SKU-D', quantity: 8, comment: 'bag' }
    ]
  );
});

test('does not convert absent or invalid quantities into zero', () => {
  const noQuantity = parseLine('N21BAB', 1);
  const zero = parseLine('SKU-ZERO\t0', 2);
  const negative = parseLine('SKU-NEG -5', 3);
  const fractional = parseLine('SKU-FRAC 2,5', 4);
  assert.equal(noQuantity.quantity, null);
  assert.equal(noQuantity.quantityInvalid, false);
  for (const row of [zero, negative, fractional]) {
    assert.equal(row.quantity, null);
    assert.equal(row.quantityInvalid, true);
  }
});

test('normalizes whitespace and dash variants but preserves source code', () => {
  assert.equal(normalizeCode(' A—100 '), 'A-100');
  const row = parseLine('A—100 8', 1);
  assert.equal(row.raw, 'A—100 8');
  assert.equal(row.code, 'A—100');
});

test('only a verified identity with a source is classified as exact', () => {
  const exact = parseLine('A-100', 1);
  const review = parseLine('B-200', 2);
  classifyRow(exact, [verifiedProduct], known);
  classifyRow(review, [unverifiedProduct], known);
  assert.equal(exact.baseStatus, 'exact');
  assert.equal(exact.productId, 'sku-a100');
  assert.equal(review.baseStatus, 'review');
  assert.notEqual(review.baseStatus, 'exact');
});

test('known identifiers from Q19 require verification, not false exact match', () => {
  const row = parseLine('B06BAAP 50', 1);
  classifyRow(row, [], known);
  assert.equal(row.baseStatus, 'review');
  assert.match(row.statusText, /не проверена/i);
});

test('Latin/Cyrillic lookalikes are flagged for review and not substituted', () => {
  const source = 'В06ВААР';
  const row = parseLine(source, 1);
  classifyRow(row, [], known);
  assert.equal(confusableSkeleton(source), 'B06BAAP');
  assert.equal(row.baseStatus, 'review');
  assert.equal(row.code, source);
});

test('ambiguous duplicate SKU matches require review', () => {
  const row = parseLine('D-1 4', 1);
  classifyRow(row, duplicateProducts, known);
  assert.equal(row.baseStatus, 'review');
  assert.match(row.statusText, /Несколько карточек/);
});

test('analyzes 24 source rows without losing unknowns, duplicates or line order', () => {
  const rawLines = [
    'A-100\t12\tfirst order',
    'A-100; 4;repeat',
    'B06BAAP\t24\tfrom questionnaire',
    'C06BAAP 100',
    'M17BAB x 20 batch',
    'N21BAB',
    'UNKNOWN-900',
    'B-200\t7',
    'D-1\t1',
    'В06ВААР\t5',
    'A—100 8',
    'PINS-10 | 50 | white',
    'PINS-10; 2; second line',
    'LONG-CODE-001',
    'FASTENER-A 0',
    'FASTENER-B -5',
    'FASTENER-C 2,5',
    'EXTRA-01\t10\tcomment\twith tabs',
    'NO-QTY',
    'M17BAB\t12\tsecond batch',
    ' B06BAAP \t3\ttrimmed fields ',
    '',
    'SKU-C, 5, comma delimited',
    'A-100\t2\tthird order'
  ];
  const rows = rawLines.map((line, index) => parseLine(line, index + 1)).filter(Boolean);
  const products = [verifiedProduct, unverifiedProduct, ...duplicateProducts];
  const summary = analyzeRows(rows, products, known);

  assert.equal(rows.length, 23); // One empty source line is not a request row.
  assert.equal(summary.total, 23);
  assert.equal(rows[0].raw, rawLines[0]);
  assert.equal(rows[0].lineNumber, 1);
  assert.equal(rows[20].raw, rawLines[20]);
  assert.equal(rows.find((row) => row.code === 'UNKNOWN-900').baseStatus, 'unknown');
  assert.equal(rows.find((row) => row.code === 'B06BAAP').baseStatus, 'review');
  assert.equal(rows.find((row) => row.code === 'A—100').baseStatus, 'exact');
  assert.equal(rows.find((row) => row.code === 'В06ВААР').baseStatus, 'review');
  assert.equal(rows.find((row) => row.code === 'FASTENER-A').quantityInvalid, true);
  assert.ok(rows.filter((row) => row.duplicate).length >= 5);
  assert.equal(rows.filter((row) => row.lineNumber === 22).length, 0); // Blank line was skipped, next original row remains line 23.
  assert.ok(rows.some((row) => row.lineNumber === 23 && row.raw === rawLines[22]));
});


test('comparison includes only common attributes with identical units', () => {
  const left = {
    attributes: {
      diameter: { value: 0.9, unit: 'mm', compareKey: 'wire_diameter', label: 'Диаметр проволоки' },
      leg: { value: 12, unit: 'mm', compareKey: 'leg_length', label: 'Длина ножки' },
      finish: { value: 'цинк', unit: '', compareKey: 'finish', label: 'Покрытие' }
    }
  };
  const right = {
    attributes: {
      wire: { value: 1.0, unit: 'mm', compareKey: 'wire_diameter', label: 'Сечение' },
      length: { value: 15, unit: 'mm', compareKey: 'leg_length', label: 'Длина' },
      finish: { value: 'без покрытия', unit: '', compareKey: 'finish', label: 'Покрытие' },
      pack: { value: 5000, unit: 'pcs', compareKey: 'pack_qty' }
    }
  };
  const rows = buildComparableAttributes([left, right]);
  assert.deepEqual(rows.map((row) => row.key), ['wire_diameter', 'leg_length', 'finish']);
  assert.equal(rows[0].label, 'Диаметр проволоки');
  assert.deepEqual(rows[1].values.map((entry) => entry.value), [12, 15]);
  assert.equal(rows.some((row) => row.key === 'pack_qty'), false);
});

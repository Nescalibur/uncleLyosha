'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const parser = require('../assets/parser.js');

const ids = [
  { code: 'B06BAAP', classification: 'обивочная скоба' },
  { code: 'C06BAAP', classification: 'обивочная скоба' },
  { code: 'M17BAB', classification: 'каркасная скоба' },
  { code: 'N21BAB', classification: 'каркасная скоба' }
];

test('парсит артикул и количество через пробел', () => {
  const row = parser.parseLines(['B06BAAP 1200'], ids)[0];
  assert.equal(row.code, 'B06BAAP');
  assert.equal(row.quantity, 1200);
  assert.equal(row.status, 'known_unverified');
});

test('парсит табуляцию из Excel', () => {
  const row = parser.parseLines(['C06BAAP\t500'], ids)[0];
  assert.equal(row.code, 'C06BAAP');
  assert.equal(row.quantity, 500);
});

test('парсит точку с запятой и комментарий', () => {
  const row = parser.parseLines(['M17BAB;250;проверить покрытие'], ids)[0];
  assert.equal(row.quantity, 250);
  assert.equal(row.comment, 'проверить покрытие');
});

test('парсит CSV через запятую, если количество целое', () => {
  const row = parser.parseLines(['N21BAB,300'], ids)[0];
  assert.equal(row.quantity, 300);
});

test('десятичная запятая не превращается в целое количество', () => {
  for (const value of ['B06BAAP 2,5', 'B06BAAP,2,5', 'B06BAAP;2,5']) {
    const row = parser.parseLines([value], ids)[0];
    assert.equal(row.quantity, '');
    assert.equal(row.status, 'quantity_invalid');
  }
});

test('повторяющиеся коды помечаются, но не удаляются', () => {
  const rows = parser.parseLines(['B06BAAP 100', 'B06BAAP 200', 'B06BAAP 300'], ids);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map(row => row.duplicate), [false, true, true]);
});

test('неизвестный код остаётся в запросе', () => {
  const row = parser.parseLines(['ZX-UNKNOWN 12'], ids)[0];
  assert.equal(row.code, 'ZX-UNKNOWN');
  assert.equal(row.quantity, 12);
  assert.equal(row.status, 'unknown');
});

test('не конвертирует похожие кириллические символы в латиницу', () => {
  const row = parser.parseLines(['В06ВААР 20'], ids)[0];
  assert.equal(row.status, 'confusable');
  assert.equal(row.code, 'В06ВААР');
});

test('нулевое количество требует проверки', () => {
  const row = parser.parseLines(['B06BAAP 0'], ids)[0];
  assert.equal(row.status, 'quantity_invalid');
});

test('исходная строка сохраняется в точности', () => {
  const source = '  B06BAAP   75   срочно  ';
  const row = parser.parseLines([source], ids)[0];
  assert.equal(row.raw, source);
  assert.equal(row.code, 'B06BAAP');
  assert.equal(row.quantity, 75);
  assert.equal(row.comment, 'срочно');
});

test('одиночный известный код не превращается в подтверждённое совпадение', () => {
  const row = parser.parseLines(['B06BAAP'], ids)[0];
  assert.equal(row.status, 'known_unverified');
  assert.equal(row.quantity, '');
  assert.match(row.label, /количество не указано/);
});

test('разделитель pipe поддерживается', () => {
  const row = parser.parseLines(['C06BAAP|900'], ids)[0];
  assert.equal(row.quantity, 900);
});


test('точное совпадение возможно только с опубликованной карточкой SKU', () => {
  const products = [
    { id: 'public-1', sku: 'ABC-100', published: true },
    { id: 'draft-1', sku: 'ABC-200', published: false }
  ];
  const rows = parser.parseLines(['ABC-100 10', 'ABC-200 20'], ids, products);
  assert.equal(rows[0].status, 'exact_match');
  assert.equal(rows[0].productId, 'public-1');
  assert.equal(rows[1].status, 'unknown');
  assert.equal(rows[1].productId, null);
});

test('точное совпадение не отменяет проверку дублей', () => {
  const products = [{ id: 'public-1', sku: 'ABC-100', published: true }];
  const rows = parser.parseLines(['ABC-100 10', 'ABC-100 20'], ids, products);
  assert.deepEqual(rows.map(row => row.status), ['exact_match', 'exact_match']);
  assert.deepEqual(rows.map(row => row.duplicate), [false, true]);
});

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const importer = require('../tools/import-core.js');

const oldCatalog = [
  {
    id: 'staple-1', slug: 'staple-1', title: 'Скоба тип A', category: 'staples',
    brand: 'AirT', sku: 'A-100', shortDescription: 'Короткое описание',
    images: ['assets/media/a.webp'], price: 4.5, priceVisible: true, currency: 'RUB',
    availability: 'unknown', package: '1000 шт.', orderMultiple: 1,
    attributes: [{ name: 'Длина', value: '10', unit: 'мм', verification: 'label', source: 'Этикетка' }],
    compatibility: [], documents: [], updatedAt: '2026-12-01', priceUpdatedAt: '2026-12-01', published: true
  },
  {
    id: 'nail-2', slug: 'nail-2', title: 'Гвоздь B', category: 'nails', sku: 'B-200',
    images: [], price: null, priceVisible: false, currency: 'RUB', availability: 'unknown',
    attributes: [], compatibility: [], documents: [], updatedAt: '2026-12-01', published: false
  }
];

test('CSV parser respects quoted separators and quoted line breaks', () => {
  const parsed = importer.parseCsv('sku;title;description\nA-1;"Скоба; узкая";"первая строка\nвторая строка"');
  assert.equal(parsed.delimiter, ';');
  assert.equal(parsed.rows[0][1], 'Скоба; узкая');
  assert.equal(parsed.rows[0][2], 'первая строка\nвторая строка');
});

test('обновление цены не затирает пустыми полями описание, фото и атрибуты', () => {
  const csv = 'sku;price;title;category\nA-100;5,25;;';
  const result = importer.mergeCsvIntoCatalog(csv, oldCatalog);
  assert.deepEqual(result.errors, []);
  assert.equal(result.products.length, 2);
  assert.equal(result.products[0].price, 5.25);
  assert.equal(result.products[0].title, 'Скоба тип A');
  assert.deepEqual(result.products[0].images, ['assets/media/a.webp']);
  assert.equal(result.products[0].attributes[0].value, '10');
  assert.equal(result.products[1].sku, 'B-200');
});

test('новая позиция добавляется как неопубликованная с неизвестным наличием', () => {
  const result = importer.mergeCsvIntoCatalog('sku;title;category\nC-300;Новая скоба;staples', []);
  assert.deepEqual(result.errors, []);
  assert.equal(result.products.length, 1);
  assert.equal(result.products[0].published, false);
  assert.equal(result.products[0].availability, 'unknown');
  assert.equal(result.products[0].priceVisible, false);
});

test('пустой CSV не удаляет отсутствующие позиции, а только пустые строки игнорирует', () => {
  const result = importer.mergeCsvIntoCatalog('sku;price\n', oldCatalog);
  assert.deepEqual(result.errors, []);
  assert.equal(result.products.length, 2);
});

test('повтор артикула в CSV блокирует выдачу итогового JSON', () => {
  const result = importer.mergeCsvIntoCatalog('sku;price\nA-100;5\nA-100;6', oldCatalog);
  assert.equal(result.products, null);
  assert.match(result.errors.join(' '), /повтор sku A-100/i);
});

test('повтор артикула в исходной базе блокирует импорт', () => {
  assert.throws(() => importer.mergeCsvIntoCatalog('sku;price\nA-100;5', [oldCatalog[0], oldCatalog[0]]), /повторяющийся артикул/);
});

test('маркер __CLEAR__ очищает цену и отключает её публикацию', () => {
  const result = importer.mergeCsvIntoCatalog('sku;price\nA-100;__CLEAR__', oldCatalog);
  assert.deepEqual(result.errors, []);
  assert.equal(result.products[0].price, null);
  assert.equal(result.products[0].priceVisible, false);
});

test('неверная цена и неизвестная категория блокируют результат', () => {
  const badPrice = importer.mergeCsvIntoCatalog('sku;price\nA-100;12,345', oldCatalog);
  assert.equal(badPrice.products, null);
  assert.match(badPrice.errors.join(' '), /Некорректная цена/);
  const badCategory = importer.mergeCsvIntoCatalog('sku;title;category\nC-300;Тест;made-up', []);
  assert.equal(badCategory.products, null);
  assert.match(badCategory.errors.join(' '), /неизвестная category/);
});

test('нельзя включить показ цены, если числовая цена пустая', () => {
  const result = importer.mergeCsvIntoCatalog('sku;priceVisible\nB-200;true', oldCatalog);
  assert.equal(result.products, null);
  assert.match(result.errors.join(' '), /нельзя показывать цену/);
});

test('поддерживает табуляцию как разделитель', () => {
  const result = importer.mergeCsvIntoCatalog('sku\ttitle\tcategory\nC-301\tНовая позиция\ttools', []);
  assert.deepEqual(result.errors, []);
  assert.equal(result.products[0].sku, 'C-301');
});

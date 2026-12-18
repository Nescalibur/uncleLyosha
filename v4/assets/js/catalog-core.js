(function (root) {
  'use strict';

  const GROUP_FIELDS = {
    'upholstery-staples': [
      ['Артикул', 'sku', 'Артикул каталога'],
      ['Тип скобы', 'type'],
      ['Ширина спинки', 'crown'],
      ['Длина ножки', 'leg'],
      ['Сечение проволоки', 'wire'],
      ['Покрытие', 'coating'],
      ['Фасовка', 'package']
    ],
    'framing-staples': [
      ['Артикул', 'sku', 'Артикул каталога'],
      ['Тип скобы', 'type'],
      ['Ширина спинки', 'crown'],
      ['Длина ножки', 'leg'],
      ['Сечение проволоки', 'wire'],
      ['Покрытие', 'coating'],
      ['Фасовка', 'package']
    ],
    nails: [
      ['Артикул', 'sku', 'Артикул каталога'],
      ['Тип', 'type'],
      ['Длина', 'length'],
      ['Диаметр', 'diameter'],
      ['Покрытие', 'coating'],
      ['Фасовка', 'package']
    ]
  };

  function toggleSelection(selectedIds, candidate, products, limit = 4) {
    const selected = Array.isArray(selectedIds) ? [...selectedIds] : [];
    if (selected.includes(candidate.id)) {
      return { ok: true, ids: selected.filter(id => id !== candidate.id), action: 'removed' };
    }
    if (selected.length >= limit) {
      return { ok: false, ids: selected, reason: `Для сравнения можно выбрать не больше ${limit} позиций.` };
    }
    const first = products.find(product => product.id === selected[0]);
    if (first && first.comparisonGroup !== candidate.comparisonGroup) {
      return { ok: false, ids: selected, reason: 'Сравнивайте позиции одной группы товаров. Удалите текущий выбор и выберите другую группу.' };
    }
    return { ok: true, ids: [...selected, candidate.id], action: 'added' };
  }

  function valueFor(product, key) {
    if (key === 'sku') return { value: product.sku || 'Не указано', unit: '', source: 'Артикул каталога' };
    const attr = (product.attributes || []).find(item => item.key === key);
    if (!attr || attr.value === null || attr.value === '') {
      return { value: 'Не указано', unit: '', source: attr?.source || 'Данные не предоставлены' };
    }
    return { value: String(attr.value), unit: attr.unit || '', source: attr.source || 'Источник не указан' };
  }

  function comparisonRows(products) {
    if (!Array.isArray(products) || products.length < 2) {
      return { ok: false, reason: 'Для сравнения выберите минимум две позиции.', rows: [] };
    }
    const groups = new Set(products.map(product => product.comparisonGroup));
    if (groups.size !== 1) {
      return { ok: false, reason: 'Для сравнения выберите позиции одной группы.', rows: [] };
    }
    const group = products[0].comparisonGroup;
    let fields = GROUP_FIELDS[group];
    if (!fields) {
      const keys = new Map();
      for (const product of products) {
        for (const attr of product.attributes || []) {
          if (attr.key && !keys.has(attr.key)) keys.set(attr.key, attr.name || attr.key);
        }
      }
      fields = [['Артикул', 'sku', 'Артикул каталога'], ...[...keys].map(([key, label]) => [label, key])];
    }
    const rows = fields.map(([label, key]) => ({
      label,
      values: products.map(product => valueFor(product, key))
    }));
    return { ok: true, rows };
  }

  const api = { toggleSelection, comparisonRows };
  root.AirTCatalog = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);

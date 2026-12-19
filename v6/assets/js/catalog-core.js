(function (root) {
  'use strict';
  const GROUP_FIELDS = {
    'upholstery-staples': [
      ['Артикул', 'sku'], ['Тип скобы', 'type'], ['Ширина спинки', 'crown'],
      ['Длина ножки', 'leg'], ['Сечение проволоки', 'wire'], ['Покрытие', 'coating'], ['Фасовка', 'package']
    ],
    'framing-staples': [
      ['Артикул', 'sku'], ['Тип скобы', 'type'], ['Ширина спинки', 'crown'],
      ['Длина ножки', 'leg'], ['Сечение проволоки', 'wire'], ['Покрытие', 'coating'], ['Фасовка', 'package']
    ],
    nails: [
      ['Артикул', 'sku'], ['Тип', 'type'], ['Длина', 'length'], ['Диаметр', 'diameter'], ['Покрытие', 'coating'], ['Фасовка', 'package']
    ]
  };
  function toggleSelection(ids, candidate, products, limit = 4) {
    const selected = Array.isArray(ids) ? [...ids] : [];
    if (selected.includes(candidate.id)) return { ok: true, ids: selected.filter(id => id !== candidate.id), action: 'removed' };
    if (selected.length >= limit) return { ok: false, ids: selected, reason: `Для сравнения можно выбрать не больше ${limit} позиций.` };
    const first = products.find(p => p.id === selected[0]);
    if (first && first.comparisonGroup !== candidate.comparisonGroup) return { ok: false, ids: selected, reason: 'Сравнивайте позиции одной группы. Сначала очистите текущий выбор.' };
    return { ok: true, ids: [...selected, candidate.id], action: 'added' };
  }
  function categoryCounts(products) {
    const result = { all: 0 };
    for (const key of ['staples','nails','pins','tools','spares','hoses','air','compressors','packaging','handtools','other']) result[key] = 0;
    (products || []).filter(product => product && product.published === true).forEach(product => {
      result.all += 1;
      if (Object.prototype.hasOwnProperty.call(result, product.category)) result[product.category] += 1;
    });
    return result;
  }
  function valueFor(product, key) {
    if (key === 'sku') return { value: product.sku || 'Не указано', source: 'Артикул каталога' };
    const attr = (product.attributes || []).find(item => item.key === key);
    if (!attr || attr.value === null || attr.value === '') return { value: 'Не указано', source: attr?.source || 'Данные не предоставлены' };
    return { value: `${attr.value}${attr.unit ? ` ${attr.unit}` : ''}`, source: attr.source || 'Источник не указан' };
  }
  function comparisonRows(products) {
    if (!Array.isArray(products) || products.length < 2) return { ok: false, reason: 'Для сравнения выберите минимум две позиции.', rows: [] };
    const groups = new Set(products.map(p => p.comparisonGroup));
    if (groups.size !== 1) return { ok: false, reason: 'Можно сравнивать только позиции одной группы.', rows: [] };
    const fields = GROUP_FIELDS[products[0].comparisonGroup] || [['Артикул', 'sku'], ...Array.from(new Map(products.flatMap(p => (p.attributes || []).map(a => [a.key, a.name])).filter(x => x[0])).entries()).map(([key, name]) => [name || key, key])];
    return { ok: true, rows: fields.map(([label, key]) => ({ label, values: products.map(p => valueFor(p, key)) })) };
  }
  root.AirTCatalog = { toggleSelection, comparisonRows, categoryCounts };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.AirTCatalog;
})(typeof globalThis !== 'undefined' ? globalThis : window);

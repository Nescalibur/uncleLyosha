(function (root) {
  'use strict';

  const CLEAR = '__CLEAR__';
  const allowedCategories = new Set(['staples','nails','tools','spares','air','other']);
  const normaliseSku = value => String(value || '').trim().toUpperCase().replace(/\s+/g, '');
  const slugify = value => String(value || '').toLowerCase().replace(/[^a-z0-9а-яё]+/gi, '-').replace(/^-|-$/g, '') || 'product';

  function parseCsv(text) {
    const source = String(text || '').replace(/^\uFEFF/, '');
    const sample = source.split(/\r?\n/, 1)[0];
    const candidates = [';', ',', '\t'];
    const delimiter = candidates.sort((a,b) => sample.split(b).length - sample.split(a).length)[0];
    const rows = [];
    let row = [], cell = '', quoted = false;
    for (let i = 0; i < source.length; i++) {
      const ch = source[i];
      if (ch === '"') {
        if (quoted && source[i + 1] === '"') { cell += '"'; i++; }
        else quoted = !quoted;
      } else if (ch === delimiter && !quoted) {
        row.push(cell); cell = '';
      } else if ((ch === '\n' || ch === '\r') && !quoted) {
        if (ch === '\r' && source[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.some(value => value.trim() !== '')) rows.push(row);
        row = [];
      } else cell += ch;
    }
    row.push(cell);
    if (row.some(value => value.trim() !== '')) rows.push(row);
    if (!rows.length) throw new Error('CSV пуст.');
    const headers = rows.shift().map(header => header.trim().replace(/^\uFEFF/, ''));
    if (new Set(headers).size !== headers.length) throw new Error('В заголовках есть повторяющиеся имена колонок.');
    if (headers.some(header => !header)) throw new Error('В заголовке CSV есть пустое имя колонки.');
    return { headers, rows, delimiter };
  }

  function parsePrice(value) {
    const raw = String(value || '').trim();
    if (!raw) return { empty: true };
    if (raw === CLEAR) return { clear: true };
    const normal = raw.replace(/\s/g, '').replace(',', '.');
    if (!/^\d+(?:\.\d{1,2})?$/.test(normal)) return { error: `Некорректная цена «${raw}»` };
    const number = Number(normal);
    if (!Number.isFinite(number) || number < 0) return { error: `Некорректная цена «${raw}»` };
    return { value: number };
  }

  function parseBool(value, field) {
    const raw = String(value || '').trim().toLowerCase();
    if (!raw) return { empty: true };
    if (['true','1','да','yes','y'].includes(raw)) return { value: true };
    if (['false','0','нет','no','n'].includes(raw)) return { value: false };
    return { error: `В поле ${field} допустимы true/false или да/нет` };
  }

  function field(row, headers, name) {
    const index = headers.indexOf(name);
    return index < 0 ? '' : String(row[index] ?? '').trim();
  }

  function makeProduct(row, headers, old, lineNumber) {
    const sku = field(row, headers, 'sku');
    const title = field(row, headers, 'title');
    const category = field(row, headers, 'category');
    if (!sku) throw new Error(`строка ${lineNumber}: не заполнен sku`);
    if (!title && !old) throw new Error(`строка ${lineNumber}: для нового товара требуется title`);
    if (category && !allowedCategories.has(category)) throw new Error(`строка ${lineNumber}: неизвестная category «${category}»`);

    const result = old ? structuredClone(old) : {
      id: field(row, headers, 'id') || slugify(sku),
      slug: field(row, headers, 'slug') || slugify(sku),
      title,
      category,
      images: [],
      price: null,
      priceVisible: false,
      currency: 'RUB',
      availability: 'unknown',
      attributes: [],
      compatibility: [],
      documents: [],
      updatedAt: new Date().toISOString().slice(0,10),
      priceUpdatedAt: null,
      published: false
    };

    const errors = [];
    const textFields = ['id','slug','title','category','brand','model','sku','shortDescription','description','currency','availability','package','updatedAt','priceUpdatedAt'];
    for (const key of textFields) {
      const value = field(row, headers, key);
      if (!value) continue;
      if (key === 'availability' && !['in_stock','on_order','out_of_stock','unknown'].includes(value)) {
        errors.push(`строка ${lineNumber}: неверный availability «${value}»`);
      } else if (key === 'updatedAt' || key === 'priceUpdatedAt') {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value) && value !== CLEAR) errors.push(`строка ${lineNumber}: ${key} должен быть YYYY-MM-DD`);
        else result[key] = value === CLEAR ? null : value;
      } else result[key] = value;
    }

    const priceValue = field(row, headers, 'price');
    if (priceValue) {
      const parsed = parsePrice(priceValue);
      if (parsed.error) errors.push(`строка ${lineNumber}: ${parsed.error}`);
      else result.price = parsed.clear ? null : parsed.value;
      if (parsed.clear) result.priceVisible = false;
    }
    for (const key of ['priceVisible','published']) {
      const raw = field(row, headers, key);
      if (!raw) continue;
      const parsed = parseBool(raw, key);
      if (parsed.error) errors.push(`строка ${lineNumber}: ${parsed.error}`);
      else result[key] = parsed.value;
    }
    const multiple = field(row, headers, 'orderMultiple');
    if (multiple) {
      if (multiple === CLEAR) result.orderMultiple = null;
      else if (/^\d+$/.test(multiple) && Number(multiple) > 0) result.orderMultiple = Number(multiple);
      else errors.push(`строка ${lineNumber}: orderMultiple должен быть положительным целым числом`);
    }
    const images = field(row, headers, 'images');
    if (images) result.images = images === CLEAR ? [] : images.split('|').map(path => path.trim()).filter(Boolean);
    if (priceValue && result.price !== old?.price && result.price !== null && !field(row, headers, 'priceUpdatedAt')) {
      result.priceUpdatedAt = new Date().toISOString().slice(0,10);
    }
    if (!result.id || !result.slug || !result.title || !result.category) errors.push(`строка ${lineNumber}: после объединения обязательные поля id/slug/title/category не заполнены`);
    if (result.priceVisible === true && !Number.isFinite(result.price)) errors.push(`строка ${lineNumber}: нельзя показывать цену, пока числовая цена не заполнена`);
    if (errors.length) throw new Error(errors.join('; '));
    return result;
  }

  function mergeCsvIntoCatalog(csvText, existingProducts) {
    if (!Array.isArray(existingProducts)) throw new Error('Текущий products.json должен содержать массив товаров.');
    const parsedCsv = parseCsv(csvText);
    if (!parsedCsv.headers.includes('sku')) throw new Error('В CSV отсутствует обязательная колонка sku. Используйте шаблон.');

    const existingIndex = new Map();
    for (const item of existingProducts) {
      const key = normaliseSku(item.sku);
      if (key) {
        if (existingIndex.has(key)) throw new Error(`В текущем каталоге уже есть повторяющийся артикул ${item.sku}. Сначала устраните дубль.`);
        existingIndex.set(key, item);
      }
    }

    const csvSeen = new Set();
    const result = existingProducts.map(item => structuredClone(item));
    const resultIndex = new Map(result.map((item, position) => [normaliseSku(item.sku), position]));
    const previewRows = [];
    const errors = [];

    parsedCsv.rows.forEach((row, i) => {
      const line = i + 2;
      const sku = field(row, parsedCsv.headers, 'sku');
      const key = normaliseSku(sku);
      if (!key) {
        errors.push(`строка ${line}: пустой sku`);
        previewRows.push({ line, sku, title: field(row,parsedCsv.headers,'title'), operation: 'Пропуск', error: 'пустой sku' });
        return;
      }
      if (csvSeen.has(key)) {
        errors.push(`строка ${line}: повтор sku ${sku} в одном CSV`);
        previewRows.push({ line, sku, title: field(row,parsedCsv.headers,'title'), operation: 'Ошибка', error: `дублируется артикул ${sku}` });
        return;
      }
      csvSeen.add(key);
      const old = existingIndex.get(key);
      try {
        const product = makeProduct(row, parsedCsv.headers, old, line);
        const changed = old ? JSON.stringify(old) !== JSON.stringify(product) : true;
        if (old) result[resultIndex.get(key)] = product;
        else { resultIndex.set(key, result.length); result.push(product); }
        previewRows.push({ line, sku, title: product.title, operation: old ? 'Обновление' : 'Добавление', changed });
      } catch (error) {
        errors.push(error.message);
        previewRows.push({ line, sku, title: field(row,parsedCsv.headers,'title'), operation: 'Ошибка', error: error.message });
      }
    });

    if (errors.length) return { products: null, previewRows, errors, stats: null };
    return {
      products: result,
      previewRows,
      errors: [],
      stats: {
        existing: existingProducts.length,
        added: previewRows.filter(row => row.operation === 'Добавление').length,
        updated: previewRows.filter(row => row.operation === 'Обновление' && row.changed).length,
        unchanged: previewRows.filter(row => !row.changed).length,
        total: result.length
      }
    };
  }

  const api = { parseCsv, parsePrice, parseBool, normaliseSku, makeProduct, mergeCsvIntoCatalog };
  root.DLCatalogImportCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);

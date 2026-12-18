(() => {
  'use strict';

  const KNOWN_IDENTIFIERS = new Map([
    ['B06BAAP', { source: 'Q19', group: 'обивочные скобы' }],
    ['C06BAAP', { source: 'Q19', group: 'обивочные скобы' }],
    ['M17BAB', { source: 'Q19', group: 'каркасные скобы' }],
    ['N21BAB', { source: 'Q19', group: 'каркасные скобы' }]
  ]);
  const CATEGORY_NAMES = {
    'upholstery-staples': 'Обивочные скобы',
    'framing-staples': 'Каркасные скобы',
    'nails-pins': 'Гвозди, штифты и шпильки',
    'pneumatic-staplers': 'Пневмостеплеры',
    'pneumatic-nailers': 'Пневмонейлеры',
    'parts-kits': 'Запчасти и ремкомплекты',
    'other-consumables': 'Другие расходники',
    'packaging-tools': 'Инструмент для упаковки'
  };
  const COMPARE_KEY = 'dyadyaLesha.compare.v1';
  const readCompare = () => {
    try { const value = JSON.parse(localStorage.getItem(COMPARE_KEY) || '[]'); return Array.isArray(value) ? value.filter((id) => typeof id === 'string').slice(0, 4) : []; }
    catch { return []; }
  };
  const state = { products: [], category: 'all', sort: 'relevance', rows: [], parsed: false, compareIds: readCompare() };
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const html = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const normalizeCode = (value = '') => String(value).normalize('NFKC').trim().toUpperCase().replace(/[‐‑‒–—−]/g, '-').replace(/\s+/g, '');
  const confusableSkeleton = (value = '') => normalizeCode(value).replace(/[АВCEЕНКМОРТХУІ]/g, (char) => ({ 'А': 'A', 'В': 'B', 'С': 'C', 'Е': 'E', 'Н': 'H', 'К': 'K', 'М': 'M', 'О': 'O', 'Р': 'P', 'Т': 'T', 'Х': 'X', 'У': 'Y', 'І': 'I' }[char] || char));
  const numericToken = (value = '') => /^[-+]?\d+(?:[.,]\d+)?$/.test(String(value).trim());
  const safeInt = (value) => {
    if (value === '' || value === null || value === undefined) return null;
    const parsed = Number(String(value).replace(',', '.'));
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  };

  function setFeedback(message) {
    const node = $('#workspace-feedback');
    if (node) node.textContent = message;
  }

  function toast(message) {
    const node = $('#toast');
    if (!node) return;
    node.textContent = message;
    node.classList.add('is-visible');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => node.classList.remove('is-visible'), 2600);
  }

  function parseLine(raw, lineNumber) {
    const text = String(raw ?? '');
    const trimmed = text.trim();
    if (!trimmed) return null;

    let code = '';
    let quantity = null;
    let quantityInvalid = false;
    let quantityRaw = null;
    let comment = '';
    const tabParts = text.split('\t');

    const assignSeparated = (parts) => {
      code = (parts[0] || '').trim();
      const qtyIndex = parts.findIndex((part, index) => index > 0 && numericToken(part));
      if (qtyIndex > 0) {
        quantity = safeInt(parts[qtyIndex].trim());
        quantityInvalid = quantity === null;
        quantityRaw = quantityInvalid ? String(parts[qtyIndex]).trim() : null;
        comment = parts.filter((_, index) => index > 0 && index !== qtyIndex).join(' | ').trim();
      } else {
        comment = parts.slice(1).join(' | ').trim();
      }
    };

    if (tabParts.length > 1) {
      assignSeparated(tabParts);
    } else {
      const separated = trimmed.split(/\s*[;|]\s*/);
      if (separated.length > 1) {
        assignSeparated(separated);
      } else {
        const commaMatch = trimmed.match(/^([^\s,;|]+)\s*,\s*([-+]?\d+(?:[.,]\d+)?)(?:\s*,\s*(.*))?$/i);
        const match = commaMatch || trimmed.match(/^([^\s]+)\s+(?:[xх×]\s*)?([-+]?\d+(?:[.,]\d+)?)(?:\s+(.+))?$/i);
        if (match) {
          code = match[1].trim();
          quantity = safeInt(match[2]);
          quantityInvalid = quantity === null;
          quantityRaw = quantityInvalid ? match[2] : null;
          comment = (match[3] || '').trim();
        } else {
          code = trimmed;
        }
      }
    }

    if (!code) {
      code = trimmed;
      comment = 'Не удалось надёжно выделить артикул; проверьте исходную строку.';
    }

    return {
      lineNumber,
      raw: text,
      code,
      quantity,
      quantityRaw,
      comment,
      baseStatus: 'unknown',
      statusText: '',
      productId: null,
      duplicate: false,
      quantityInvalid
    };
  }

  function classifyRow(row, products = state.products, knownIdentifiers = KNOWN_IDENTIFIERS) {
    const needle = normalizeCode(row.code);
    const matches = products.filter((product) => product.published !== false && normalizeCode(product.sku || '') === needle);
    if (matches.length > 1) {
      row.baseStatus = 'review';
      row.statusText = 'Несколько карточек';
    } else if (matches.length === 1) {
      const product = matches[0];
      const verified = product.verification?.identity === 'confirmed' && product.verification?.source;
      if (verified) {
        row.baseStatus = 'exact';
        row.statusText = 'Точное совпадение';
        row.productId = product.id;
      } else {
        row.baseStatus = 'review';
        row.statusText = 'Карточка требует проверки';
        row.productId = product.id;
      }
    } else if (knownIdentifiers.has(needle)) {
      row.baseStatus = 'review';
      row.statusText = 'Код из анкеты; карточка не проверена';
    } else {
      const skeleton = confusableSkeleton(row.code);
      const similar = products.filter((product) => product.published !== false && confusableSkeleton(product.sku || '') === skeleton && normalizeCode(product.sku || '') !== needle);
      const knownSimilar = [...knownIdentifiers.keys()].filter((sku) => confusableSkeleton(sku) === skeleton && normalizeCode(sku) !== needle);
      if (similar.length || knownSimilar.length) {
        row.baseStatus = 'review';
        row.statusText = 'Проверьте латиницу / кириллицу';
      } else {
        row.baseStatus = 'unknown';
        row.statusText = 'Не найдено в проверенном каталоге';
      }
    }
    row.quantityInvalid = row.quantityInvalid || (row.quantity !== null && safeInt(row.quantity) === null);
    if (row.quantityInvalid) {
      row.baseStatus = 'review';
      row.statusText = 'Проверьте количество';
    }
    return row;
  }

  function analyzeRows(rows, products = [], knownIdentifiers = KNOWN_IDENTIFIERS) {
    const counts = new Map();
    rows.forEach((row) => {
      const key = normalizeCode(row.code);
      if (key) counts.set(key, (counts.get(key) || 0) + 1);
    });
    const seen = new Set();
    rows.forEach((row) => {
      const key = normalizeCode(row.code);
      row.duplicate = !!key && (counts.get(key) || 0) > 1;
      row.duplicateOccurrence = !!key && seen.has(key);
      if (key) seen.add(key);
      classifyRow(row, products, knownIdentifiers);
    });
    return {
      total: rows.length,
      exact: rows.filter((row) => row.baseStatus === 'exact').length,
      review: rows.filter((row) => row.baseStatus === 'review').length,
      unknown: rows.filter((row) => row.baseStatus === 'unknown').length,
      duplicates: rows.filter((row) => row.duplicateOccurrence).length
    };
  }

  function refreshRows() {
    analyzeRows(state.rows, state.products, KNOWN_IDENTIFIERS);
    renderRows();
    updateSummary();
  }

  function parseBulkList() {
    const source = $('#bulk-input').value;
    const lines = source.split(/\r?\n/);
    state.rows = lines.map((line, index) => parseLine(line, index + 1)).filter(Boolean);
    state.parsed = true;
    refreshRows();
    $('#parse-summary').hidden = false;
    $('#parsed-table-wrap').hidden = state.rows.length === 0;
    $('#download-draft').disabled = state.rows.length === 0;
    $('#copy-draft').disabled = state.rows.length === 0;
    setFeedback(state.rows.length ? `Обработано строк: ${state.rows.length}. Исходные строки сохранены; повторы не объединены.` : 'Вставьте хотя бы одну непустую строку.');
    if (!state.rows.length) toast('Список пуст.');
  }

  function updateSummary() {
    const summary = {
      total: state.rows.length,
      exact: state.rows.filter((row) => row.baseStatus === 'exact').length,
      review: state.rows.filter((row) => row.baseStatus === 'review').length,
      unknown: state.rows.filter((row) => row.baseStatus === 'unknown').length,
      duplicates: state.rows.filter((row) => row.duplicateOccurrence).length
    };
    $('#count-total').textContent = summary.total;
    $('#count-exact').textContent = summary.exact;
    $('#count-review').textContent = summary.review;
    $('#count-unknown').textContent = summary.unknown;
    $('#count-duplicates').textContent = summary.duplicates;
  }

  function renderRows() {
    const container = $('#parsed-rows');
    if (!container) return;
    container.innerHTML = state.rows.map((row, index) => {
      const statusClass = row.baseStatus === 'exact' ? 'exact' : row.baseStatus === 'review' ? 'review' : 'unknown';
      const duplicateChip = row.duplicate ? `<span class="status-chip status-chip--duplicate">${row.duplicateOccurrence ? 'Повторная строка — сохранена' : 'Есть дубль — строка сохранена'}</span>` : '';
      const rawEscaped = html(row.raw);
      return `<div class="parsed-row" data-row-index="${index}">
        <div class="parsed-row__main">
          <span class="parsed-row__raw">Строка ${row.lineNumber}: ${rawEscaped}</span>
          <div class="parsed-row__inputs">
            <input data-field="code" aria-label="Артикул строки ${row.lineNumber}" value="${html(row.code)}">
            <input data-field="quantity" aria-label="Количество строки ${row.lineNumber}" inputmode="numeric" value="${row.quantity ?? ''}" placeholder="Кол-во">
            <input class="parsed-row__comment" data-field="comment" aria-label="Комментарий строки ${row.lineNumber}" value="${html(row.comment)}" placeholder="Комментарий (необязательно)">
          </div>
        </div>
        <div><span class="status-chip status-chip--${statusClass}">${html(row.statusText)}</span>${duplicateChip}</div>
      </div>`;
    }).join('');
  }

  function getDraftText() {
    if (!state.parsed || state.rows.length === 0) return '';
    const summary = {
      total: state.rows.length,
      exact: state.rows.filter((r) => r.baseStatus === 'exact').length,
      review: state.rows.filter((r) => r.baseStatus === 'review').length,
      unknown: state.rows.filter((r) => r.baseStatus === 'unknown').length,
      duplicates: state.rows.filter((r) => r.duplicateOccurrence).length
    };
    const output = [
      'ЗАПРОС ПО СПИСКУ — «ДЯДЯ ЛЁША»',
      `Дата формирования: ${new Date().toLocaleString('ru-RU')}`,
      'РЕЖИМ: ЛОКАЛЬНЫЙ ЧЕРНОВИК — НЕ ОТПРАВЛЕНО',
      '',
      `Организация / имя: ${$('#customer-name').value.trim() || 'не указано'}`,
      `Контакт: ${$('#customer-contact').value.trim() || 'не указан'}`,
      `Комментарий: ${$('#customer-note').value.trim() || 'нет'}`,
      '',
      `СВОДКА: строк ${summary.total}; точных совпадений ${summary.exact}; требуют проверки ${summary.review}; не найдено ${summary.unknown}; повторов ${summary.duplicates}.`,
      '',
      'ПОЗИЦИИ (порядок и повторы сохранены):'
    ];
    state.rows.forEach((row, index) => {
      output.push(`${index + 1}. Исходная строка [${row.lineNumber}]: ${row.raw}`);
      output.push(`   Артикул после ручной правки: ${row.code || 'не выделен'}`);
      output.push(`   Количество: ${row.quantityInvalid ? `некорректное значение «${row.quantityRaw ?? 'см. исходную строку'}»` : (row.quantity ?? 'не указано')}`);
      output.push(`   Статус: ${row.statusText}${row.duplicateOccurrence ? ' / повторная строка, не объединена' : (row.duplicate ? ' / в списке есть повтор; строка сохранена' : '')}`);
      if (row.comment) output.push(`   Комментарий: ${row.comment}`);
    });
    output.push('', 'ПРИМЕЧАНИЕ: черновик сформирован в браузере. Он не отправлялся продавцу; наличие, цена и совместимость не подтверждены.');
    return output.join('\n');
  }

  function downloadText(filename, content) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  async function copyDraft() {
    const text = getDraftText();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setFeedback('Черновик скопирован. Он не отправлен продавцу.');
    } catch {
      const helper = document.createElement('textarea');
      helper.value = text;
      helper.style.position = 'fixed';
      helper.style.opacity = '0';
      document.body.appendChild(helper);
      helper.select();
      const copied = document.execCommand('copy');
      helper.remove();
      setFeedback(copied ? 'Черновик скопирован. Он не отправлен продавцу.' : 'Не удалось скопировать. Используйте скачивание файла.');
    }
  }

  function renderProducts() {
    const grid = $('#product-grid');
    if (!grid) return;
    let products = state.products.filter((product) => product.published !== false);
    if (state.category !== 'all') products = products.filter((p) => p.category === state.category);
    const query = normalizeCode($('#global-search').value);
    if (query) products = products.filter((p) => {
      const attributeText = Object.entries(p.attributes || {}).flatMap(([key, value]) => [key, typeof value === 'object' && value !== null ? value.value : value, typeof value === 'object' && value !== null ? value.unit : '']).filter(Boolean);
      return normalizeCode([p.title,p.sku,p.brand,p.series,p.model,p.searchText,...attributeText].filter(Boolean).join(' ')).includes(query);
    });
    if (state.sort === 'title') products.sort((a,b) => (a.title || '').localeCompare(b.title || '', 'ru'));
    if (state.sort === 'price-asc') products.sort((a,b) => (a.price ?? Infinity) - (b.price ?? Infinity));
    if (state.sort === 'price-desc') products.sort((a,b) => (b.price ?? -1) - (a.price ?? -1));
    $('#catalog-count').textContent = state.products.length ? `Показано ${products.length} из ${state.products.filter((p) => p.published !== false).length} опубликованных позиций.` : 'Каталог ожидает проверенную выгрузку.';
    if (!products.length) {
      grid.innerHTML = `<div class="catalog-empty"><div class="empty-index">CATALOG / ${String(state.products.length).padStart(3,'0')}</div><h3>${state.products.length ? 'По заданным условиям ничего не найдено.' : 'Проверенные карточки ещё не загружены.'}</h3><p>${state.products.length ? 'Измените запрос или выберите другую категорию.' : 'В каталоге нет тестовых и вымышленных товаров. Добавление начнётся после сверки реальных SKU, параметров и источников.'}</p><a href="#quick-order" class="text-action">Отправить артикул на проверку <span>↗</span></a></div>`;
      return;
    }
    grid.innerHTML = products.map((p) => {
      const price = typeof p.price === 'number' ? new Intl.NumberFormat('ru-RU', { style: 'currency', currency: p.currency || 'RUB', maximumFractionDigits: 2 }).format(p.price) : 'Запросить цену';
      const attrs = Object.entries(p.attributes || {}).filter(([,v]) => v !== null && v !== undefined && v !== '').slice(0,3).map(([k,v]) => `${k}: ${typeof v === 'object' ? `${v.value ?? ''} ${v.unit ?? ''}` : v}`).join(' · ');
      const compared = state.compareIds.includes(p.id);
      return `<article class="product-card"><div class="product-card__top"><span class="product-card__category">${html(CATEGORY_NAMES[p.category] || p.category || 'Каталог')}</span><span class="product-card__sku">${html(p.sku || 'Артикул не указан')}</span></div><h3>${html(p.title)}</h3><p>${html(p.shortDescription || '')}</p>${attrs ? `<div class="product-card__specs">${html(attrs)}</div>` : ''}<div class="product-card__bottom"><span class="product-card__price">${html(price)}</span><div class="product-card__actions"><button type="button" data-add-line="${html(p.sku || '')}" ${p.sku ? '' : 'disabled'}>В список +</button><button type="button" data-product-details="${html(p.id)}">Характеристики</button><button type="button" data-toggle-compare="${html(p.id)}" aria-pressed="${compared}">${compared ? 'В сравнении ✓' : 'Сравнить ⇄'}</button></div></div></article>`;
    }).join('');
  }

  function persistCompare() {
    localStorage.setItem(COMPARE_KEY, JSON.stringify(state.compareIds));
    const count = $('#compare-count');
    if (count) count.textContent = String(state.compareIds.length);
    const open = $('#compare-open');
    if (open) open.setAttribute('aria-label', `Сравнение товаров: ${state.compareIds.length}`);
  }

  function toggleCompare(id) {
    const product = state.products.find((item) => item.id === id);
    if (!product) return;
    if (state.compareIds.includes(id)) {
      state.compareIds = state.compareIds.filter((item) => item !== id);
      persistCompare(); renderProducts();
      toast('Позиция удалена из сравнения.');
      return;
    }
    if (state.compareIds.length >= 4) return toast('В сравнении может быть не более четырёх позиций.');
    const first = state.products.find((item) => item.id === state.compareIds[0]);
    if (first && first.category !== product.category) return toast('Сравнивайте товары одной категории: набор характеристик должен быть сопоставимым.');
    state.compareIds.push(id);
    persistCompare(); renderProducts();
    toast('Позиция добавлена в сравнение.');
  }

  function attributeParts(value, key) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return { key: value.compareKey || key, label: value.label || key, value: value.value ?? null, unit: value.unit || '' };
    }
    return { key, label: key, value, unit: '' };
  }

  function buildComparableAttributes(products) {
    if (!products.length) return [];
    const maps = products.map((product) => {
      const map = new Map();
      Object.entries(product.attributes || {}).forEach(([key, value]) => {
        const parsed = attributeParts(value, key);
        if (parsed.value !== null && parsed.value !== undefined && parsed.value !== '') map.set(parsed.key, parsed);
      });
      return map;
    });
    const keys = [...maps[0].keys()].filter((key) => maps.every((map) => map.has(key) && map.get(key).unit === maps[0].get(key).unit));
    return keys.map((key) => ({ key, label: maps[0].get(key).label, values: maps.map((map) => ({ value: map.get(key).value, unit: map.get(key).unit })) }));
  }

  function openCompare() {
    const products = state.compareIds.map((id) => state.products.find((item) => item.id === id)).filter(Boolean);
    const content = $('#compare-content');
    if (!products.length) {
      content.innerHTML = '<p class="compare-empty">Добавьте товары из каталога. Сравнение работает только по реальным заполненным характеристикам.</p>';
    } else if (products.length === 1) {
      content.innerHTML = '<p class="compare-empty">Добавьте ещё хотя бы одну позицию той же категории.</p>';
    } else {
      const comparable = buildComparableAttributes(products);
      const heading = `<div class="compare-table__head"><b>Характеристика</b>${products.map((p) => `<b>${html(p.title)}</b>`).join('')}</div>`;
      const rows = comparable.map((row) => `<div class="compare-table__row"><span>${html(row.label)}</span>${row.values.map((item) => `<span>${html(item.value)} ${html(item.unit)}</span>`).join('')}</div>`).join('');
      const noCommon = comparable.length ? '' : '<p class="compare-empty">Нет общих заполненных характеристик с одинаковыми единицами измерения. Такие поля не будут сопоставляться автоматически.</p>';
      const remove = `<div class="compare-remove-list">${products.map((p) => `<button type="button" data-remove-compare="${html(p.id)}">Убрать: ${html(p.title)} ×</button>`).join('')}</div>`;
      content.innerHTML = `${heading}${rows}${noCommon}${remove}`;
    }
    $('#compare-dialog').showModal();
  }

  function openProductDetails(id) {
    const product = state.products.find((item) => item.id === id);
    if (!product) return;
    const attrs = Object.entries(product.attributes || {}).filter(([,v]) => v !== null && v !== undefined && v !== '').map(([key, value]) => {
      const item = attributeParts(value, key);
      return `<div><dt>${html(item.label)}</dt><dd>${html(item.value)} ${html(item.unit)}</dd></div>`;
    }).join('');
    const price = typeof product.price === 'number' ? new Intl.NumberFormat('ru-RU', { style: 'currency', currency: product.currency || 'RUB' }).format(product.price) : 'Цена по запросу';
    const verification = product.verification?.identity === 'confirmed' && product.verification?.source ? 'Идентификация подтверждена источником' : 'Данные карточки требуют проверки';
    const dialog = $('#product-detail-dialog');
    dialog.querySelector('[data-detail-title]').textContent = product.title || 'Товар';
    dialog.querySelector('[data-detail-sku]').textContent = product.sku || 'Артикул не указан';
    dialog.querySelector('[data-detail-description]').textContent = product.description || product.shortDescription || 'Описание не предоставлено.';
    dialog.querySelector('[data-detail-attributes]').innerHTML = attrs || '<div><dt>Характеристики</dt><dd>Не заполнены</dd></div>';
    dialog.querySelector('[data-detail-price]').textContent = price;
    dialog.querySelector('[data-detail-verification]').textContent = verification;
    dialog.showModal();
  }

  function appendSku(sku) {
    if (!sku) return;
    const textarea = $('#bulk-input');
    textarea.value += `${textarea.value.trim() ? '\n' : ''}${sku}`;
    $('#quick-order').scrollIntoView({ behavior: 'smooth' });
    parseBulkList();
  }

  async function loadCatalog() {
    try {
      const response = await fetch('data/products.json', { cache: 'no-store' });
      if (!response.ok) throw new Error(`Catalog HTTP ${response.status}`);
      const data = await response.json();
      if (!Array.isArray(data)) throw new TypeError('Catalog must be an array');
      state.products = data;
      const liveIds = new Set(data.map((product) => product.id));
      state.compareIds = state.compareIds.filter((id) => liveIds.has(id));
      persistCompare();
    } catch (error) {
      console.error(error);
      state.products = [];
      $('#catalog-count').textContent = 'Не удалось загрузить каталог. Повторите позже.';
    }
    renderProducts();
    if (state.parsed) refreshRows();
  }

  function setupDialogs() {
    const compat = $('#request-dialog');
    const repair = $('#repair-dialog');
    $$('[data-open-compatibility]').forEach((button) => button.addEventListener('click', () => compat.showModal()));
    $$('[data-open-repair]').forEach((button) => button.addEventListener('click', () => repair.showModal()));
    $('#compat-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const text = `ПРЕДВАРИТЕЛЬНАЯ ПРОВЕРКА СОВМЕСТИМОСТИ\nМарка: ${form.get('toolBrand')}\nМодель: ${form.get('toolModel')}\nКрепёж: ${form.get('fastener') || 'не указано'}\nДополнительно: ${form.get('details') || 'нет'}\n\nЧерновик локальный, не отправлен продавцу.`;
      const node = $('#compat-result');
      node.textContent = text;
      node.hidden = false;
      const button = document.createElement('button');
      button.className = 'button button--outline';
      button.type = 'button';
      button.textContent = 'Скачать черновик';
      button.addEventListener('click', () => downloadText('proverka-sovmestimosti.txt', text));
      node.appendChild(button);
    });
    $('#repair-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const text = `ПРЕДВАРИТЕЛЬНЫЙ ЗАПРОС НА РЕМОНТ\nМарка: ${form.get('brand')}\nМодель: ${form.get('model')}\nНеисправность: ${form.get('fault')}\nКонтакт: ${form.get('contact') || 'не указан'}\n\nВозможность приёма, стоимость и сроки не подтверждены. Черновик локальный, не отправлен продавцу.`;
      const node = $('#repair-result');
      node.textContent = text;
      node.hidden = false;
      const button = document.createElement('button');
      button.className = 'button button--outline';
      button.type = 'button';
      button.textContent = 'Скачать черновик';
      button.addEventListener('click', () => downloadText('zapros-na-remont.txt', text));
      node.appendChild(button);
    });
  }

  function setupEvents() {
    $('#parse-button').addEventListener('click', parseBulkList);
    $('#compare-open').addEventListener('click', openCompare);
    $('#compare-content').addEventListener('click', (event) => {
      const button = event.target.closest('[data-remove-compare]');
      if (!button) return;
      state.compareIds = state.compareIds.filter((id) => id !== button.dataset.removeCompare);
      persistCompare(); renderProducts(); openCompare();
    });
    $('#download-draft').addEventListener('click', () => {
      const text = getDraftText();
      if (text) downloadText('zapros-dyadya-lesha.txt', text);
      setFeedback('Файл подготовлен. Заявка не отправлена продавцу.');
    });
    $('#copy-draft').addEventListener('click', copyDraft);
    $('#parsed-rows').addEventListener('change', (event) => {
      const field = event.target.dataset.field;
      if (!field) return;
      const rowNode = event.target.closest('[data-row-index]');
      if (!rowNode) return;
      const row = state.rows[Number(rowNode.dataset.rowIndex)];
      if (!row) return;
      if (field === 'quantity') {
        row.quantity = safeInt(event.target.value);
        row.quantityInvalid = event.target.value.trim() !== '' && row.quantity === null;
        row.quantityRaw = row.quantityInvalid ? event.target.value : null;
      } else row[field] = event.target.value;
      refreshRows();
      setFeedback('Правка учтена. Исходная строка сохранена отдельно.');
    });
    $('#parsed-rows').addEventListener('input', (event) => {
      const field = event.target.dataset.field;
      if (!field || field === 'quantity') return;
      const rowNode = event.target.closest('[data-row-index]');
      if (!rowNode) return;
      const row = state.rows[Number(rowNode.dataset.rowIndex)];
      if (row) row[field] = event.target.value;
    });
    $('#category-select').addEventListener('change', (event) => { state.category = event.target.value; renderProducts(); });
    $('#sort-select').addEventListener('change', (event) => { state.sort = event.target.value; renderProducts(); });
    $('#global-search').addEventListener('input', renderProducts);
    $('#search-submit').addEventListener('click', () => { renderProducts(); $('#catalog').scrollIntoView({ behavior: 'smooth' }); });
    $('#global-search').addEventListener('keydown', (event) => { if (event.key === 'Enter') { renderProducts(); $('#catalog').scrollIntoView({ behavior: 'smooth' }); } });
    $$('[data-category-filter]').forEach((button) => button.addEventListener('click', () => {
      const category = button.dataset.categoryFilter;
      if (category === 'parts-kits') {
        $('#quick-order').scrollIntoView({ behavior: 'smooth' });
        toast('Запчасти подбираются по модели и документации.');
        return;
      }
      state.category = category;
      $('#category-select').value = category;
      renderProducts();
      $('#catalog').scrollIntoView({ behavior: 'smooth' });
    }));
    $('#product-grid').addEventListener('click', (event) => {
      const add = event.target.closest('[data-add-line]');
      if (add) appendSku(add.dataset.addLine);
      const details = event.target.closest('[data-product-details]');
      if (details) openProductDetails(details.dataset.productDetails);
      const compare = event.target.closest('[data-toggle-compare]');
      if (compare) toggleCompare(compare.dataset.toggleCompare);
    });
    $$('[data-scroll="quick-order"]').forEach((el) => el.addEventListener('click', (event) => { event.preventDefault(); $('#quick-order').scrollIntoView({ behavior: 'smooth' }); }));
    const toggle = $('#menu-toggle');
    toggle.addEventListener('click', () => {
      const nav = $('#mobile-nav');
      const open = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!open));
      nav.hidden = open;
    });
    $$('#mobile-nav a').forEach((link) => link.addEventListener('click', () => {
      $('#mobile-nav').hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
    }));
    $('#mobile-compare-link')?.addEventListener('click', (event) => {
      event.preventDefault();
      $('#mobile-nav').hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      openCompare();
    });
  }

  function init() {
    $('#current-year').textContent = new Date().getFullYear();
    setupEvents();
    setupDialogs();
    persistCompare();
    loadCatalog();
  }

  // Export only pure parser helpers for automated tests; no globals are added in production.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { parseLine, normalizeCode, confusableSkeleton, classifyRow, analyzeRows, safeInt, buildComparableAttributes };
  }
  if (typeof document !== 'undefined') init();
})();

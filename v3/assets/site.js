(() => {
  'use strict';

  const state = {
    products: [],
    identifiers: [],
    settings: {},
    category: 'all',
    query: '',
    orderRows: [],
    compare: [],
    lastSource: ''
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const categoryNames = {
    staples: 'Скобы', nails: 'Гвозди, штифты, шпильки', tools: 'Пневмостеплеры и нейлеры',
    spares: 'Запчасти и ремкомплекты', air: 'Подготовка воздуха и соединения', other: 'Другой инструмент'
  };
  const statusNames = {
    in_stock: 'В наличии — проверено', on_order: 'Поставка под запрос', out_of_stock: 'Нет в наличии', unknown: 'Наличие не подтверждено'
  };
  const identifierMap = () => new Map(state.identifiers.map(item => [item.code.toUpperCase(), item]));
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const normaliseCode = value => String(value || '').trim().toUpperCase().replace(/\s+/g, '');
  const hasCyrillicConfusable = value => /[АВСЕНКМОРТХУІ]/i.test(String(value || ''));

  function toast(message) {
    const node = $('#toast');
    node.textContent = message;
    node.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => node.classList.remove('show'), 2600);
  }

  async function loadData() {
    const [productsResult, idsResult, settingsResult] = await Promise.allSettled([
      fetch('data/products.json', { cache: 'no-store' }).then(response => {
        if (!response.ok) throw new Error(`products.json HTTP ${response.status}`);
        return response.json();
      }),
      fetch('data/known-identifiers.json', { cache: 'no-store' }).then(response => {
        if (!response.ok) throw new Error(`known-identifiers.json HTTP ${response.status}`);
        return response.json();
      }),
      fetch('data/site.json', { cache: 'no-store' }).then(response => {
        if (!response.ok) throw new Error(`site.json HTTP ${response.status}`);
        return response.json();
      })
    ]);
    if (productsResult.status === 'fulfilled' && Array.isArray(productsResult.value)) {
      state.products = productsResult.value;
    } else {
      state.products = [];
      console.error('Не удалось загрузить каталог', productsResult.reason);
      $('#catalog-result-count').textContent = 'Не удалось прочитать каталог';
    }
    if (idsResult.status === 'fulfilled' && Array.isArray(idsResult.value)) state.identifiers = idsResult.value;
    state.settings = (settingsResult.status === 'fulfilled' && settingsResult.value && typeof settingsResult.value === 'object') ? settingsResult.value : {};
    renderCatalog();
    renderKnownCodes();
    renderSiteSettings();
  }

  function renderSiteSettings() {
    const settings = state.settings || {};
    if (settings.deliveryNote) $('#delivery-note').textContent = settings.deliveryNote.toLocaleUpperCase('ru-RU');
    const details = [];
    if (settings.phone) details.push(`<a href="tel:${escapeHtml(settings.phone.replace(/[^+0-9]/g, ''))}">${escapeHtml(settings.phone)}</a>`);
    if (settings.email) details.push(`<a href="mailto:${escapeHtml(settings.email)}">${escapeHtml(settings.email)}</a>`);
    if (settings.messengerUrl) {
      try {
        const url = new URL(settings.messengerUrl);
        if (url.protocol === 'https:') details.push(`<a href="${escapeHtml(url.href)}" target="_blank" rel="noopener noreferrer">Написать в мессенджер ↗</a>`);
      } catch { /* do not render an invalid external link */ }
    }
    if (settings.address) details.push(`<span>${escapeHtml(settings.address)}</span>`);
    if (settings.workingHours) details.push(`<span>${escapeHtml(settings.workingHours)}</span>`);
    if (details.length) {
      $('#footer-contact-note').textContent = 'Контакты и режим работы:';
      $('#footer-contact-details').innerHTML = details.join('');
    }
  }

  function renderCatalog() {
    const grid = $('#product-grid');
    const query = state.query.trim().toLocaleLowerCase('ru-RU');
    let rows = state.products.filter(item => item && item.published === true);
    if (state.category !== 'all') rows = rows.filter(item => item.category === state.category);
    if (query) rows = rows.filter(item => {
      const attrs = (item.attributes || []).map(attr => `${attr.name || ''} ${attr.value || ''}`).join(' ');
      const compat = (item.compatibility || []).map(item => `${item.toolBrand || ''} ${item.toolModel || ''} ${item.fastenerSeries || ''}`).join(' ');
      return [item.title,item.brand,item.model,item.sku,item.slug,item.shortDescription,attrs,compat]
        .filter(Boolean).join(' ').toLocaleLowerCase('ru-RU').includes(query);
    });

    const visibleTotal = state.products.filter(item => item && item.published === true).length;
    $('#catalog-result-count').textContent = visibleTotal
      ? `Найдено позиций: ${rows.length} из ${visibleTotal}`
      : 'Каталог ожидает товарную выгрузку';

    if (!rows.length) {
      const message = visibleTotal
        ? 'По этому запросу ничего не найдено. Проверьте код, серию или модель инструмента.'
        : 'Здесь появятся проверенные карточки. Мы не заполняем витрину вымышленными товарами, размерами и фотографиями.';
      grid.innerHTML = `<div class="empty-catalog"><span class="empty-number">${visibleTotal ? '0' : '—'}</span><div><h3>${visibleTotal ? 'Ничего не найдено' : 'Реальный каталог ещё не загружен'}</h3><p>${message}</p></div></div>`;
      return;
    }

    grid.innerHTML = rows.map(product => {
      const image = product.images?.[0]
        ? `<img src="${escapeHtml(product.images[0])}" alt="${escapeHtml(product.title)}" loading="lazy">`
        : `<div class="media-placeholder">ФОТО ПОЗИЦИИ<br>ПОСЛЕ СЪЁМКИ</div>`;
      const verifiedStatuses = new Set(['document','label','sample_test','owner_confirmation','specialist_confirmation']);
      const attributes = (product.attributes || []).filter(attr => verifiedStatuses.has(attr.verification)).slice(0, 3);
      const specs = attributes.map(attr => `<div><dt>${escapeHtml(attr.name)}</dt><dd>${escapeHtml(attr.value)}${attr.unit ? ` ${escapeHtml(attr.unit)}` : ''}</dd></div>`).join('');
      const price = product.priceVisible === true && Number.isFinite(product.price)
        ? `${new Intl.NumberFormat('ru-RU').format(product.price)} ${escapeHtml(product.currency === 'RUB' ? '₽' : (product.currency || '₽'))}`
        : 'Цена по запросу';
      const inCompare = state.compare.includes(product.id);
      return `<article class="product-card" data-product-id="${escapeHtml(product.id)}">
        <div class="product-card-media">${image}</div>
        <div class="product-card-body">
          <div class="product-line"><span>${escapeHtml(product.brand || 'Бренд не указан')}</span><span>${escapeHtml(product.sku || 'АРТИКУЛ НЕ УКАЗАН')}</span></div>
          <h3>${escapeHtml(product.title)}</h3>
          <p class="product-description">${escapeHtml(product.shortDescription || '')}</p>
          <dl class="product-spec-list">${specs}</dl>
          <div class="product-status"><b>${price}</b><span>${escapeHtml(statusNames[product.availability] || statusNames.unknown)}</span></div>
        </div>
        <div class="product-actions"><button class="small-action primary" data-action="add-order" data-id="${escapeHtml(product.id)}" type="button">В запрос +</button><button class="small-action" data-action="details" data-id="${escapeHtml(product.id)}" type="button">Подробнее</button><button class="small-action" data-action="compare" data-id="${escapeHtml(product.id)}" type="button">${inCompare ? 'В сравнении ✓' : 'Сравнить'}</button></div>
      </article>`;
    }).join('');
  }

  function renderKnownCodes() {
    const holder = $('#known-codes-list');
    if (!state.identifiers.length) {
      $('#known-codes-section').hidden = true;
      return;
    }
    holder.innerHTML = state.identifiers.map(item => `<button class="code-chip" type="button" data-known-code="${escapeHtml(item.code)}" title="Добавить код в запрос: требуется проверка">${escapeHtml(item.code)}</button>`).join('');
  }

  function parseBulkList() {
    const source = $('#bulk-input').value;
    if (!source.trim()) return toast('Вставьте список перед разбором.');
    const lines = source.split(/\r?\n/).filter(line => line.trim().length > 0);
    state.orderRows = window.DLParser.parseLines(lines, state.identifiers, state.products);
    state.lastSource = source;
    renderOrderRows();
    $('#parsed-area').hidden = false;
    $('#parsed-area').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderOrderRows() {
    const holder = $('#parsed-rows');
    const total = state.orderRows.length;
    const exact = state.orderRows.filter(row => row.status === 'exact_match').length;
    const known = state.orderRows.filter(row => row.status === 'known_unverified').length;
    const missingQuantity = state.orderRows.filter(row => row.status === 'exact_match' && !row.quantity).length;
    const unresolved = state.orderRows.filter(row => row.status !== 'exact_match' || !row.quantity || row.duplicate).length;
    const duplicates = state.orderRows.filter(row => row.duplicate).length;
    const unknown = state.orderRows.filter(row => ['unknown','confusable','quantity_invalid','empty_code'].includes(row.status)).length;
    $('#parsed-summary').innerHTML = `
      <span class="summary-chip">СТРОК <strong>${total}</strong></span>
      <span class="summary-chip">ТОЧНЫЕ СОВПАДЕНИЯ <strong>${exact}</strong></span>
      <span class="summary-chip">НЕТ КОЛИЧЕСТВА <strong>${missingQuantity}</strong></span>
      <span class="summary-chip">КОДЫ ИЗ АНКЕТЫ · СВЕРИТЬ <strong>${known}</strong></span>
      <span class="summary-chip">НЕ НАЙДЕНЫ / ОШИБКИ <strong>${unknown}</strong></span>
      <span class="summary-chip">ДУБЛИ <strong>${duplicates}</strong></span>
      <span class="summary-chip">СТРОКИ ДЛЯ ПРОВЕРКИ <strong>${unresolved}</strong></span>`;
    holder.innerHTML = state.orderRows.map(row => {
      const cls = row.status === 'known_unverified' ? 'is-known' : (row.status === 'unknown' || row.status === 'confusable' || row.status === 'quantity_invalid' ? 'is-unknown' : '');
      return `<div class="parsed-row ${cls}" data-row-id="${escapeHtml(row.id)}">
        <input aria-label="Артикул строки" data-field="code" value="${escapeHtml(row.code)}">
        <input aria-label="Количество строки" data-field="quantity" inputmode="numeric" value="${escapeHtml(row.quantity)}" placeholder="Кол-во">
        <span class="row-status">${escapeHtml(row.label)}${row.duplicate ? '<br><span class="duplicate-flag">ПОВТОР</span>' : ''}</span>
        <button class="row-delete" type="button" data-action="delete-row" aria-label="Удалить строку">×</button>
        <span class="row-source">Исходная строка: ${escapeHtml(row.raw)}</span>
      </div>`;
    }).join('');
  }

  function currentRequestText() {
    const lines = [
      'ЗАПРОС ПО СПИСКУ — «ДЯДЯ ЛЁША»',
      `Дата формирования: ${new Date().toLocaleString('ru-RU')}`,
      `Всего строк: ${state.orderRows.length}`,
      '',
      'ПОЗИЦИИ:'
    ];
    state.orderRows.forEach((row, i) => {
      lines.push(`${i + 1}. Артикул: ${row.code || 'не распознан'} | Количество: ${row.quantity || 'не указано'}`);
      lines.push(`   Статус: ${row.label}${row.duplicate ? ' | повтор исходного кода' : ''}`);
      if (row.comment) lines.push(`   Комментарий: ${row.comment}`);
      lines.push(`   Исходная строка: ${row.raw}`);
    });
    lines.push('', 'ИСХОДНЫЙ ТЕКСТ БЕЗ ИЗМЕНЕНИЙ:', state.lastSource, '', 'Примечание: черновик сформирован локально. Наличие, цена и совместимость не подтверждены этим файлом.');
    return lines.join('\n');
  }

  function downloadText(filename, content) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function copyText(content) {
    try {
      await navigator.clipboard.writeText(content);
      toast('Текст скопирован. Его можно отправить владельцу.');
    } catch {
      const temp = document.createElement('textarea');
      temp.value = content;
      temp.style.position = 'fixed';
      temp.style.opacity = '0';
      document.body.appendChild(temp);
      temp.select();
      try { document.execCommand('copy'); toast('Текст скопирован.'); }
      catch { toast('Копирование недоступно: используйте скачивание файла.'); }
      temp.remove();
    }
  }

  function addCodeToRequest(code) {
    const known = state.identifiers.find(item => item.code.toUpperCase() === normaliseCode(code));
    const parsed = { raw: code, code, quantity: '', comment: '', quantityInvalid: false };
    const seen = new Set(state.orderRows.map(row => normaliseCode(row.code)));
    const row = window.DLParser.classifyRow(parsed, state.orderRows.length + 1, seen, state.identifiers, state.products);
    state.orderRows.push(row);
    if (!state.lastSource) state.lastSource = '';
    renderOrderRows();
    $('#parsed-area').hidden = false;
    $('#quick-order').scrollIntoView({ behavior: 'smooth' });
    toast(known ? 'Код добавлен. Он всё ещё требует сверки.' : 'Код добавлен в черновик.');
  }

  function openProductDetails(id) {
    const product = state.products.find(item => item.id === id);
    if (!product) return;
    const verificationLabels = { document: 'Документ производителя', label: 'Этикетка', sample_test: 'Проверка образца', owner_confirmation: 'Подтверждение владельца', specialist_confirmation: 'Подтверждение специалиста', requires_verification: 'Требует проверки', missing: 'Нет данных' };
    const attrs = (product.attributes || []).map(attr => `<div class="detail-attribute"><dt>${escapeHtml(attr.name)}</dt><dd>${escapeHtml(attr.value)}${attr.unit ? ` ${escapeHtml(attr.unit)}` : ''}<small>${escapeHtml(verificationLabels[attr.verification] || 'Источник не указан')}${attr.source ? ` · ${escapeHtml(attr.source)}` : ''}</small></dd></div>`).join('');
    const compatibility = (product.compatibility || []).map(record => {
      const hasEvidence = Boolean(record.evidenceType && record.evidenceReference && record.verifiedAt && record.verifiedBy);
      const status = record.status === 'confirmed' && !hasEvidence ? 'requires_verification' : record.status;
      const labels = { confirmed: 'Подтверждено', conditional: 'Условно', requires_verification: 'Требует проверки', incompatible: 'Не подходит' };
      return `<li><b>${escapeHtml(record.toolBrand)} ${escapeHtml(record.toolModel)}</b> — ${escapeHtml(labels[status] || 'Требует проверки')}<small>${escapeHtml(record.evidenceType || 'Источник не указан')} ${escapeHtml(record.evidenceReference || '')}${record.verifiedAt ? ` · ${escapeHtml(record.verifiedAt)}` : ''}${record.verifiedBy ? ` · ${escapeHtml(record.verifiedBy)}` : ''}</small></li>`;
    }).join('');
    const content = $('#product-dialog-content');
    content.innerHTML = `<p class="eyebrow"><span class="eyebrow-rule"></span> ${escapeHtml(product.brand || 'КАРТОЧКА ТОВАРА')}</p><h2 id="product-dialog-title">${escapeHtml(product.title)}</h2><p class="dialog-intro">${escapeHtml(product.description || product.shortDescription || '')}</p><dl class="detail-attributes">${attrs || '<p>Подтверждённые характеристики пока не внесены.</p>'}</dl><h3>Совместимость</h3><ul class="detail-compat">${compatibility || '<li>Нет подтверждённых записей. Требуется проверка по точной модели инструмента.</li>'}</ul><p class="dialog-note">Наличие: ${escapeHtml(statusNames[product.availability] || statusNames.unknown)}. Цена: ${product.priceVisible === true && Number.isFinite(product.price) ? `${escapeHtml(product.price)} ${escapeHtml(product.currency === 'RUB' ? '₽' : (product.currency || '₽'))}` : 'по запросу'}.</p><button class="button button-dark" type="button" id="detail-add-request">Добавить артикул в запрос <span>↗</span></button>`;
    $('#product-dialog').showModal();
    $('#detail-add-request').addEventListener('click', () => {
      addCodeToRequest(product.sku || product.title);
      $('#product-dialog').close();
    }, { once: true });
  }

  function toggleCompare(id) {
    if (state.compare.includes(id)) state.compare = state.compare.filter(item => item !== id);
    else if (state.compare.length >= 4) return toast('Для сравнения можно выбрать не больше четырёх позиций.');
    else state.compare.push(id);
    renderCatalog();
    toast(state.compare.includes(id) ? 'Добавлено в сравнение.' : 'Удалено из сравнения.');
    renderCompareButton();
  }

  function renderCompareButton() {
    let button = $('#compare-open');
    if (!button) {
      button = document.createElement('button');
      button.id = 'compare-open';
      button.className = 'compare-floating';
      button.type = 'button';
      button.addEventListener('click', openCompare);
      document.body.appendChild(button);
    }
    button.textContent = `Сравнить (${state.compare.length})`;
    button.hidden = state.compare.length === 0;
  }

  function openCompare() {
    const products = state.compare.map(id => state.products.find(item => item.id === id)).filter(Boolean);
    if (products.length < 2) return toast('Выберите минимум две позиции для сравнения.');
    const categorySet = new Set(products.map(product => product.category));
    if (categorySet.size !== 1) return toast('Сравнивайте товары одной категории.');
    const confirmedMaps = products.map(product => new Map((product.attributes || []).filter(attr => attr.verification && !['requires_verification','missing'].includes(attr.verification)).map(attr => [attr.name, attr])));
    const commonNames = [...confirmedMaps[0].keys()].filter(name => confirmedMaps.every(map => map.has(name)));
    const comparable = commonNames.filter(name => new Set(confirmedMaps.map(map => map.get(name).unit || '')).size === 1);
    const content = [`<div class="compare-header"><h2>Сравнение характеристик</h2><button class="dialog-close compare-close" aria-label="Закрыть">×</button></div>`, `<div class="compare-grid" style="--cols:${products.length}"><div class="compare-label">Позиция</div>${products.map(p => `<b>${escapeHtml(p.title)}</b>`).join('')}`];
    for (const name of comparable) content.push(`<div class="compare-label">${escapeHtml(name)}</div>${products.map(p => `<span>${escapeHtml(confirmedMaps[products.indexOf(p)].get(name).value)} ${escapeHtml(confirmedMaps[products.indexOf(p)].get(name).unit || '')}</span>`).join('')}`);
    if (!comparable.length) content.push(`<div class="compare-label">Параметры</div><span class="compare-empty" style="grid-column:span ${products.length}">Нет общих подтверждённых характеристик с сопоставимыми единицами измерения.</span>`);
    content.push('</div>');
    const dialog = $('#product-dialog');
    $('#product-dialog-content').innerHTML = content.join('');
    dialog.showModal();
    $('.compare-close').addEventListener('click', () => dialog.close(), { once: true });
  }

  function makeRequestFile(form, title) {
    const values = new FormData(form);
    const rows = [title, `Дата: ${new Date().toLocaleString('ru-RU')}`];
    for (const [key, value] of values.entries()) rows.push(`${key}: ${String(value).trim() || 'не указано'}`);
    rows.push('', 'Черновик сформирован локально в браузере. Возможность приёма / совместимость / стоимость / сроки должны быть подтверждены владельцем.');
    const slug = title.toLowerCase().replace(/[^a-zа-я0-9]+/gi, '-').replace(/^-|-$/g, '');
    downloadText(`${slug || 'request'}.txt`, rows.join('\n'));
    toast('Файл черновика скачан. Отправьте его по согласованному каналу.');
    form.reset();
    form.closest('dialog')?.close();
  }

  // Main navigation / mobile menu
  $('#menu-toggle').addEventListener('click', () => {
    const nav = $('#main-nav');
    const opening = !nav.classList.contains('is-open');
    nav.classList.toggle('is-open', opening);
    $('#menu-toggle').setAttribute('aria-expanded', String(opening));
    $('#menu-toggle span').textContent = opening ? '−' : '＋';
  });
  $$('#main-nav a').forEach(link => link.addEventListener('click', () => {
    $('#main-nav').classList.remove('is-open');
    $('#menu-toggle').setAttribute('aria-expanded', 'false');
    $('#menu-toggle span').textContent = '＋';
  }));

  // Catalog filtering and product actions
  $('#catalog-search').addEventListener('input', event => { state.query = event.target.value; renderCatalog(); });
  $('#category-filter').addEventListener('change', event => { state.category = event.target.value; renderCatalog(); });
  $('#catalog-reset').addEventListener('click', () => {
    state.category = 'all'; state.query = '';
    $('#category-filter').value = 'all'; $('#catalog-search').value = '';
    renderCatalog();
  });
  $$('[data-category-link]').forEach(link => link.addEventListener('click', () => {
    const category = link.dataset.categoryLink;
    state.category = category;
    $('#category-filter').value = category;
    renderCatalog();
  }));
  $('#product-grid').addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const { action, id } = button.dataset;
    if (action === 'details') openProductDetails(id);
    if (action === 'compare') toggleCompare(id);
    if (action === 'add-order') {
      const product = state.products.find(item => item.id === id);
      if (product) addCodeToRequest(product.sku || product.title);
    }
  });

  // Known identifiers are useful lookups, not verified product cards.
  $('#known-codes-list').addEventListener('click', event => {
    const button = event.target.closest('[data-known-code]');
    if (button) addCodeToRequest(button.dataset.knownCode);
  });

  // Quick order parser
  $('#parse-list').addEventListener('click', parseBulkList);
  $('#clear-list').addEventListener('click', () => {
    $('#bulk-input').value = '';
    state.orderRows = [];
    state.lastSource = '';
    $('#parsed-area').hidden = true;
  });
  $('#parsed-rows').addEventListener('input', event => {
    const input = event.target.closest('[data-field]');
    if (!input) return;
    const rowNode = input.closest('[data-row-id]');
    const row = state.orderRows.find(item => item.id === rowNode.dataset.rowId);
    if (!row) return;
    if (input.dataset.field === 'code') row.code = input.value;
    if (input.dataset.field === 'quantity') row.quantity = input.value;
  });
  $('#parsed-rows').addEventListener('change', event => {
    const input = event.target.closest('[data-field]');
    if (!input) return;
    const seen = new Set();
    state.orderRows = state.orderRows.map((row, index) => {
      const parsed = { raw: row.raw, code: row.code, quantity: row.quantity, comment: row.comment, quantityInvalid: row.quantity !== '' && !/^\d+$/.test(String(row.quantity)) };
      const updated = window.DLParser.classifyRow(parsed, index + 1, seen, state.identifiers, state.products);
      updated.id = row.id;
      return updated;
    });
    renderOrderRows();
  });

  $('#parsed-rows').addEventListener('click', event => {
    const button = event.target.closest('[data-action="delete-row"]');
    if (!button) return;
    const rowNode = button.closest('[data-row-id]');
    state.orderRows = state.orderRows.filter(row => row.id !== rowNode.dataset.rowId);
    renderOrderRows();
  });
  $('#download-request').addEventListener('click', () => {
    if (!state.orderRows.length) return toast('Список пуст.');
    downloadText('zapros-dyadya-lesha.txt', currentRequestText());
    toast('Файл запроса скачан. Он ещё не отправлен владельцу.');
  });
  $('#copy-request').addEventListener('click', () => copyText(currentRequestText()));

  // Local-only preliminary forms. No personal data is sent to a server.
  $('#open-compatibility').addEventListener('click', () => $('#compat-dialog').showModal());
  $('#open-repair').addEventListener('click', () => $('#repair-dialog').showModal());
  $('#compat-form').addEventListener('submit', event => { event.preventDefault(); makeRequestFile(event.currentTarget, 'Запрос на проверку совместимости'); });
  $('#repair-form').addEventListener('submit', event => { event.preventDefault(); makeRequestFile(event.currentTarget, 'Предварительный запрос на ремонт'); });

  $('#current-year').textContent = new Date().getFullYear();
  loadData();
})();

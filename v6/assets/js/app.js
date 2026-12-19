(() => {
  'use strict';

  const scriptUrl = document.currentScript && document.currentScript.src
    ? new URL(document.currentScript.src, document.baseURI)
    : new URL('assets/js/app.js', document.baseURI);
  const APP_BASE = new URL('../../', scriptUrl);
  const DATA_URL = new URL('data/products.json', APP_BASE).href;
  const SETTINGS_URL = new URL('data/site.json', APP_BASE).href;
  const STORAGE = { favorites: 'airt.v6.favorites', compare: 'airt.v6.compare', savedLists: 'airt.v6.savedLists' };
  const CATEGORY_NAMES = {
    all: 'Все товары', staples: 'Скобы', nails: 'Гвозди', pins: 'Штифты и шпильки', tools: 'Пневмоинструмент',
    spares: 'Запчасти и ремкомплекты', hoses: 'Шланги и фитинги', air: 'Подготовка воздуха',
    compressors: 'Компрессоры', packaging: 'Упаковочный инструмент', handtools: 'Ручной и электроинструмент', other: 'Другие расходники'
  };
  const FEATURED_SKUS = ['PSE90EG', 'B06BAAP', 'C06BAAP', 'M17BAB', 'N21BAB'];
  const state = {
    products: [], config: {}, category: 'all', query: '', sort: 'relevance',
    rows: [], rawSource: '', favorites: readStorage(STORAGE.favorites), compare: readStorage(STORAGE.compare),
    featuredIndex: 0, rotationActive: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    rotationTimer: null, requestFiles: [], savedLists: readSavedLists()
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
  const normalize = value => AirTParser.normalize(value);
  const publishedProducts = () => state.products.filter(product => product && product.published === true);
  const byId = id => state.products.find(product => product.id === id);
  const bySku = sku => publishedProducts().find(product => normalize(product.sku) === normalize(sku));
  const imageUrl = path => new URL(String(path || '').replace(/^\//, ''), APP_BASE).href;
  const latestV5AssetUrl = path => new URL(`../v5/${String(path || '').replace(/^\//, '')}`, APP_BASE).href;

  function readStorage(key) {
    try {
      const data = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(data) ? data.filter(value => typeof value === 'string') : [];
    } catch { return []; }
  }
  function readSavedLists() {
    try { const data = JSON.parse(localStorage.getItem(STORAGE.savedLists) || '[]'); return Array.isArray(data) ? data.filter(item => item && typeof item === 'object' && Array.isArray(item.rows)).slice(0,30) : []; } catch { return []; }
  }
  function writeStorage(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage may be disabled */ }
  }
  function toast(message) {
    const node = $('#toast');
    if (!node) return;
    node.textContent = message;
    node.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => node.classList.remove('show'), 2800);
  }
  function plural(number, one, few, many) {
    const n = Math.abs(number) % 100;
    const n1 = n % 10;
    if (n > 10 && n < 20) return many;
    if (n1 > 1 && n1 < 5) return few;
    if (n1 === 1) return one;
    return many;
  }
  function categoryCounts(products) {
    return AirTCatalog.categoryCounts(products);
  }
  function countLabel(count) {
    return `${count} ${plural(count, 'позиция', 'позиции', 'позиций')}`;
  }
  function renderCategoryCounts() {
    const counts = categoryCounts(state.products);
    const all = $('#count-all');
    if (all) all.textContent = counts.all;
    Object.keys(CATEGORY_NAMES).filter(key => key !== 'all').forEach(key => {
      const node = $(`#count-${key}`);
      if (node) node.textContent = countLabel(counts[key]);
    });
    const total = $('#catalog-total');
    if (total) total.textContent = `В каталоге ${countLabel(counts.all)}`;
  }

  function productText(product) {
    const fields = [product.sku, product.title, product.brand, product.shortDescription, product.description, product.model, product.stapleType];
    (product.attributes || []).forEach(attribute => fields.push(attribute.name, attribute.value));
    (product.compatibility || []).forEach(item => fields.push(item.toolBrand, item.toolModel, item.fastenerType, item.fastenerSeries));
    return normalize(fields.filter(Boolean).join(' '));
  }
  function visibleProducts() {
    const query = normalize(state.query);
    let list = publishedProducts().filter(product => state.category === 'all' || product.category === state.category);
    if (query) list = list.filter(product => productText(product).includes(query));
    if (state.sort === 'sku') list.sort((a,b) => String(a.sku).localeCompare(String(b.sku), 'ru'));
    else if (state.sort === 'title') list.sort((a,b) => String(a.title).localeCompare(String(b.title), 'ru'));
    else if (state.sort === 'price-asc') list.sort((a,b) => (a.price ?? Infinity) - (b.price ?? Infinity));
    else if (state.sort === 'price-desc') list.sort((a,b) => (b.price ?? -1) - (a.price ?? -1));
    else list.sort((a,b) => FEATURED_SKUS.indexOf(a.sku) - FEATURED_SKUS.indexOf(b.sku));
    return list;
  }
  function priceText(product) {
    return product.priceVisible === true && Number.isFinite(Number(product.price))
      ? `${Number(product.price).toLocaleString('ru-RU')} ${product.currency === 'RUB' || !product.currency ? '₽' : product.currency}`
      : 'Цена по запросу';
  }
  function availabilityText(product) {
    return ({ in_stock: 'В наличии', on_order: 'Под заказ', out_of_stock: 'Нет в наличии', unknown: 'Наличие уточняется' })[product.availability] || 'Наличие уточняется';
  }
  function identityText(product) {
    if (product.identity?.status === 'identified_by_label') return 'Характеристики по этикетке';
    if (product.identity?.status === 'confirmed') return 'Данные проверены';
    return 'Параметры требуют сверки';
  }
  function imageMarkup(product) {
    const image = (product.images || [])[0];
    if (!image) return '<div class="product-image-fallback" aria-hidden="true">AirT</div>';
    return `<img src="${escapeHtml(latestV5AssetUrl(image))}" data-fallback="${escapeHtml(imageUrl(image))}" alt="${escapeHtml(product.title)}" loading="lazy" decoding="async" onerror="if(this.dataset.fallback){this.src=this.dataset.fallback;this.dataset.fallback='';}else{this.hidden=true;this.parentElement.classList.add('image-missing');}">`;
  }
  function renderCatalog() {
    const products = visibleProducts();
    const grid = $('#product-grid');
    const count = $('#catalog-total');
    const active = $('#active-filter');
    const clear = $('#clear-search');
    const reset = $('#reset-filters');
    if (!grid) return;
    if (active) active.textContent = `${CATEGORY_NAMES[state.category] || CATEGORY_NAMES.all}${state.query ? ` · Поиск: «${state.query}»` : ''}`;
    if (clear) clear.hidden = !state.query;
    if (reset) reset.hidden = state.category === 'all' && !state.query && state.sort === 'relevance';
    $$('[data-category]').forEach(button => button.classList.toggle('is-active', button.dataset.category === state.category));
    if (count) count.textContent = `Показано ${countLabel(products.length)}`;
    if (!products.length) {
      grid.innerHTML = `<div class="empty-catalog"><b>${state.query ? 'По этому запросу ничего не найдено' : `В разделе «${escapeHtml(CATEGORY_NAMES[state.category] || 'Все товары')}» пока нет опубликованных позиций`}</b><span>${state.query ? 'Проверьте артикул, уберите часть символов или отправьте список на уточнение.' : 'Можно отправить артикул или модель инструмента — уточним доступный ассортимент.'}</span><a class="text-action" href="#quick-order">Отправить запрос →</a></div>`;
      return;
    }
    grid.innerHTML = products.map(product => {
      const inCompare = state.compare.includes(product.id);
      const favorite = state.favorites.includes(product.id);
      const attributes = (product.attributes || []).filter(attribute => attribute.value !== null && attribute.value !== '' && attribute.verification !== 'missing').slice(0, 3);
      const specs = attributes.map(attribute => `<span class="spec-chip">${escapeHtml(attribute.name)}: ${escapeHtml(attribute.value)}${attribute.unit ? ` ${escapeHtml(attribute.unit)}` : ''}</span>`).join('');
      return `<article class="product-card" data-product-id="${escapeHtml(product.id)}">
        <div class="product-card-media">${imageMarkup(product)}<span class="product-brand-tag">${escapeHtml(product.brand || 'AirT')}</span><button class="product-fav ${favorite ? 'is-active' : ''}" type="button" data-action="favorite" data-id="${escapeHtml(product.id)}" aria-label="${favorite ? 'Убрать из избранного' : 'Добавить в избранное'}">${favorite ? '♥' : '♡'}</button></div>
        <div class="product-card-body"><div class="product-meta"><b>${escapeHtml(product.sku)}</b><span>${escapeHtml(product.stapleType || CATEGORY_NAMES[product.category] || 'Товар')}</span></div>
          <h3>${escapeHtml(product.title)}</h3><p class="product-description">${escapeHtml(product.shortDescription || product.description || '')}</p>
          <div class="product-specs">${specs || `<span class="spec-chip">${escapeHtml(identityText(product))}</span>`}</div>
          <div class="product-card-footer"><div><b class="product-price">${escapeHtml(priceText(product))}</b><small>${escapeHtml(availabilityText(product))}</small></div>
          <div class="product-actions"><button type="button" data-action="add-request" data-id="${escapeHtml(product.id)}">В запрос</button><button type="button" class="${inCompare ? 'is-active' : ''}" data-action="compare" data-id="${escapeHtml(product.id)}">${inCompare ? 'В сравнении ✓' : 'Сравнить'}</button><button type="button" data-action="details" data-id="${escapeHtml(product.id)}">Подробнее</button></div></div>
        </div></article>`;
    }).join('');
    grid.setAttribute('aria-busy', 'false');
  }
  function renderCounters() {
    $('#favorites-count').textContent = state.favorites.length;
    $('#compare-count').textContent = state.compare.length;
    $('#request-count').textContent = state.rows.length;
    $('#compare-dock').hidden = state.compare.length === 0;
    $('#dock-count').textContent = state.compare.length;
    $('#request-count').textContent = state.rows.length;
  }
  function renderAll() {
    renderCategoryCounts();
    renderCatalog();
    renderCounters();
  }

  function setCatalogError(error) {
    const panel = $('#catalog-error');
    const text = $('#catalog-error-text');
    if (text) text.textContent = error || 'Проверьте подключение и повторите загрузку.';
    if (panel) panel.hidden = false;
    $('#product-grid').setAttribute('aria-busy', 'false');
    $('#product-grid').innerHTML = '<div class="empty-catalog"><b>Каталог временно недоступен</b><span>Фильтры и форма запроса остаются доступны. Можно повторить загрузку.</span><a class="text-action" href="#quick-order">Перейти к запросу по списку →</a></div>';
    $('#catalog-total').textContent = 'Каталог не загружен';
    // Do not write dashes into category controls. Preserve an explicit state.
    $$('#count-staples, #count-nails, #count-pins, #count-tools, #count-spares, #count-hoses, #count-air, #count-compressors, #count-packaging, #count-handtools, #count-other').forEach(node => { node.textContent = 'Недоступно'; });
    $('#count-all').textContent = 'Недоступно';
  }
  async function loadCatalog() {
    const grid = $('#product-grid');
    const panel = $('#catalog-error');
    if (panel) panel.hidden = true;
    if (grid) { grid.setAttribute('aria-busy', 'true'); grid.innerHTML = '<div class="catalog-loading"><span class="loading-spinner"></span><b>Загружаем каталог</b><small>Позиции появятся здесь автоматически.</small></div>'; }
    try {
      const response = await fetch(DATA_URL, { cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok) throw new Error(`data/products.json: HTTP ${response.status}`);
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error('В data/products.json ожидался массив товаров.');
      const ids = new Set();
      for (const product of data) {
        if (!product || !product.id || !product.sku || ids.has(product.id)) throw new Error('Каталог содержит пустой или повторяющийся ID товара.');
        ids.add(product.id);
      }
      state.products = data;
      state.favorites = state.favorites.filter(id => Boolean(byId(id)));
      state.compare = state.compare.filter(id => Boolean(byId(id)));
      if (state.compare.length) {
        const group = byId(state.compare[0])?.comparisonGroup;
        state.compare = state.compare.filter(id => byId(id)?.comparisonGroup === group).slice(0, 4);
      }
      writeStorage(STORAGE.favorites, state.favorites);
      writeStorage(STORAGE.compare, state.compare);
      renderAll();
      grid.setAttribute('aria-busy', 'false');
      if (panel) panel.hidden = true;
      renderFeatured();
      return true;
    } catch (error) {
      console.error('AirT v6 catalogue load failed:', error);
      setCatalogError(error.message || 'Ошибка при чтении каталога.');
      return false;
    }
  }

  async function loadSettings() {
    try {
      const response = await fetch(SETTINGS_URL, { cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok) throw new Error(`data/site.json: HTTP ${response.status}`);
      const config = await response.json();
      if (!config || Array.isArray(config) || typeof config !== 'object') throw new Error('Неверный формат data/site.json.');
      state.config = config;
      window.AirTSend?.configure(config);
      applySettings(config);
      return true;
    } catch (error) {
      console.error('AirT v6 settings load failed:', error);
      window.AirTSend?.configure({});
      $('#contact-links').innerHTML = '<span class="contact-error">Контакты временно недоступны. Обновите страницу или позвоните позже.</span>';
      return false;
    }
  }
  function applySettings(settings) {
    const region = String(settings.region || '').trim();
    const delivery = String(settings.deliveryNote || '').trim();
    $('#topline-region').textContent = [region, delivery ? 'Доставка по России' : ''].filter(Boolean).join(' · ') || 'Свяжитесь с AirT';
    $('#contact-region').textContent = region || 'Уточните у менеджера';
    $('#delivery-payment').textContent = settings.payment || 'Условия оплаты уточняются по запросу.';
    $('#delivery-note').textContent = delivery || 'Условия получения и доставки уточняются по запросу.';
    $('#price-policy').textContent = settings.prices || 'Стоимость уточняется по составу заявки.';
    const addressRow = $('#contact-address-row');
    const hoursRow = $('#contact-hours-row');
    if (addressRow) { addressRow.hidden = !settings.address; $('#contact-address').textContent = settings.address || ''; }
    if (hoursRow) { hoursRow.hidden = !settings.workingHours; $('#contact-hours').textContent = settings.workingHours || ''; }
    const links = [];
    if (settings.phone) links.push(`<a class="contact-link contact-link-phone" href="tel:${escapeHtml(String(settings.phone).replace(/[^+\d]/g,''))}"><span>Позвонить</span><b>${escapeHtml(settings.phone)}</b></a>`);
    if (settings.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.email)) links.push(`<a class="contact-link contact-link-email" href="mailto:${escapeHtml(settings.email)}"><span>Написать на email</span><b>${escapeHtml(settings.email)}</b></a>`);
    const whatsapp = String(settings.whatsappNumber || '').replace(/\D/g, '');
    if (whatsapp.length >= 10 && whatsapp.length <= 15) links.push(`<a class="contact-link contact-link-whatsapp" href="https://wa.me/${whatsapp}" target="_blank" rel="noopener noreferrer"><span>WhatsApp</span><b>Открыть чат →</b></a>`);
    $('#contact-links').innerHTML = links.length ? links.join('') : '<span class="contact-error">Контактные данные пока не опубликованы.</span>';
  }


  function initHeroPhoto() {
    const node = $('#hero-fixed-photo');
    if (!node) return;
    const primary = latestV5AssetUrl('assets/images/hero/hero-ring-nails.jpg');
    const fallback = imageUrl('assets/images/hero/hero-ring-nails.jpg');
    const probe = new Image();
    probe.onload = () => { node.style.backgroundImage = `url("${primary}")`; };
    probe.onerror = () => { node.style.backgroundImage = `url("${fallback}")`; };
    probe.src = primary;
  }

  // Featured product carousel: only the card image and caption change.
  function featuredProducts() {
    return FEATURED_SKUS.map(sku => bySku(sku)).filter(Boolean);
  }
  function renderFeatured() {
    const products = featuredProducts();
    const carousel = $('#featured-carousel');
    if (!carousel || !products.length) return;
    if (state.featuredIndex >= products.length) state.featuredIndex = 0;
    const product = products[state.featuredIndex];
    const image = $('#featured-image');
    const source = (product.images || [])[0];
    if (source) { image.dataset.fallback = imageUrl(source); image.onerror = function(){ if(this.dataset.fallback){this.src=this.dataset.fallback;this.dataset.fallback='';} }; image.src = latestV5AssetUrl(source); }
    image.alt = product.title || product.sku;
    $('#featured-title').textContent = product.title || product.sku;
    const attrs = (product.attributes || []).filter(item => item.value !== null && item.value !== '').slice(0, 2);
    $('#featured-description').textContent = attrs.length
      ? attrs.map(item => `${item.value}${item.unit ? ` ${item.unit}` : ''}`).join(' · ')
      : identityText(product);
    $('#featured-counter').textContent = `${state.featuredIndex + 1} / ${products.length}`;
    $$('#featured-dots [data-slide]').forEach((dot, index) => {
      dot.classList.toggle('is-active', index === state.featuredIndex);
      if (index === state.featuredIndex) dot.setAttribute('aria-current', 'true'); else dot.removeAttribute('aria-current');
    });
  }
  function setRotation(active) {
    state.rotationActive = Boolean(active);
    clearInterval(state.rotationTimer);
    state.rotationTimer = null;
    const button = $('#featured-rotation');
    if (button) {
      button.textContent = state.rotationActive ? 'Ⅱ' : '▶';
      button.setAttribute('aria-pressed', String(!state.rotationActive));
      button.setAttribute('aria-label', state.rotationActive ? 'Приостановить смену изображений' : 'Возобновить смену изображений');
    }
    if (state.rotationActive && !document.hidden) {
      state.rotationTimer = setInterval(() => {
        const products = featuredProducts();
        if (!products.length) return;
        state.featuredIndex = (state.featuredIndex + 1) % products.length;
        renderFeatured();
      }, 6500);
    }
  }
  function initFeaturedCarousel() {
    const carousel = $('#featured-carousel');
    if (!carousel) return;
    $('#featured-prev').addEventListener('click', () => moveFeatured(-1));
    $('#featured-next').addEventListener('click', () => moveFeatured(1));
    $('#featured-dots').addEventListener('click', event => {
      const dot = event.target.closest('[data-slide]');
      if (!dot) return;
      state.featuredIndex = Number(dot.dataset.slide) || 0;
      renderFeatured();
    });
    $('#featured-rotation').addEventListener('click', () => setRotation(!state.rotationActive));
    carousel.addEventListener('mouseenter', () => { if (state.rotationActive) setRotation(false); });
    carousel.addEventListener('focusin', () => { if (state.rotationActive) setRotation(false); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && state.rotationActive) setRotation(false); });
    setRotation(state.rotationActive);
  }
  function moveFeatured(direction) {
    const products = featuredProducts();
    if (!products.length) return;
    state.featuredIndex = (state.featuredIndex + direction + products.length) % products.length;
    renderFeatured();
  }

  function statusKind(row) {
    if (row.status === 'matched') return 'is-exact';
    if (['unknown', 'confusable', 'quantity_invalid'].includes(row.status)) return 'is-unknown';
    return 'is-review';
  }
  function reclassify(row) {
    const quantity = String(row.quantity || '').trim();
    const quantityInvalid = Boolean(quantity) && !AirTParser.isPositiveInt(quantity);
    const classified = AirTParser.classify({ ...row, quantity, quantityRaw: quantityInvalid ? quantity : '', quantityInvalid }, state.products);
    if (row.manualMappedFrom) classified.manualMappedFrom = row.manualMappedFrom;
    return classified;
  }
  function summarizeRows() {
    const summary = { total: state.rows.length, matched: 0, review: 0, unknown: 0, duplicates: 0 };
    state.rows.forEach(row => {
      if (row.duplicate) summary.duplicates++;
      if (row.status === 'matched') summary.matched++;
      else if (['catalog_review', 'known_review'].includes(row.status)) summary.review++;
      else summary.unknown++;
    });
    return summary;
  }
  function rowStatus(row, index = 0) {
    const duplicate = row.duplicate ? `<span class="duplicate-label">${row.duplicateOccurrence ? 'Повторная строка — сохранена' : 'В списке есть повтор — сохранён'}</span>` : '';
    const note = row.comment ? `<small>${escapeHtml(row.comment)}</small>` : '';
    const mapped = row.manualMappedFrom ? `<span class="manual-map-note">Сопоставлено вручную: ${escapeHtml(row.manualMappedFrom)} → ${escapeHtml(row.code)}. Исходная строка сохранена.</span>` : '';
    const suggestion = ['unknown','confusable'].includes(row.status) ? `<button type="button" class="row-suggest" data-action="suggest" data-row-index="${index}">Найти вариант</button>` : '';
    return `<strong>${escapeHtml(row.label)}</strong>${duplicate}${note}${mapped}${suggestion}`;
  }
  function reclassifyAllRows() {
    state.rows = state.rows.map(reclassify);
    const counts = new Map();
    state.rows.forEach(row => { const key = normalize(row.code); if (key) counts.set(key, (counts.get(key) || 0) + 1); });
    const seen = new Set();
    state.rows.forEach(row => {
      const key = normalize(row.code);
      row.duplicate = Boolean(key && counts.get(key) > 1);
      row.duplicateOccurrence = Boolean(key && seen.has(key));
      if (key) seen.add(key);
    });
  }

  function editDistance(a, b) {
    a = normalize(a); b = normalize(b);
    if (a === b) return 0;
    const row = Array.from({length: b.length + 1}, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let previous = row[0]; row[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const old = row[j];
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
        previous = old;
      }
    }
    return row[b.length];
  }
  function suggestCandidates(code) {
    const source = normalize(code);
    return publishedProducts().map(product => ({product, distance: editDistance(source, product.sku)}))
      .filter(item => item.distance <= (source.length < 6 ? 1 : 2))
      .sort((a,b) => a.distance - b.distance || a.product.sku.localeCompare(b.product.sku))
      .slice(0, 5);
  }
  function openSuggestions(index) {
    const row = state.rows[index];
    if (!row) return;
    const candidates = suggestCandidates(row.code);
    const content = $('#suggest-content');
    content.innerHTML = `<p class="eyebrow">ПРОВЕРКА АРТИКУЛА</p><h2>Похожее обозначение</h2><p class="modal-intro">Исходная строка «${escapeHtml(row.raw)}» сохранена. Ниже только возможные совпадения — сайт не исправляет артикул автоматически.</p>${candidates.length ? candidates.map(({product,distance}) => `<div class="suggest-row"><div><b>${escapeHtml(product.sku)}</b><small>${escapeHtml(product.title)} · отличие ${distance}</small></div><button type="button" data-suggest-product="${escapeHtml(product.id)}" data-suggest-row="${index}">Выбрать</button></div>`).join('') : '<p class="modal-intro">Близких артикулов в опубликованном каталоге нет. Оставьте строку без изменений и отправьте её на проверку.</p>'}<div class="detail-actions"><button type="button" class="button button-outline" data-close-dialog>Закрыть</button></div>`;
    const dialog = $('#suggest-dialog'); if (!dialog.open) dialog.showModal();
    $$('[data-suggest-product]', content).forEach(button => button.addEventListener('click', () => {
      const target = state.rows[Number(button.dataset.suggestRow)]; const product = byId(button.dataset.suggestProduct);
      if (!target || !product) return;
      target.manualMappedFrom = target.code; target.code = product.sku; target.productId = product.id;
      renderOrderRows(); dialog.close(); toast(`Артикул сопоставлен с ${product.sku}. Исходная строка сохранена.`);
    }));
  }

  function renderOrderRows() {
    reclassifyAllRows();
    $('#parsed-area').hidden = state.rows.length === 0;
    $('#parsed-count').textContent = countLabel(state.rows.length);
    const summary = summarizeRows();
    $('#parsed-summary').innerHTML = `<span>Всего строк: <b>${summary.total}</b></span><span>Точные совпадения: <b>${summary.matched}</b></span><span>Нужна сверка: <b>${summary.review}</b></span><span>Не найдены / ошибки: <b>${summary.unknown}</b></span><span>Повторы: <b>${summary.duplicates}</b></span>`;
    $('#parsed-rows').innerHTML = state.rows.map((row, index) => `<div class="parsed-row ${statusKind(row)}" data-row-index="${index}">
      <input data-field="code" aria-label="Артикул строки ${index + 1}" value="${escapeHtml(row.code)}">
      <input data-field="quantity" aria-label="Количество строки ${index + 1}" inputmode="numeric" value="${escapeHtml(row.quantity)}" placeholder="Кол-во">
      <span class="row-status">${rowStatus(row,index)}</span>
      <button class="row-delete" type="button" data-action="delete-row" aria-label="Удалить строку">×</button>
      <span class="row-source">Исходная строка: ${escapeHtml(row.raw)}</span>
    </div>`).join('');
    renderCounters();
  }
  function parseBulkList() {
    const raw = $('#bulk-input').value;
    if (!raw.trim()) return toast('Вставьте список позиций или выберите файл.');
    state.rawSource = raw;
    state.rows = AirTParser.parseLines(raw, state.products);
    renderOrderRows();
    $('#parsed-area').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function addProductToRequest(product) {
    const source = `${product.sku}\t1`;
    const parsed = AirTParser.parseLine(source, state.rows.length + 1);
    state.rows.push(AirTParser.classify(parsed, state.products));
    state.rawSource = state.rawSource ? `${state.rawSource}\n${source}` : source;
    renderOrderRows();
    toast(`${product.sku} добавлен в запрос.`);
  }

  function currentListRecord(title) {
    return { title, createdAt: new Date().toISOString(), rawSource: state.rawSource, rows: state.rows.map(row => ({ code: row.code, quantity: row.quantity, raw: row.raw, comment: row.comment || '', manualMappedFrom: row.manualMappedFrom || '' })) };
  }
  function persistSavedLists() { writeStorage(STORAGE.savedLists, state.savedLists); }
  function openSaveList() {
    if (!state.rows.length) return toast('Сначала разберите список позиций.');
    $('#saved-list-title').value = '';
    const dialog = $('#save-list-dialog'); if (!dialog.open) dialog.showModal();
    $('#saved-list-title').focus();
  }
  function renderSavedLists() {
    const holder = $('#saved-lists-content');
    if (!state.savedLists.length) { holder.innerHTML = '<p class="eyebrow">СОХРАНЁННЫЕ СПИСКИ</p><h2>Повторные заказы</h2><p class="modal-intro">Здесь появятся списки, сохранённые в этом браузере.</p>'; }
    else { holder.innerHTML = `<p class="eyebrow">СОХРАНЁННЫЕ СПИСКИ</p><h2>Повторные заказы</h2><p class="modal-intro">Списки хранятся только в этом браузере. Для переноса используйте ссылку или скачайте список.</p>${state.savedLists.map((item,index) => `<div class="saved-list-item"><div><b>${escapeHtml(item.title)}</b><small>${item.rows.length} строк · ${new Date(item.createdAt).toLocaleDateString('ru-RU')}</small></div><div class="saved-list-actions"><button type="button" data-saved-action="load" data-saved-index="${index}">Открыть</button><button type="button" data-saved-action="duplicate" data-saved-index="${index}">Копия</button><button type="button" data-saved-action="export" data-saved-index="${index}">Файл</button><button type="button" data-saved-action="delete" data-saved-index="${index}">Удалить</button></div></div>`).join('')}`; }
    const dialog = $('#saved-lists-dialog'); if (!dialog.open) dialog.showModal();
    $$('[data-saved-action]', holder).forEach(button => button.addEventListener('click', () => {
      const index = Number(button.dataset.savedIndex); const item = state.savedLists[index]; if (!item) return;
      const action = button.dataset.savedAction;
      if (action === 'load') {
        state.rows = item.rows.map((row,i) => ({...row,lineNumber:i+1,quantityRaw:'',quantityInvalid:false,comment:row.comment || ''}));
        state.rawSource = item.rawSource || item.rows.map(row=>row.raw).join('\n');
        $('#bulk-input').value = state.rawSource; reclassifyAllRows(); renderOrderRows(); dialog.close(); $('#quick-order').scrollIntoView({behavior:'smooth'}); toast(`Открыт список «${item.title}».`);
      } else if (action === 'duplicate') {
        const copy = JSON.parse(JSON.stringify(item)); copy.title += ' (копия)'; copy.createdAt = new Date().toISOString(); state.savedLists.unshift(copy); persistSavedLists(); renderSavedLists(); toast('Копия списка сохранена.');
      } else if (action === 'delete') {
        state.savedLists.splice(index,1); persistSavedLists(); renderSavedLists(); toast('Список удалён из этого браузера.');
      } else if (action === 'export') {
        downloadJson(`${safeFilename(item.title)}.airtlist`, item);
      }
    }));
  }
  function safeFilename(value) { return String(value || 'airt-list').replace(/[^a-z0-9а-яё_-]+/gi,'-').replace(/^-+|-+$/g,'').slice(0,48) || 'airt-list'; }
  function downloadJson(filename, data) {
    const blob = new Blob([JSON.stringify(data,null,2)], {type:'application/json;charset=utf-8'});
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href=url; a.download=filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1200);
  }
  function toBase64Url(value) {
    const bytes = new TextEncoder().encode(value); let binary=''; bytes.forEach(byte=>binary+=String.fromCharCode(byte));
    return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  }
  function fromBase64Url(value) {
    const base = value.replace(/-/g,'+').replace(/_/g,'/'); const padded = base + '='.repeat((4-base.length%4)%4);
    const binary = atob(padded); const bytes = Uint8Array.from(binary, ch=>ch.charCodeAt(0)); return new TextDecoder().decode(bytes);
  }
  async function shareCurrentList() {
    if (!state.rows.length) return toast('Сначала разберите список позиций.');
    const share = {v:1,items:state.rows.map(row=>({code:row.code,quantity:row.quantity}))};
    const url = new URL(location.href); url.hash = `airt-list=${toBase64Url(JSON.stringify(share))}`;
    if (url.href.length > 1800) {
      downloadJson('airt-list.airtlist', {title:'Список AirT',createdAt:new Date().toISOString(),rawSource:state.rawSource,rows:share.items.map((row,i)=>({...row,raw:state.rows[i].raw}))});
      return toast('Список слишком длинный для ссылки. Скачан файл .airtlist — передайте его коллеге.');
    }
    await copyText(url.href); toast('Ссылка на список скопирована. В ней нет контактных данных.');
  }
  function loadSharedListFromUrl() {
    const match = location.hash.match(/(?:^#|&)airt-list=([^&]+)/); if (!match) return;
    try {
      const data = JSON.parse(fromBase64Url(match[1])); if (data.v !== 1 || !Array.isArray(data.items) || data.items.length > 500) throw new Error('Формат списка не поддерживается.');
      state.rows = data.items.map((item,index) => AirTParser.classify({lineNumber:index+1,raw:`${item.code || ''}\t${item.quantity || ''}`,code:String(item.code || ''),quantity:String(item.quantity || ''),quantityRaw:'',quantityInvalid:false,comment:''},state.products));
      state.rawSource = state.rows.map(row=>row.raw).join('\n'); $('#bulk-input').value=state.rawSource; renderOrderRows();
      history.replaceState(null,'',location.pathname+location.search);
      setTimeout(()=>$('#quick-order').scrollIntoView({behavior:'smooth'}),250); toast('Список загружен из ссылки. Проверьте позиции перед отправкой.');
    } catch(error) { toast(error.message || 'Не удалось прочитать список из ссылки.'); }
  }

  function buildBulkText() {
    const summary = summarizeRows();
    const lines = [
      'AirT — запрос по списку',
      `Дата: ${new Date().toLocaleString('ru-RU')}`,
      `Всего строк: ${summary.total}; точные совпадения: ${summary.matched}; требуют сверки: ${summary.review}; не найдены / ошибки: ${summary.unknown}; повторные строки: ${summary.duplicates}`,
      '', 'ПОЗИЦИИ:'
    ];
    state.rows.forEach((row, index) => {
      lines.push(`${index + 1}. ${row.code || 'Не распознан'} · количество: ${row.quantity || 'Не указано'}`);
      lines.push(`   Статус: ${row.label}${row.duplicate ? ' · повтор сохранён' : ''}`);
      if (row.comment) lines.push(`   Комментарий: ${row.comment}`);
      if (row.manualMappedFrom) lines.push(`   Ручное сопоставление: ${row.manualMappedFrom} → ${row.code}`);
      lines.push(`   Исходная строка: ${row.raw}`);
    });
    lines.push('', 'ИСХОДНЫЙ СПИСОК БЕЗ ИЗМЕНЕНИЙ:', state.rawSource || 'Не сохранён');
    lines.push('', 'Ручные исправления применены только к итоговым строкам выше. Повторы не объединялись.');
    const note = $('#customer-note').value.trim();
    if (note) lines.push('', 'КОММЕНТАРИЙ:', note);
    return lines.join('\n');
  }
  function collectRequestFiles() {
    return [...($('#request-photos').files || [])];
  }
  function openBulkRequest() {
    if (!state.rows.length) return toast('Сначала разберите список позиций.');
    const files = collectRequestFiles();
    const check = AirTSend.validateFiles(files);
    if (!check.ok) return toast(check.error);
    const summary = summarizeRows();
    window.AirTSend.open({
      title: 'Запрос по списку',
      summary: `${countLabel(summary.total)}. В заявке сохранены исходные строки, повторы и статусы проверки.`,
      text: buildBulkText(), files,
      customer: $('#customer-name')?.value.trim() || '',
      contact: $('#customer-contact')?.value.trim() || ''
    });
  }
  async function loadBulkFile(file) {
    if (!file) return;
    const extension = (file.name.split('.').pop() || '').toLowerCase();
    if (!['csv', 'txt', 'tsv', 'airtlist'].includes(extension)) return toast('Поддерживаются CSV, TXT, TSV и файлы списка AirT (.airtlist). XLSX сохраните как CSV UTF-8 или вставьте ячейки из Excel.');
    if (file.size > 5 * 1024 * 1024) return toast('Файл списка должен быть меньше 5 МБ.');
    try {
      const contents = await file.text();
      if (!contents.trim()) return toast('Выбранный файл пуст.');
      if (extension === 'airtlist') {
        const saved = JSON.parse(contents);
        if (!Array.isArray(saved.rows)) throw new Error('В файле нет списка позиций.');
        state.rows = saved.rows.map((row,index)=>({...row,lineNumber:index+1,quantityRaw:'',quantityInvalid:false,comment:row.comment||''}));
        state.rawSource = String(saved.rawSource || state.rows.map(row=>row.raw||`${row.code}\t${row.quantity}`).join('\n'));
        $('#bulk-input').value = state.rawSource; reclassifyAllRows(); renderOrderRows();
      } else { $('#bulk-input').value = contents; parseBulkList(); }
      $('#bulk-file-status').textContent = `Загружен файл: ${file.name} · ${(file.size / 1024).toFixed(0)} КБ. Проверьте позиции.`;
    } catch { toast('Не удалось прочитать файл. Сохраните его как CSV UTF-8 или TXT.'); }
  }
  function initBulkDrop() {
    const zone = $('#bulk-drop');
    const input = $('#bulk-file');
    zone.addEventListener('keydown', event => { if (['Enter', ' '].includes(event.key)) { event.preventDefault(); input.click(); } });
    input.addEventListener('change', () => loadBulkFile(input.files?.[0]));
    ['dragenter', 'dragover'].forEach(type => zone.addEventListener(type, event => { event.preventDefault(); zone.classList.add('is-over'); }));
    ['dragleave', 'drop'].forEach(type => zone.addEventListener(type, event => { event.preventDefault(); zone.classList.remove('is-over'); }));
    zone.addEventListener('drop', event => {
      const file = event.dataTransfer?.files?.[0];
      if (file) loadBulkFile(file);
    });
  }

  function toggleFavorite(id) {
    state.favorites = state.favorites.includes(id) ? state.favorites.filter(item => item !== id) : [...state.favorites, id];
    writeStorage(STORAGE.favorites, state.favorites);
    renderCatalog(); renderCounters();
  }
  function toggleCompare(id) {
    const product = byId(id);
    if (!product) return;
    const result = AirTCatalog.toggleSelection(state.compare, product, state.products, 4);
    if (!result.ok) return toast(result.reason);
    state.compare = result.ids;
    writeStorage(STORAGE.compare, state.compare);
    renderCatalog(); renderCounters();
    toast(result.action === 'added' ? 'Позиция добавлена в сравнение.' : 'Позиция удалена из сравнения.');
  }
  function openCompare() {
    if (state.compare.length < 2) return toast('Добавьте ещё одну позицию из той же группы.');
    const products = state.compare.map(byId).filter(Boolean);
    const result = AirTCatalog.comparisonRows(products);
    if (!result.ok) return toast(result.reason);
    $('#compare-dialog-content').innerHTML = `<p class="eyebrow">СРАВНЕНИЕ ТОВАРОВ</p><h2>Сопоставление характеристик</h2><p class="modal-intro">Сравниваются только позиции одной группы. Отсутствующие параметры показаны явно, без предположений.</p>
      <div class="compare-table-wrap"><table class="compare-table"><thead><tr><th>Характеристика</th>${products.map(product => `<th>${escapeHtml(product.sku)}<small>${escapeHtml(product.title)}</small></th>`).join('')}</tr></thead><tbody>${result.rows.map(row => `<tr><th>${escapeHtml(row.label)}</th>${row.values.map(value => `<td>${escapeHtml(value.value)}<small class="compare-source">${escapeHtml(value.source)}</small></td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <div class="detail-actions"><button class="button button-red" type="button" id="compare-to-request">Добавить выбранные в запрос</button><button class="button button-outline" type="button" id="compare-clear">Очистить сравнение</button></div>`;
    const dialog = $('#compare-dialog');
    if (!dialog.open) dialog.showModal();
    $('#compare-to-request').addEventListener('click', () => {
      products.forEach(product => { if (!state.rows.some(row => normalize(row.code) === normalize(product.sku))) addProductToRequest(product); });
      dialog.close();
      $('#quick-order').scrollIntoView({ behavior: 'smooth' });
    });
    $('#compare-clear').addEventListener('click', () => { state.compare = []; writeStorage(STORAGE.compare, []); renderCatalog(); renderCounters(); dialog.close(); });
  }
  function openProduct(product) {
    if (!product) return;
    const attributes = product.attributes || [];
    $('#product-dialog-content').innerHTML = `<div class="product-detail-layout"><div class="product-detail-image">${imageMarkup(product)}</div><div><span class="detail-sku">${escapeHtml(product.sku)}</span><h2>${escapeHtml(product.title)}</h2><p class="detail-description">${escapeHtml(product.description || product.shortDescription || '')}</p><p><b>${escapeHtml(priceText(product))}</b> · ${escapeHtml(availabilityText(product))}</p><table class="detail-specs"><tbody>${attributes.map(attribute => `<tr><td>${escapeHtml(attribute.name)}</td><td>${attribute.value === null || attribute.value === '' ? 'Не указано' : `${escapeHtml(attribute.value)}${attribute.unit ? ` ${escapeHtml(attribute.unit)}` : ''}`}<small class="detail-source">${escapeHtml(attribute.source || 'Источник не указан')}</small></td></tr>`).join('')}</tbody></table><p class="detail-source">${escapeHtml(identityText(product))}</p><div class="detail-actions"><button class="button button-red" type="button" id="detail-add-request">Добавить в запрос</button><button class="button button-outline" type="button" id="detail-compat">Проверить совместимость</button></div></div></div>`;
    const dialog = $('#product-dialog');
    if (!dialog.open) dialog.showModal();
    $('#detail-add-request').addEventListener('click', () => { addProductToRequest(product); dialog.close(); $('#quick-order').scrollIntoView({ behavior: 'smooth' }); });
    $('#detail-compat').addEventListener('click', () => { $('#compat-form [name="fastener"]').value = product.sku; dialog.close(); $('#compat-dialog').showModal(); });
  }
  function openList(kind) {
    const isFavorites = kind === 'favorites';
    const items = isFavorites ? state.favorites.map(byId).filter(Boolean) : state.rows;
    const title = isFavorites ? 'Избранные товары' : 'Ваш запрос';
    $('#list-dialog-content').innerHTML = `<p class="eyebrow">AirT</p><h2>${title}</h2>${items.length ? (isFavorites ? items.map(product => `<div class="list-product"><div><b>${escapeHtml(product.title)}</b><small>${escapeHtml(product.sku)}</small></div><span>${escapeHtml(priceText(product))}</span><button type="button" data-list-add="${escapeHtml(product.id)}">В запрос</button></div>`).join('') : items.map((row,index) => `<div class="list-product"><div><b>${escapeHtml(row.code)}</b><small>${escapeHtml(row.label)}</small></div><input data-list-qty="${index}" value="${escapeHtml(row.quantity)}" inputmode="numeric" aria-label="Количество ${escapeHtml(row.code)}"><button type="button" data-list-delete="${index}">×</button></div>`).join('')) : '<p class="modal-intro">Пока ничего не добавлено.</p>'}<div class="detail-actions"><button class="button button-red" type="button" id="list-to-order">Перейти к списку</button><button class="button button-outline" type="button" data-close-dialog>Закрыть</button></div>`;
    const dialog = $('#list-dialog');
    if (!dialog.open) dialog.showModal();
    $$('[data-list-add]', dialog).forEach(button => button.addEventListener('click', () => { const product = byId(button.dataset.listAdd); if (product) addProductToRequest(product); }));
    $$('[data-list-delete]', dialog).forEach(button => button.addEventListener('click', () => { state.rows.splice(Number(button.dataset.listDelete), 1); renderOrderRows(); dialog.close(); }));
    $$('[data-list-qty]', dialog).forEach(input => input.addEventListener('change', () => { const row = state.rows[Number(input.dataset.listQty)]; if (!row) return; row.quantity = input.value; renderOrderRows(); }));
    $('#list-to-order').addEventListener('click', () => { if (isFavorites) items.forEach(addProductToRequest); dialog.close(); $('#quick-order').scrollIntoView({ behavior: 'smooth' }); });
  }

  function openFormPayload(form, title) {
    const data = new FormData(form);
    const files = [...(form.querySelector('[name="attachments"]')?.files || [])];
    const lines = [title, `Дата: ${new Date().toLocaleString('ru-RU')}`];
    let customer = '';
    let contact = '';
    for (const [key, value] of data.entries()) {
      if (key === 'attachments' || value instanceof File) continue;
      if (key === 'customer' || key === 'organization') { customer = String(value).trim(); continue; }
      if (key === 'contact') { contact = String(value).trim(); continue; }
      lines.push(`${key}: ${String(value).trim() || 'Не указано'}`);
    }
    lines.push(`Организация / имя: ${customer || 'Не указано'}`);
    lines.push(`Контакт для ответа: ${contact || 'Не указан'}`);
    lines.push('', 'Совместимость, приём в ремонт, стоимость и сроки подтверждаются специалистом по конкретной позиции.');
    return { title, summary: 'Запрос будет передан владельцу AirT. Ответ поступит по указанному контакту.', text: lines.join('\n'), files, customer, contact };
  }

  function initEvents() {
    $('#mobile-menu-toggle').addEventListener('click', () => {
      const nav = $('#main-nav');
      const open = !nav.classList.contains('is-open');
      nav.classList.toggle('is-open', open);
      $('#mobile-menu-toggle').setAttribute('aria-expanded', String(open));
    });
    $$('#main-nav a').forEach(link => link.addEventListener('click', () => {
      $('#main-nav').classList.remove('is-open'); $('#mobile-menu-toggle').setAttribute('aria-expanded', 'false');
    }));
    $('#header-search').addEventListener('input', event => { state.query = event.target.value; $('#catalog-search').value = state.query; renderCatalog(); });
    $('#header-search').addEventListener('keydown', event => { if (event.key === 'Enter') $('#catalog').scrollIntoView({ behavior: 'smooth' }); });
    $('#catalog-search').addEventListener('input', event => { state.query = event.target.value; $('#header-search').value = state.query; renderCatalog(); });
    $('#clear-search').addEventListener('click', () => { state.query = ''; $('#catalog-search').value = ''; $('#header-search').value = ''; renderCatalog(); });
    $('#sort-select').addEventListener('change', event => { state.sort = event.target.value; renderCatalog(); });
    $('#category-all').addEventListener('click', () => { state.category = 'all'; renderCatalog(); });
    $('#featured-categories').addEventListener('click', event => { const card = event.target.closest('[data-category]'); if (card) { state.category = card.dataset.category; renderCatalog(); $('#catalog').scrollIntoView({ behavior: 'smooth' }); } });
    $('#secondary-categories').addEventListener('click', event => { const button = event.target.closest('[data-category]'); if (button) { state.category = button.dataset.category; renderCatalog(); $('#catalog').scrollIntoView({ behavior: 'smooth' }); } });
    $('#reset-filters').addEventListener('click', () => { state.category = 'all'; state.query = ''; state.sort = 'relevance'; $('#catalog-search').value = ''; $('#header-search').value = ''; $('#sort-select').value = 'relevance'; renderCatalog(); });
    $('#catalog-retry').addEventListener('click', loadCatalog);
    $('#product-grid').addEventListener('click', event => {
      const button = event.target.closest('[data-action]');
      if (!button) return;
      const product = byId(button.dataset.id);
      if (!product) return;
      if (button.dataset.action === 'favorite') toggleFavorite(product.id);
      if (button.dataset.action === 'compare') toggleCompare(product.id);
      if (button.dataset.action === 'details') openProduct(product);
      if (button.dataset.action === 'add-request') { addProductToRequest(product); $('#quick-order').scrollIntoView({ behavior: 'smooth' }); }
    });
    $('#favorites-open').addEventListener('click', () => openList('favorites'));
    $('#request-open').addEventListener('click', () => openList('request'));
    $('#compare-open').addEventListener('click', openCompare);
    $('#dock-compare').addEventListener('click', openCompare);
    $('#dock-clear').addEventListener('click', () => { state.compare = []; writeStorage(STORAGE.compare, []); renderCatalog(); renderCounters(); });

    $('#parse-list').addEventListener('click', parseBulkList);
    $('#clear-list').addEventListener('click', () => {
      state.rows = []; state.rawSource = ''; $('#bulk-input').value = ''; $('#customer-note').value = ''; $('#request-photos').value = '';
      $('#bulk-file-status').textContent = 'Таблицу Excel можно также скопировать и вставить прямо в поле.';
      renderOrderRows();
    });
    $('#parsed-rows').addEventListener('input', event => {
      const rowNode = event.target.closest('[data-row-index]');
      if (!rowNode) return;
      const row = state.rows[Number(rowNode.dataset.rowIndex)];
      if (!row) return;
      if (event.target.dataset.field === 'code') row.code = event.target.value;
      if (event.target.dataset.field === 'quantity') row.quantity = event.target.value;
      reclassifyAllRows();
      const currentRow = state.rows[Number(rowNode.dataset.rowIndex)];
      const status = rowNode.querySelector('.row-status');
      if (status && currentRow) status.innerHTML = rowStatus(currentRow, Number(rowNode.dataset.rowIndex));
      if (currentRow) rowNode.className = `parsed-row ${statusKind(currentRow)}`;
      updateParsedSummaryOnly();
    });
    $('#parsed-rows').addEventListener('click', event => {
      const suggest = event.target.closest('[data-action="suggest"]');
      if (suggest) return openSuggestions(Number(suggest.dataset.rowIndex));
      const button = event.target.closest('[data-action="delete-row"]');
      if (!button) return;
      const rowNode = button.closest('[data-row-index]');
      state.rows.splice(Number(rowNode.dataset.rowIndex), 1);
      renderOrderRows();
    });
    $('#send-request').addEventListener('click', openBulkRequest);
    $('#save-list').addEventListener('click', openSaveList);
    $('#open-saved-lists').addEventListener('click', renderSavedLists);
    $('#share-list').addEventListener('click', shareCurrentList);
    $('#save-list-form').addEventListener('submit', event => {
      event.preventDefault(); const title = $('#saved-list-title').value.trim();
      if (!title) return toast('Введите название списка.');
      state.savedLists.unshift(currentListRecord(title)); state.savedLists = state.savedLists.slice(0,30); persistSavedLists();
      $('#save-list-dialog').close(); toast(`Список «${title}» сохранён в этом браузере.`);
    });
    $('#copy-request').addEventListener('click', () => {
      if (!state.rows.length) return toast('Сначала разберите список.');
      copyText(buildBulkText());
    });
    $('#request-photos').addEventListener('change', () => {
      const files = collectRequestFiles();
      $('#photo-help').textContent = files.length ? `Выбрано файлов: ${files.length} · ${(files.reduce((sum,file) => sum + file.size, 0) / 1024 / 1024).toFixed(1)} МБ.` : 'Необязательно. До 6 файлов, общий размер до 8 МБ.';
    });

    $$('[data-open-form]').forEach(button => button.addEventListener('click', () => {
      const form = $(`#${button.dataset.openForm}`);
      const dialog = form?.closest('dialog');
      if (dialog && !dialog.open) dialog.showModal();
    }));
    ['compat', 'repair', 'task'].forEach(kind => {
      const form = $(`#${kind}-form`);
      const title = ({ compat: 'Запрос на проверку совместимости AirT', repair: 'Предварительный запрос на ремонт AirT', task: 'Индивидуальный запрос AirT' })[kind];
      form.addEventListener('submit', event => {
        event.preventDefault();
        const payload = openFormPayload(form, title);
        const check = AirTSend.validateFiles(payload.files);
        if (!check.ok) return toast(check.error);
        const opened = AirTSend.open(payload);
        if (opened) { form.reset(); form.closest('dialog')?.close(); }
      });
    });
    document.addEventListener('click', event => {
      const close = event.target.closest('[data-close-dialog]');
      if (close) close.closest('dialog')?.close();
    });
  }
  function updateParsedSummaryOnly() {
    const summary = summarizeRows();
    $('#parsed-count').textContent = countLabel(summary.total);
    $('#parsed-summary').innerHTML = `<span>Всего строк: <b>${summary.total}</b></span><span>Точные совпадения: <b>${summary.matched}</b></span><span>Нужна сверка: <b>${summary.review}</b></span><span>Не найдены / ошибки: <b>${summary.unknown}</b></span><span>Повторы: <b>${summary.duplicates}</b></span>`;
    renderCounters();
  }
  async function copyText(value) {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
      else if (!fallbackCopy(value)) throw new Error('copy unavailable');
      toast('Скопировано в буфер обмена.'); return true;
    } catch { toast('Не удалось скопировать. Разрешите доступ к буферу обмена или скачайте список файлом.'); return false; }
  }
  function fallbackCopy(value) {
    const field = document.createElement('textarea'); field.value = value; document.body.appendChild(field); field.select();
    const ok = document.execCommand('copy'); field.remove(); return ok;
  }

  function initCloseButtons() {
    $$('[data-close-dialog]').forEach(button => button.addEventListener('click', () => button.closest('dialog')?.close()));
  }
  function init() {
    $('#current-year').textContent = new Date().getFullYear();
    initEvents();
    initBulkDrop();
    initFeaturedCarousel();
    initHeroPhoto();
    initCloseButtons();
    // Configuration and catalogue are independent: a mail endpoint failure never blocks product browsing.
    loadSettings();
    loadCatalog().then(ok => { if (ok) loadSharedListFromUrl(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { categoryCounts, plural, visibleProducts: products => products || [] };
  }
})();

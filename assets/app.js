(() => {
  'use strict';

  const STORAGE = {
    favorites: 'dyadyaLesha.favorites.v1',
    compare: 'dyadyaLesha.compare.v1',
    request: 'dyadyaLesha.request.v1'
  };

  const state = {
    products: [],
    category: 'all',
    query: '',
    sort: 'relevance',
    listTab: 'request'
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const safeParse = (key) => {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };
  const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));
  const getList = (type) => safeParse(STORAGE[type]);
  const setList = (type, value) => { save(STORAGE[type], value); updateCounters(); };
  const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const formatPrice = (product) => {
    if (typeof product.price !== 'number' || !Number.isFinite(product.price)) return 'Уточнить цену';
    try { return new Intl.NumberFormat('ru-RU', { style: 'currency', currency: product.currency || 'RUB', maximumFractionDigits: 0 }).format(product.price); }
    catch { return `${product.price} ${product.currency || ''}`.trim(); }
  };
  const byId = (id) => state.products.find((product) => product.id === id);

  function toast(message) {
    const node = $('#toast');
    if (!node) return;
    node.textContent = message;
    node.classList.add('is-visible');
    window.clearTimeout(toast.timeout);
    toast.timeout = window.setTimeout(() => node.classList.remove('is-visible'), 2800);
  }

  function updateCounters() {
    $('#favorites-count').textContent = getList('favorites').length;
    $('#compare-count').textContent = getList('compare').length;
    $('#request-count').textContent = getList('request').length;
    $('#tab-request-count').textContent = getList('request').length;
    $('#tab-favorites-count').textContent = getList('favorites').length;
    $('#tab-compare-count').textContent = getList('compare').length;
  }

  function renderProducts() {
    const grid = $('#product-grid');
    const needle = state.query.trim().toLocaleLowerCase('ru-RU');
    let products = state.products.filter((product) => product.published !== false);

    if (state.category !== 'all') products = products.filter((product) => product.category === state.category);
    if (needle) {
      products = products.filter((product) => {
        const haystack = [product.title, product.brand, product.model, product.sku, product.shortDescription]
          .filter(Boolean).join(' ').toLocaleLowerCase('ru-RU');
        return haystack.includes(needle);
      });
    }

    if (state.sort === 'title') products.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'ru'));
    if (state.sort === 'price-asc') products.sort((a, b) => (a.price ?? Number.POSITIVE_INFINITY) - (b.price ?? Number.POSITIVE_INFINITY));
    if (state.sort === 'price-desc') products.sort((a, b) => (b.price ?? -1) - (a.price ?? -1));

    $('#catalog-count').textContent = state.products.length ? `Показано ${products.length} из ${state.products.filter((item) => item.published !== false).length}` : 'Каталог готовится к наполнению';
    $('#active-filter-label').textContent = state.category === 'all' ? 'Все категории' : (categoryNames[state.category] || 'Выбранная категория');
    $('#clear-search').hidden = !state.query;

    if (!products.length) {
      const heading = state.products.length ? 'По этому запросу ничего не найдено' : 'Здесь появится ваш ассортимент';
      const copy = state.products.length ? 'Проверьте модель, артикул или выбранную категорию.' : 'Добавьте реальные карточки в data/products.json. Интерфейс каталога уже готов к наполнению.';
      grid.innerHTML = `<div class="catalog-empty"><div class="empty-symbol">⌕</div><h3>${heading}</h3><p>${copy}</p><button class="text-link" type="button" id="empty-reset">Сбросить фильтры <span>↗</span></button></div>`;
      $('#empty-reset')?.addEventListener('click', resetFilters);
      return;
    }

    grid.innerHTML = products.map((product) => {
      const isFavorite = getList('favorites').includes(product.id);
      const isCompared = getList('compare').includes(product.id);
      const image = product.images?.[0] ? `<img src="${escapeHtml(product.images[0])}" alt="${escapeHtml(product.title)}" loading="lazy">` : `<div class="product-placeholder"><span>DL</span><small>${escapeHtml(product.category || 'CATALOG')}</small></div>`;
      const specs = Object.entries(product.attributes || {}).slice(0, 2).map(([key, value]) => `<span>${escapeHtml(key)}: ${escapeHtml(typeof value === 'object' ? `${value.value ?? ''} ${value.unit ?? ''}` : value)}</span>`).join('');
      return `<article class="product-card" data-product="${escapeHtml(product.id)}">
        <div class="product-image">${image}<button class="product-heart ${isFavorite ? 'is-active' : ''}" data-action="favorite" data-id="${escapeHtml(product.id)}" type="button" aria-label="${isFavorite ? 'Убрать из избранного' : 'В избранное'}">♡</button></div>
        <div class="product-meta"><span>${escapeHtml(product.brand || 'Бренд не указан')}</span><span>${escapeHtml(product.sku || product.model || '')}</span></div>
        <h3>${escapeHtml(product.title || 'Без названия')}</h3><p class="product-description">${escapeHtml(product.shortDescription || '')}</p>
        <div class="product-specs">${specs}</div>
        <div class="product-card__bottom"><strong>${formatPrice(product)}</strong><button class="add-to-request" type="button" data-action="request" data-id="${escapeHtml(product.id)}">В запрос +</button></div>
        <div class="product-card__actions"><button type="button" data-action="details" data-id="${escapeHtml(product.id)}">Подробнее</button><button type="button" data-action="compare" data-id="${escapeHtml(product.id)}">${isCompared ? 'В сравнении ✓' : 'Сравнить ⇄'}</button></div>
      </article>`;
    }).join('');
  }

  const categoryNames = {
    'pneumatic-tools': 'Пневмоинструмент',
    fasteners: 'Крепёж и расходники',
    'air-preparation': 'Подготовка воздуха',
    fittings: 'Фитинги и рукава',
    compressors: 'Компрессорное оборудование',
    'other-equipment': 'Оборудование и оснастка'
  };

  function resetFilters() {
    state.category = 'all'; state.query = ''; state.sort = 'relevance';
    $('#site-search').value = ''; $('#sort-select').value = 'relevance';
    $$('.category-tile').forEach((tile) => tile.classList.remove('is-active'));
    renderProducts();
  }

  function toggleList(type, id) {
    const current = getList(type);
    const exists = current.includes(id);
    const next = exists ? current.filter((item) => item !== id) : [...current, id];
    if (type === 'compare' && next.length > 4) return toast('Для сравнения можно выбрать не более четырёх товаров.');
    setList(type, next);
    renderProducts();
    toast(exists ? 'Позиция удалена из списка.' : 'Позиция добавлена.');
  }

  function openList(tab = 'request') {
    state.listTab = tab;
    $$('.list-tab').forEach((item) => item.classList.toggle('is-active', item.dataset.listTab === tab));
    renderSavedList();
    $('#list-dialog').showModal();
  }

  function renderSavedList() {
    const items = getList(state.listTab).map(byId).filter(Boolean);
    const content = $('#saved-list-content');
    if (!items.length) {
      content.innerHTML = `<div class="saved-empty"><span>＋</span><h3>Пока пусто</h3><p>Добавьте товары из каталога. Список хранится локально в этом браузере.</p></div>`;
      return;
    }
    if (state.listTab === 'compare') {
      const keys = [...new Set(items.flatMap((product) => Object.keys(product.attributes || {})))];
      const header = `<div class="compare-table"><div class="compare-table__head"><b>Параметр</b>${items.map((product) => `<b>${escapeHtml(product.title)}</b>`).join('')}</div>`;
      const rows = keys.map((key) => `<div class="compare-table__row"><span>${escapeHtml(key)}</span>${items.map((product) => { const value = product.attributes?.[key]; return `<span>${escapeHtml(value === undefined ? '—' : (typeof value === 'object' ? `${value.value ?? ''} ${value.unit ?? ''}` : value))}</span>`; }).join('')}</div>`).join('');
      content.innerHTML = `${header}${rows}<div class="compare-table__row compare-table__row--price"><span>Цена</span>${items.map((product) => `<strong>${formatPrice(product)}</strong>`).join('')}</div></div>`;
      return;
    }
    content.innerHTML = items.map((product) => `<div class="saved-row"><div><b>${escapeHtml(product.title)}</b><small>${escapeHtml(product.brand || '')} ${escapeHtml(product.model || product.sku || '')}</small></div><strong>${formatPrice(product)}</strong><button type="button" data-remove-id="${escapeHtml(product.id)}" aria-label="Удалить">×</button></div>`).join('');
    if (state.listTab === 'request') {
      content.insertAdjacentHTML('beforeend', '<button class="button button--primary button--full saved-request-button" id="prepare-list-request" type="button">Подготовить заявку <span>↗</span></button>');
      $('#prepare-list-request').addEventListener('click', () => {
        const lines = items.map((item, index) => `${index + 1}. ${item.title} / ${item.model || item.sku || item.id}`);
        $('#selection-dialog').showModal();
        $('#selection-form [name="task"]').value = `Прошу уточнить цену, наличие и условия поставки по позициям:\n${lines.join('\n')}`;
        $('#list-dialog').close();
      });
    }
  }

  function openProductDetails(id) {
    const product = byId(id);
    if (!product) return;
    const attributes = Object.entries(product.attributes || {}).map(([key, value]) => `<div><dt>${escapeHtml(key)}</dt><dd>${escapeHtml(typeof value === 'object' ? `${value.value ?? ''} ${value.unit ?? ''}` : value)}</dd></div>`).join('');
    const message = `${product.title}\n${product.model || ''} ${product.sku || ''}\n${product.shortDescription || ''}`;
    const dialog = document.createElement('dialog');
    dialog.className = 'app-dialog app-dialog--product';
    dialog.innerHTML = `<form method="dialog" class="dialog-close-wrap"><button class="dialog-close" aria-label="Закрыть">×</button></form><div class="dialog-eyebrow">${escapeHtml(product.brand || 'PRODUCT')} / ${escapeHtml(product.sku || product.id)}</div><h2>${escapeHtml(product.title)}</h2><p class="dialog-intro">${escapeHtml(product.description || product.shortDescription || '')}</p><dl class="product-detail-specs">${attributes || '<div><dt>Характеристики</dt><dd>Добавьте параметры товара в файл каталога.</dd></div>'}</dl><div class="product-detail-bottom"><strong>${formatPrice(product)}</strong><button class="button button--primary" data-detail-request="${escapeHtml(product.id)}" type="button">Добавить в запрос <span>↗</span></button></div><p class="dialog-disclaimer">Наличие, стоимость, документацию и совместимость необходимо сверить с ответственным специалистом перед публикацией.</p>`;
    document.body.appendChild(dialog);
    dialog.showModal();
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
      const button = event.target.closest('[data-detail-request]');
      if (button) { const list = getList('request'); if (!list.includes(id)) setList('request', [...list, id]); dialog.close(); toast('Добавлено в список запроса.'); }
    });
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
  }

  function openSelection() {
    $('#form-result').hidden = true;
    $('#selection-form').hidden = false;
    $('#selection-dialog').showModal();
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast('Заявка скопирована.');
    } catch {
      $('#request-output').focus(); $('#request-output').select();
      toast('Выделите текст и скопируйте вручную.');
    }
  }

  async function loadCatalog() {
    try {
      const response = await fetch('data/products.json', { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!Array.isArray(data)) throw new TypeError('Catalog must be an array');
      state.products = data;
    } catch (error) {
      console.error('Catalog could not be loaded:', error);
      state.products = [];
      $('#catalog-count').textContent = 'Не удалось загрузить каталог';
    }
    renderProducts();
    updateCounters();
  }

  // Search, filters and sorting
  $('#site-search').addEventListener('input', (event) => { state.query = event.target.value; renderProducts(); });
  $('#site-search').addEventListener('keydown', (event) => { if (event.key === 'Enter') $('#catalog').scrollIntoView({ behavior: 'smooth' }); });
  $('#sort-select').addEventListener('change', (event) => { state.sort = event.target.value; renderProducts(); });
  $('#filter-reset').addEventListener('click', resetFilters);
  $('#clear-search').addEventListener('click', () => { $('#site-search').value = ''; state.query = ''; renderProducts(); });
  $$('.category-tile').forEach((tile) => tile.addEventListener('click', () => {
    state.category = tile.dataset.category;
    $$('.category-tile').forEach((item) => item.classList.toggle('is-active', item === tile));
    renderProducts(); $('#catalog').scrollIntoView({ behavior: 'smooth' });
  }));

  // Product actions are delegated because product cards are rendered from JSON.
  $('#product-grid').addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const { action, id } = button.dataset;
    if (action === 'favorite') toggleList('favorites', id);
    if (action === 'compare') toggleList('compare', id);
    if (action === 'request') {
      const current = getList('request');
      if (!current.includes(id)) setList('request', [...current, id]);
      toast('Добавлено в список запроса.');
    }
    if (action === 'details') openProductDetails(id);
  });

  // Open list dialogs
  $('#favorites-open').addEventListener('click', () => openList('favorites'));
  $('#compare-open').addEventListener('click', () => openList('compare'));
  $('#request-open').addEventListener('click', () => openList('request'));
  $$('.list-tab').forEach((tab) => tab.addEventListener('click', () => {
    state.listTab = tab.dataset.listTab;
    $$('.list-tab').forEach((item) => item.classList.toggle('is-active', item === tab));
    renderSavedList();
  }));
  $('#saved-list-content').addEventListener('click', (event) => {
    const button = event.target.closest('[data-remove-id]');
    if (!button) return;
    const key = state.listTab;
    setList(key, getList(key).filter((id) => id !== button.dataset.removeId));
    renderSavedList(); renderProducts();
  });

  // Dialog launchers
  $$('[data-open-selection]').forEach((button) => button.addEventListener('click', openSelection));
  $('#service-dialog').addEventListener('close', () => {});
  $('#service-dialog').addEventListener('click', (event) => { if (event.target === $('#service-dialog')) $('#service-dialog').close(); });
  $('#service-consult')?.addEventListener('click', () => { $('#service-dialog').close(); openSelection(); });
  $('#service-dialog-open')?.addEventListener('click', () => $('#service-dialog').showModal());
  $('[data-open-service]')?.addEventListener('click', () => $('#service-dialog').showModal());

  // Request preparation. This does not transmit data to a server.
  $('#selection-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const lines = [
      'ЗАПРОС НА ПОДБОР / ДЯДЯ ЛЁША',
      `Задача: ${formData.get('task') || ''}`,
      `Материал / работа: ${formData.get('material') || 'не указано'}`,
      `Модель / артикул: ${formData.get('model') || 'не указано'}`,
      `Ограничения: ${formData.get('constraints') || 'не указано'}`,
      `Имя: ${formData.get('name') || 'не указано'}`,
      `Контакт: ${formData.get('contact') || ''}`,
      `Список товаров: ${getList('request').map((id) => { const item = byId(id); return item ? `${item.title} (${item.sku || item.id})` : id; }).join('; ') || 'не добавлен'}`
    ];
    $('#request-output').value = lines.join('\n');
    $('#selection-form').hidden = true;
    $('#form-result').hidden = false;
  });
  $('#copy-request').addEventListener('click', () => copyText($('#request-output').value));

  // Mobile menu
  $('#mobile-menu-toggle').addEventListener('click', () => {
    const menu = $('#mobile-menu');
    const isOpen = $('#mobile-menu-toggle').getAttribute('aria-expanded') === 'true';
    $('#mobile-menu-toggle').setAttribute('aria-expanded', String(!isOpen));
    menu.hidden = isOpen;
  });
  $$('#mobile-menu a').forEach((link) => link.addEventListener('click', () => {
    $('#mobile-menu').hidden = true;
    $('#mobile-menu-toggle').setAttribute('aria-expanded', 'false');
  }));

  $('#year').textContent = new Date().getFullYear();
  updateCounters();
  loadCatalog();
})();

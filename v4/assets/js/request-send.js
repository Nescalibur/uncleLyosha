(() => {
  'use strict';

  const scriptUrl = document.currentScript && document.currentScript.src
    ? new URL(document.currentScript.src, document.baseURI)
    : new URL('assets/js/request-send.js', document.baseURI);
  const APP_BASE = new URL('../../', scriptUrl);
  const CONFIG_URL = new URL('data/site.json', APP_BASE).href;
  const MAX_FILES = 6;
  const MAX_TOTAL_BYTES = 8 * 1024 * 1024;
  const state = {
    settings: null,
    settingsLoaded: false,
    pending: null,
    iframe: null,
    nonce: '',
    timer: null,
    busy: false,
    panel: null
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));

  function toast(message) {
    const node = $('#toast');
    if (!node) return;
    node.textContent = message;
    node.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => node.classList.remove('show'), 2800);
  }

  async function loadSettings() {
    try {
      const response = await fetch(CONFIG_URL, { cache: 'no-store' });
      if (!response.ok) throw new Error(`site.json: HTTP ${response.status}`);
      const settings = await response.json();
      if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('Файл настроек имеет неверный формат.');
      state.settings = settings;
      state.settingsLoaded = true;
    } catch (error) {
      state.settings = {};
      state.settingsLoaded = true;
      console.error('AirT: настройки для отправки не загружены', error);
    }
  }

  function getEndpoint() {
    const value = String(state.settings?.submissionEndpoint || '').trim();
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.hostname !== 'script.google.com' || !/^\/macros\/s\/[^/]+\/exec\/?$/.test(url.pathname)) return '';
      return url.href;
    } catch {
      return '';
    }
  }

  function mediaType(file) {
    const type = String(file?.type || '').toLowerCase();
    if (['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'video/mp4', 'video/quicktime', 'application/pdf'].includes(type)) return type;
    const ext = String(file?.name || '').split('.').pop().toLowerCase();
    const byExt = {
      jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic',
      mp4: 'video/mp4', mov: 'video/quicktime', pdf: 'application/pdf'
    };
    return byExt[ext] || '';
  }

  function validateFiles(files) {
    const list = [...(files || [])];
    if (list.length > MAX_FILES) return { ok: false, error: `Можно приложить не более ${MAX_FILES} файлов.` };
    let total = 0;
    for (const file of list) {
      if (!mediaType(file)) return { ok: false, error: `Формат файла «${file.name}» не поддерживается. Используйте JPG, PNG, WebP, GIF, MP4, MOV или PDF.` };
      total += Number(file.size || 0);
    }
    if (total > MAX_TOTAL_BYTES) return { ok: false, error: 'Общий размер вложений не должен превышать 8 МБ.' };
    return { ok: true, files: list, total };
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const value = String(reader.result || '');
        const comma = value.indexOf(',');
        if (comma < 0) return reject(new Error(`Не удалось прочитать файл «${file.name}».`));
        resolve(value.slice(comma + 1));
      };
      reader.onerror = () => reject(new Error(`Не удалось прочитать файл «${file.name}».`));
      reader.readAsDataURL(file);
    });
  }

  function requestId() {
    if (window.crypto?.randomUUID) return `AT-${window.crypto.randomUUID()}`;
    return `AT-${Date.now()}-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
  }

  function ensureFrame() {
    if (state.iframe?.isConnected) return state.iframe;
    const iframe = document.createElement('iframe');
    iframe.name = 'airt-server-submit-frame';
    iframe.id = 'airt-server-submit-frame';
    iframe.title = 'AirT request delivery';
    iframe.hidden = true;
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);
    state.iframe = iframe;
    return iframe;
  }

  function ensurePanel() {
    const dialog = $('#send-dialog');
    if (!dialog) return null;
    if (state.panel?.isConnected && $('#airt-send-contact', state.panel)) return state.panel;
    if (state.panel?.isConnected) state.panel.remove();
    state.panel = null;

    const style = document.createElement('style');
    style.id = 'airt-direct-send-styles';
    style.textContent = `
      #airt-direct-send-panel{padding:10px 0 2px}
      #airt-direct-send-panel h2{margin-bottom:10px}
      #airt-direct-send-panel .airt-send-contact-grid{margin:18px 0 12px}
      #airt-direct-send-panel label{display:grid;gap:6px;color:#535d63;font-size:11px;font-weight:700}
      #airt-direct-send-panel input:not([type=checkbox]){height:42px;width:100%;border:1px solid #dfe2e4;border-radius:7px;padding:9px 11px;font:inherit;font-weight:400}
      #airt-direct-send-panel .airt-send-files{padding:12px 14px;margin:12px 0;background:#f4f4f2;border:1px solid #e3e5e6;border-radius:8px;color:#596168;font-size:11px;line-height:1.55}
      #airt-direct-send-panel .airt-send-consent{display:flex;align-items:flex-start;gap:9px;margin:16px 0;color:#60686e;font-size:11px;font-weight:400;line-height:1.5}
      #airt-direct-send-panel .airt-send-consent input{margin-top:2px;accent-color:#bd171f}
      #airt-direct-send-panel .airt-send-consent a{color:#bd171f;text-decoration:underline}
      #airt-direct-send-panel .airt-send-honeypot{position:absolute!important;left:-10000px!important;width:1px!important;height:1px!important;overflow:hidden!important}
      #airt-direct-send-panel .airt-send-status{min-height:18px;color:#a21c23;font-size:11px;line-height:1.5}
      #airt-direct-send-panel .airt-request-number{margin:18px 0;padding:14px;background:#f4f4f2;border-radius:8px;font-size:13px}
      #airt-direct-send-panel .airt-send-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:12px}
      #airt-direct-send-panel .modal-note{margin-top:14px}
    `;
    if (!document.getElementById(style.id)) document.head.appendChild(style);
    const panel = document.createElement('section');
    panel.id = 'airt-direct-send-panel';
    panel.className = 'airt-direct-send-panel';
    panel.innerHTML = `
      <div class="send-mark">AirT</div>
      <p class="eyebrow">ПРЯМАЯ ОТПРАВКА</p>
      <h2 id="airt-send-heading">Отправить заявку в AirT</h2>
      <p class="modal-intro" id="airt-send-summary"></p>
      <div class="form-grid airt-send-contact-grid">
        <label>Организация / имя<input id="airt-send-customer" type="text" autocomplete="organization" maxlength="160" placeholder="Необязательно"></label>
        <label>Контакт для ответа *<input id="airt-send-contact" type="text" autocomplete="email" maxlength="240" required placeholder="Телефон или email"></label>
      </div>
      <div class="airt-send-files" id="airt-send-files"></div>
      <label class="airt-send-consent"><input id="airt-send-consent" type="checkbox"><span>Согласен передать контактные данные и содержание запроса AirT для ответа на обращение. <a href="policy.html" target="_blank" rel="noopener">Условия обработки</a>.</span></label>
      <label class="airt-send-honeypot" aria-hidden="true">Оставьте это поле пустым<input id="airt-send-website" type="text" tabindex="-1" autocomplete="off"></label>
      <p class="airt-send-status" id="airt-send-status" role="status" aria-live="polite"></p>
      <div class="modal-actions airt-send-actions">
        <button class="button button-red" id="airt-send-submit" type="button">Отправить заявку <span>→</span></button>
        <button class="button button-outline" id="airt-send-cancel" type="button">Вернуться</button>
      </div>
      <p class="modal-note">Заявка будет отправлена на почту AirT напрямую с сайта. WhatsApp и почта на устройстве клиента не открываются.</p>`;
    const closeButton = dialog.querySelector('[data-close-dialog]');
    if (closeButton?.nextSibling) dialog.insertBefore(panel, closeButton.nextSibling);
    else dialog.appendChild(panel);
    state.panel = panel;

    $('#airt-send-submit', panel).addEventListener('click', submitRequest);
    $('#airt-send-cancel', panel).addEventListener('click', () => dialog.close());
    return panel;
  }

  function hideLegacyViews() {
    ['#send-choice-view', '#send-opened-view', '#send-thanks-view'].forEach(selector => {
      const node = $(selector);
      if (node) node.hidden = true;
    });
    const panel = ensurePanel();
    if (panel) panel.hidden = false;
  }

  function openDirectSend(payload) {
    const validation = validateFiles(payload.files || []);
    if (!validation.ok) return toast(validation.error);
    payload.files = validation.files;
    payload.requestId = payload.requestId || requestId();
    payload.openedAt = Date.now();
    state.pending = payload;

    const panel = ensurePanel();
    if (!panel) return toast('Не удалось открыть форму отправки. Обновите страницу.');
    hideLegacyViews();
    $('#airt-send-heading', panel).textContent = payload.title || 'Отправить заявку в AirT';
    $('#airt-send-summary', panel).textContent = `${payload.files.length ? `Прикреплено файлов: ${payload.files.length}. ` : ''}После отправки заявка сразу поступит на почту AirT.`;
    $('#airt-send-customer', panel).value = String(payload.customer || '').slice(0, 160);
    $('#airt-send-contact', panel).value = String(payload.contact || '').slice(0, 240);
    $('#airt-send-consent', panel).checked = false;
    $('#airt-send-website', panel).value = '';
    $('#airt-send-status', panel).textContent = '';
    $('#airt-send-files', panel).textContent = payload.files.length
      ? payload.files.map(file => `${file.name} · ${(file.size / 1024).toFixed(0)} КБ`).join(' • ')
      : 'Вложения не добавлены.';
    const button = $('#airt-send-submit', panel);
    button.disabled = false;
    button.textContent = 'Отправить заявку →';

    const dialog = $('#send-dialog');
    if (!dialog.open) dialog.showModal();
    setTimeout(() => $('#airt-send-contact', panel)?.focus(), 0);
  }

  function buildBulkPayload() {
    const source = $('#bulk-input')?.value || '';
    const rowNodes = $$('#parsed-rows .parsed-row');
    const rows = rowNodes.map((node, index) => {
      const code = node.querySelector('[data-field="code"]')?.value?.trim() || 'Не распознан';
      const quantity = node.querySelector('[data-field="quantity"]')?.value?.trim() || 'Не указано';
      const status = node.querySelector('.row-status')?.innerText?.trim() || 'Требует проверки';
      const raw = node.querySelector('.row-source')?.innerText?.replace(/^Исходная строка:\s*/i, '') || '';
      return `${index + 1}. ${code} · количество: ${quantity}\n   Статус: ${status}\n   Исходная строка: ${raw}`;
    });
    const summary = $('#parsed-summary')?.innerText?.trim() || '';
    const customer = $('#customer-name')?.value?.trim() || '';
    const contact = $('#customer-contact')?.value?.trim() || '';
    const note = $('#customer-note')?.value?.trim() || '';
    const text = [
      'ЗАЯВКА AirT — ЗАПРОС ПО СПИСКУ',
      `Дата: ${new Date().toLocaleString('ru-RU')}`,
      `Организация / имя: ${customer || 'Не указано'}`,
      `Контакт для ответа: ${contact || 'Не указан'}`,
      `Комментарий: ${note || 'Нет'}`,
      '', 'СВОДКА:', summary || 'Нет сводки', '', 'ПОЗИЦИИ:',
      rows.length ? rows.join('\n') : 'Список пуст.',
      '', 'ИСХОДНЫЙ СПИСОК БЕЗ ИЗМЕНЕНИЙ:', source || 'Не сохранён'
    ].join('\n');
    return {
      title: 'Запрос по списку', text, customer, contact,
      files: [...($('#request-photos')?.files || [])]
    };
  }

  function buildFormPayload(form, title) {
    const data = new FormData(form);
    const lines = [title, `Дата: ${new Date().toLocaleString('ru-RU')}`];
    for (const [key, value] of data.entries()) {
      if (key === 'attachments' || key === 'customer' || key === 'organization' || key === 'contact' || value instanceof File) continue;
      lines.push(`${key}: ${String(value).trim() || 'Не указано'}`);
    }
    const customer = String(data.get('customer') || data.get('organization') || '').trim();
    const contact = String(data.get('contact') || '').trim();
    lines.push(`Организация / имя: ${customer || 'Не указано'}`);
    lines.push(`Контакт для ответа: ${contact || 'Не указан'}`);
    lines.push('', 'Возможность приёма инструмента, совместимость, стоимость и сроки подтверждаются отдельно.');
    return {
      title, text: lines.join('\n'),
      customer,
      contact,
      replyTo: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) ? contact : '',
      files: [...(form.querySelector('[name="attachments"]')?.files || [])]
    };
  }

  function onServerMessage(event) {
    if (!state.iframe || !event.source || event.source === window) return;
    const host = (() => { try { return new URL(event.origin).hostname; } catch { return ''; } })();
    if (!(host === 'script.google.com' || host.endsWith('.googleusercontent.com'))) return;
    const data = event.data;
    if (!data || data.type !== 'AIRT_SUBMIT_RESULT' || !state.nonce || data.nonce !== state.nonce) return;
    clearTimeout(state.timer);
    state.timer = null;
    state.busy = false;

    const panel = ensurePanel();
    if (data.ok) {
      const requestNumber = escapeHtml(data.requestId || state.pending?.requestId || 'присвоен');
      panel.innerHTML = `
        <div class="send-mark">AirT</div><div class="send-check">✓</div>
        <p class="eyebrow">ЗАЯВКА ПРИНЯТА</p><h2>Спасибо за обращение!</h2>
        <p class="modal-intro">Заявка передана на почту AirT. Специалист свяжется с вами по указанному контакту.</p>
        <div class="airt-request-number">Номер заявки: <b>${requestNumber}</b></div>
        <button class="button button-red" id="airt-send-finish" type="button">Готово</button>`;
      $('#airt-send-finish', panel).addEventListener('click', () => $('#send-dialog')?.close());
      toast('Заявка отправлена в AirT.');
    } else {
      setSendError(data.message || 'Служба отправки не приняла заявку. Проверьте подключение и повторите попытку.');
    }
  }

  function setSendError(message) {
    const panel = ensurePanel();
    const status = $('#airt-send-status', panel);
    if (status) status.textContent = message;
    const button = $('#airt-send-submit', panel);
    if (button) {
      button.disabled = false;
      button.textContent = 'Повторить отправку →';
    }
    state.busy = false;
  }

  async function submitRequest() {
    if (!state.pending || state.busy) return;
    const panel = ensurePanel();
    if (!state.settingsLoaded) await loadSettings();
    const endpoint = String(state.settings?.submissionEndpoint || '').trim();
    if (!endpoint) return setSendError('Адрес обработчика не настроен в data/site.json.');
    const contact = $('#airt-send-contact', panel).value.trim();
    if (!contact) {
      $('#airt-send-contact', panel).focus();
      return setSendError('Укажите телефон или email, чтобы AirT мог ответить.');
    }
    if (!$('#airt-send-consent', panel).checked) {
      $('#airt-send-consent', panel).focus();
      return setSendError('Подтвердите согласие на обработку данных для ответа на запрос.');
    }
    if ($('#airt-send-website', panel).value.trim()) return;

    const check = validateFiles(state.pending.files);
    if (!check.ok) return setSendError(check.error);
    const button = $('#airt-send-submit', panel);
    button.disabled = true;
    button.textContent = 'Отправляем…';
    $('#airt-send-status', panel).textContent = 'Передаём заявку на почту AirT. Не закрывайте это окно.';
    state.busy = true;

    try {
      const files = await Promise.all(check.files.map(async file => ({
        name: String(file.name || 'attachment').replace(/[\\/:*?"<>|\r\n]/g, '_').slice(0, 100),
        mimeType: mediaType(file),
        base64: await fileToBase64(file)
      })));
      const nonce = window.crypto?.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      state.nonce = nonce;
      const customer = $('#airt-send-customer', panel).value.trim();
      let requestText = String(state.pending.text || '');
      const customerLine = `Организация / имя: ${customer || 'Не указано'}`;
      const contactLine = `Контакт для ответа: ${contact}`;
      if (/^Организация \/ имя:.*$/m.test(requestText)) requestText = requestText.replace(/^Организация \/ имя:.*$/m, customerLine);
      else requestText = `${customerLine}\n${requestText}`;
      if (/^Контакт для ответа:.*$/m.test(requestText)) requestText = requestText.replace(/^Контакт для ответа:.*$/m, contactLine);
      else requestText = `${requestText}\n${contactLine}`;
      const payload = {
        nonce,
        requestId: state.pending.requestId,
        title: String(state.pending.title || 'Запрос AirT').slice(0, 120),
        text: requestText.slice(0, 60000),
        contact: contact.slice(0, 240),
        replyTo: state.pending.replyTo || (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) ? contact : ''),
        consent: true,
        honeypot: '',
        clientStartedAt: Date.now() - 1500,
        files
      };
      const iframe = ensureFrame();
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = endpoint;
      form.target = iframe.name;
      form.acceptCharset = 'UTF-8';
      form.style.display = 'none';
      const input = document.createElement('input');
      input.type = 'hidden'; input.name = 'payload'; input.value = JSON.stringify(payload);
      form.appendChild(input);
      document.body.appendChild(form);
      form.submit();
      setTimeout(() => form.remove(), 1500);
      clearTimeout(state.timer);
      state.timer = setTimeout(() => setSendError('Служба отправки не ответила за 45 секунд. Заявка могла быть принята; можно безопасно повторить отправку с тем же номером.'), 45000);
    } catch (error) {
      setSendError(error?.message || 'Не удалось подготовить заявку.');
    }
  }

  function interceptBulkSend(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
    const rows = $$('#parsed-rows .parsed-row');
    if (!rows.length) return toast('Сначала добавьте позиции в запрос.');
    openDirectSend(buildBulkPayload());
  }

  function interceptForm(form, title) {
    form.addEventListener('submit', event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      const payload = buildFormPayload(form, title);
      if (!payload.contact) return toast('Укажите контакт для ответа.');
      const check = validateFiles(payload.files);
      if (!check.ok) return toast(check.error);
      openDirectSend(payload);
      form.closest('dialog')?.close();
    }, true);
  }

  function install() {
    const bulkButton = $('#send-request');
    if (bulkButton) bulkButton.addEventListener('click', interceptBulkSend, true);
    const compat = $('#compat-form');
    const repair = $('#repair-form');
    const task = $('#task-form');
    if (compat) interceptForm(compat, 'Запрос на проверку совместимости AirT');
    if (repair) interceptForm(repair, 'Предварительный запрос на ремонт AirT');
    if (task) interceptForm(task, 'Индивидуальный запрос AirT');
    window.addEventListener('message', onServerMessage);
    loadSettings();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, { once: true });
  else install();
})();

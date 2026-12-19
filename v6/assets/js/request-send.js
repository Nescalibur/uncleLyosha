(function (root) {
  'use strict';

  const scriptUrl = document.currentScript && document.currentScript.src
    ? new URL(document.currentScript.src, document.baseURI)
    : new URL('assets/js/request-send.js', document.baseURI);
  const APP_BASE = new URL('../../', scriptUrl);
  const SETTINGS_URL = new URL('data/site.json', APP_BASE).href;
  const MAX_FILES = 6;
  const MAX_TOTAL_BYTES = 8 * 1024 * 1024;
  const state = { config: null, configPromise: null, pending: null, iframe: null, nonce: '', timer: null, busy: false, lastPayload: null };
  const $ = (selector, rootNode = document) => rootNode.querySelector(selector);

  function setStatus(message, kind = 'error') {
    const node = $('#send-status');
    if (!node) return;
    node.textContent = message;
    node.className = `send-status ${kind}`;
  }

  function makeRequestId() {
    const date = new Date();
    const stamp = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('');
    const random = root.crypto?.randomUUID ? root.crypto.randomUUID().slice(0, 8).toUpperCase() : Math.random().toString(36).slice(2, 10).toUpperCase();
    return `AT-${stamp}-${random}`;
  }

  function mimeFor(file) {
    const type = String(file?.type || '').toLowerCase();
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'video/mp4', 'video/quicktime', 'application/pdf'];
    if (allowed.includes(type)) return type;
    const ext = String(file?.name || '').split('.').pop().toLowerCase();
    return ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', mp4: 'video/mp4', mov: 'video/quicktime', pdf: 'application/pdf' })[ext] || '';
  }

  function validateFiles(files) {
    const list = [...(files || [])];
    if (list.length > MAX_FILES) return { ok: false, error: `Можно приложить не более ${MAX_FILES} файлов.` };
    let total = 0;
    for (const file of list) {
      if (!mimeFor(file)) return { ok: false, error: `Файл «${file.name}» имеет неподдерживаемый формат.` };
      total += Number(file.size || 0);
    }
    if (total > MAX_TOTAL_BYTES) return { ok: false, error: 'Общий размер вложений не должен превышать 8 МБ.' };
    return { ok: true, files: list, total };
  }

  function readBase64(file) {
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

  function ensureFrame() {
    if (state.iframe?.isConnected) return state.iframe;
    const frame = document.createElement('iframe');
    frame.name = 'airt-v6-submit-frame';
    frame.title = 'AirT — передача заявки';
    frame.hidden = true;
    frame.setAttribute('aria-hidden', 'true');
    document.body.appendChild(frame);
    state.iframe = frame;
    return frame;
  }

  function configure(config) {
    const valid = config && typeof config === 'object' && !Array.isArray(config) && typeof config.submissionEndpoint === 'string' && config.submissionEndpoint.trim();
    state.config = valid ? config : null;
    state.configPromise = valid ? Promise.resolve(config) : null;
  }
  async function ensureConfig() {
    if (state.config) return state.config;
    if (!state.configPromise) {
      state.configPromise = fetch(SETTINGS_URL, { cache: 'no-store', credentials: 'same-origin' })
        .then(response => { if (!response.ok) throw new Error(`site.json: HTTP ${response.status}`); return response.json(); })
        .then(config => {
          if (!config || Array.isArray(config) || typeof config !== 'object') throw new Error('Файл настроек имеет неверный формат.');
          state.config = config;
          return config;
        }).catch(error => { state.configPromise = null; throw error; });
    }
    return state.configPromise;
  }

  function open(payload) {
    const dialog = $('#send-dialog');
    if (!dialog) return false;
    const files = [...(payload.files || [])];
    const validation = validateFiles(files);
    if (!validation.ok) {
      setStatus(validation.error);
      if (!dialog.open) dialog.showModal();
      return false;
    }
    state.pending = {
      ...payload,
      files: validation.files,
      requestId: payload.requestId || makeRequestId(),
      openedAt: Date.now()
    };
    state.lastPayload = state.pending;
    $('#send-view').hidden = false;
    $('#send-success').hidden = true;
    $('#send-title').textContent = payload.title || 'Отправить заявку в AirT';
    $('#send-summary').textContent = payload.summary || 'Проверьте контакт для ответа и отправьте заявку. Она поступит владельцу AirT напрямую с сайта.';
    $('#send-organization').value = String(payload.customer || '').slice(0, 160);
    $('#send-contact').value = String(payload.contact || '').slice(0, 240);
    $('#send-extra-files').value = '';
    updateFileSummary();
    $('#send-consent').checked = false;
    $('#send-website').value = '';
    $('#send-file-summary').textContent = files.length ? files.map(file => `${file.name} · ${(file.size / 1024).toFixed(0)} КБ`).join(' · ') : 'Файлы не приложены.';
    setStatus('');
    const button = $('#send-submit');
    button.disabled = false;
    button.textContent = 'Отправить заявку';
    if (!dialog.open) dialog.showModal();
    setTimeout(() => $('#send-contact')?.focus(), 0);
    return true;
  }

  function setError(message) {
    state.busy = false;
    clearTimeout(state.timer);
    state.timer = null;
    const button = $('#send-submit');
    if (button) {
      button.disabled = false;
      button.textContent = 'Повторить отправку';
    }
    setStatus(message || 'Не удалось подтвердить отправку. Данные заявки сохранены в этом окне — повторите попытку.');
  }

  function onMessage(event) {
    if (!state.iframe || event.source !== state.iframe.contentWindow) return;
    const originHost = (() => { try { return new URL(event.origin).hostname; } catch { return ''; } })();
    if (!(originHost === 'script.google.com' || originHost === 'script.googleusercontent.com' || originHost.endsWith('.googleusercontent.com'))) return;
    const result = event.data;
    if (!result || result.type !== 'AIRT_SUBMIT_RESULT' || !state.nonce || result.nonce !== state.nonce) return;

    clearTimeout(state.timer);
    state.timer = null;
    state.busy = false;
    if (result.ok) {
      $('#send-view').hidden = true;
      $('#send-success').hidden = false;
      $('#send-request-number').textContent = result.requestId || state.pending?.requestId || 'Присвоен';
      $('#send-success-done').focus();
      return;
    }
    setError(result.message || 'Служба отправки отклонила заявку. Проверьте данные и повторите попытку.');
  }

  async function submit(event) {
    event.preventDefault();
    if (!state.pending || state.busy) return;
    let config;
    try { config = await ensureConfig(); }
    catch (error) { return setError(error?.message || 'Не удалось загрузить настройки отправки.'); }
    const endpoint = String(config?.submissionEndpoint || '').trim();
    let endpointUrl;
    try { endpointUrl = new URL(endpoint); } catch { return setError('Адрес службы отправки не настроен.'); }
    if (endpointUrl.protocol !== 'https:' || endpointUrl.hostname !== 'script.google.com' || !/^\/macros\/s\/[^/]+\/exec\/?$/.test(endpointUrl.pathname)) {
      return setError('Адрес службы отправки задан неверно.');
    }

    const contact = $('#send-contact').value.trim();
    if (!contact) { $('#send-contact').focus(); return setError('Укажите телефон или email для ответа.'); }
    if (!$('#send-consent').checked) { $('#send-consent').focus(); return setError('Подтвердите согласие на обработку данных для ответа на запрос.'); }
    if ($('#send-website').value.trim()) return;

    const extra = [...($('#send-extra-files').files || [])];
    const files = [...state.pending.files, ...extra];
    const validation = validateFiles(files);
    if (!validation.ok) return setError(validation.error);

    const button = $('#send-submit');
    button.disabled = true;
    button.textContent = 'Отправляем…';
    setStatus('Передаём заявку на почту AirT. Дождитесь подтверждения на этой странице.', 'pending');
    state.busy = true;

    try {
      const attachments = await Promise.all(validation.files.map(async file => ({
        name: String(file.name || 'attachment').replace(/[\\/:*?"<>|\r\n]/g, '_').slice(0, 100),
        mimeType: mimeFor(file),
        base64: await readBase64(file)
      })));
      state.nonce = root.crypto?.randomUUID ? root.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const organization = $('#send-organization').value.trim();
      let body = String(state.pending.text || 'Запрос AirT');
      const organizationLine = `Организация / имя: ${organization || 'Не указано'}`;
      const contactLine = `Контакт для ответа: ${contact}`;
      if (/^Организация \/ имя:.*$/m.test(body)) body = body.replace(/^Организация \/ имя:.*$/m, organizationLine);
      else body = `${organizationLine}\n${body}`;
      if (/^Контакт для ответа:.*$/m.test(body)) body = body.replace(/^Контакт для ответа:.*$/m, contactLine);
      else body += `\n${contactLine}`;

      const payload = {
        nonce: state.nonce,
        requestId: state.pending.requestId,
        title: String(state.pending.title || 'Запрос AirT').slice(0, 120),
        text: body.slice(0, 60000),
        contact: contact.slice(0, 240),
        replyTo: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) ? contact : '',
        consent: true,
        honeypot: '',
        clientStartedAt: Date.now() - 1500,
        files: attachments
      };

      const frame = ensureFrame();
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = endpointUrl.href;
      form.target = frame.name;
      form.acceptCharset = 'UTF-8';
      form.style.display = 'none';
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = 'payload';
      input.value = JSON.stringify(payload);
      form.appendChild(input);
      document.body.appendChild(form);
      form.submit();
      setTimeout(() => form.remove(), 1500);
      clearTimeout(state.timer);
      state.timer = setTimeout(() => setError('Сервер не подтвердил приём за 45 секунд. Письмо могло уйти. Повторите попытку с тем же номером — сервер отсечёт дубликат.'), 45000);
    } catch (error) {
      setError(error?.message || 'Не удалось подготовить файлы заявки.');
    }
  }

  function updateFileSummary() {
    const initial = state.pending?.files || [];
    const extra = [...($('#send-extra-files')?.files || [])];
    const files = [...initial, ...extra];
    const node = $('#send-file-summary');
    if (!node) return;
    node.textContent = files.length
      ? files.map(file => `${file.name} · ${(file.size / 1024).toFixed(0)} КБ`).join(' · ')
      : 'Файлы не приложены.';
  }


  function sendDiagnostic(ownerEmail) {
    const email = String(ownerEmail || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;
    return open({ title: 'Проверка отправки AirT v6', summary: 'Это тестовое письмо владельцу. Оно проверяет Apps Script, разрешение MailApp и возврат подтверждения сайту.', customer: 'Техническая проверка AirT', contact: email, text: `ТЕСТОВОЕ СООБЩЕНИЕ AirT v6\n\nДата: ${new Date().toLocaleString('ru-RU')}\nПроверка: серверный приём заявки, отправка MailApp и обратное подтверждение браузеру.\nЕсли это письмо пришло, почтовый маршрут работает.`, files: [] });
  }

  function install() {
    const form = $('#send-form');
    if (form) form.addEventListener('submit', submit);
    $('#send-extra-files')?.addEventListener('change', updateFileSummary);
    $('#send-success-done')?.addEventListener('click', () => $('#send-dialog')?.close());
    $('#send-close')?.addEventListener('click', () => $('#send-dialog')?.close());
    root.addEventListener('message', onMessage);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, { once: true });
  else install();

  root.AirTSend = { configure, open, validateFiles, sendDiagnostic };
})(typeof window !== 'undefined' ? window : globalThis);

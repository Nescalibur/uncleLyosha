(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  let settings = null;
  const checks = [
    ['Каталог товаров', '../data/products.json', async response => { const data = await response.json(); if (!Array.isArray(data)) throw new Error('Ожидался JSON-массив'); return `${data.length} SKU в файле`; }],
    ['Настройки сайта', '../data/site.json', async response => { settings = await response.json(); if (!settings || Array.isArray(settings)) throw new Error('Неверный формат'); window.AirTSend?.configure(settings); return settings.submissionEndpoint ? 'URL Apps Script указан' : 'URL Apps Script не указан'; }],
    ['Логотип и фавикон', '../assets/images/brand/favicon-32.png', async response => `${response.status} · ${response.headers.get('content-type') || 'изображение'}`],
    ['Фото товара и категории', '../assets/images/categories/staples.jpg', async response => `${response.status} · изображение доступно`]
  ];
  async function runChecks() {
    const host = $('#diagnostic-checks'); host.innerHTML = '';
    for (const [label, url, inspect] of checks) {
      const row = document.createElement('div'); row.className = 'diagnostic-result';
      const left = document.createElement('div'); const title = document.createElement('b'); title.textContent = label;
      const sub = document.createElement('small'); sub.textContent = url; left.append(title,sub);
      const status = document.createElement('span'); status.className = 'state'; status.textContent = 'Проверяем…'; row.append(left,status); host.append(row);
      try { const response = await fetch(url, {cache:'no-store'}); if (!response.ok) throw new Error(`HTTP ${response.status}`); const detail = await inspect(response); status.textContent = `OK · ${detail}`; status.classList.add('state-ok'); }
      catch(error) { status.textContent = `Ошибка · ${error.message}`; status.classList.add('state-bad'); }
    }
  }
  $('#run-checks').addEventListener('click', runChecks);
  $('#test-mail').addEventListener('click', async () => {
    const status = $('#mail-test-status'); status.className = 'diagnostic-status'; status.textContent = 'Читаем настройки…';
    try {
      if (!settings) { const response = await fetch('../data/site.json',{cache:'no-store'}); if (!response.ok) throw new Error(`site.json: HTTP ${response.status}`); settings=await response.json(); window.AirTSend?.configure(settings); }
      const email = String(settings.email || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('В site.json не указан корректный email владельца.');
      if (!settings.submissionEndpoint) throw new Error('В site.json не указан URL Apps Script.');
      const opened = window.AirTSend?.sendDiagnostic(email);
      if (!opened) throw new Error('Не удалось открыть форму тестовой отправки. Проверьте подключение request-send.js.');
      status.textContent = `Форма тестовой отправки открыта. Контакт для ответа: ${email}. Подтверди согласие и нажми «Отправить заявку».`;
    } catch(error) { status.className='diagnostic-status error'; status.textContent=error.message || 'Ошибка проверки.'; }
  });
  $('#send-success-done')?.addEventListener('click', () => { const status=$('#mail-test-status'); if(status){status.className='diagnostic-status ok';status.textContent='Сервер подтвердил отправку тестового письма. Проверьте входящие и папку «Спам».';} });
  runChecks();
})();

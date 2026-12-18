(() => {
  'use strict';
  const Core = window.DLCatalogImportCore;
  const $ = selector => document.querySelector(selector);
  let outputProducts = null;
  let previewRows = [];

  function setStatus(message, type = '') {
    const node = $('#status');
    node.textContent = message;
    node.className = `import-status ${type}`.trim();
  }
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  }
  function renderPreview() {
    const holder = $('#preview');
    const onlyChanges = $('#show-only-changes').checked;
    const rows = onlyChanges ? previewRows.filter(row => row.changed || row.error) : previewRows;
    if (!rows.length) {
      holder.hidden = false;
      holder.innerHTML = '<p class="import-help">Нет изменений: все поля пусты или совпадают с текущим каталогом.</p>';
      return;
    }
    holder.hidden = false;
    holder.innerHTML = `<table class="preview-table"><thead><tr><th>Строка CSV</th><th>Артикул</th><th>Название</th><th>Операция</th><th>Результат</th></tr></thead><tbody>${rows.map(row => `<tr><td>${row.line}</td><td>${escapeHtml(row.sku)}</td><td>${escapeHtml(row.title)}</td><td>${escapeHtml(row.operation)}</td><td class="${row.error ? 'error' : ''}">${escapeHtml(row.error || (row.changed ? 'Изменится / добавится' : 'Без изменений'))}</td></tr>`).join('')}</tbody></table>`;
  }
  async function analyse() {
    $('#download-json').disabled = true;
    outputProducts = null;
    previewRows = [];
    const csvFile = $('#csv-file').files[0];
    if (!csvFile) return setStatus('Выберите CSV-файл.', 'error');
    try {
      const csvText = await csvFile.text();
      const jsonFile = $('#json-file').files[0];
      let existing = [];
      if (jsonFile) {
        existing = JSON.parse(await jsonFile.text());
        if (!Array.isArray(existing)) throw new Error('Текущий products.json должен содержать массив товаров.');
      }
      const result = Core.mergeCsvIntoCatalog(csvText, existing);
      previewRows = result.previewRows;
      renderPreview();
      if (result.errors.length) {
        setStatus(`Найдено ошибок: ${result.errors.length}. Новый JSON НЕ сформирован. Исправьте CSV и повторите проверку.\n\n${result.errors.join('\n')}`, 'error');
        return;
      }
      outputProducts = result.products;
      $('#download-json').disabled = false;
      const stats = result.stats;
      setStatus(`Проверка пройдена. Текущих позиций: ${stats.existing}. Добавлено: ${stats.added}. Изменено: ${stats.updated}. Без изменений: ${stats.unchanged}. Итоговый каталог: ${stats.total}.\n\nПустые поля не затирают значения; отсутствующие в CSV товары сохранены. Можно скачать новый products.json.`, 'ok');
    } catch (error) {
      setStatus(error.message || 'Ошибка чтения файлов.', 'error');
    }
  }
  function downloadJson() {
    if (!outputProducts) return;
    const blob = new Blob([JSON.stringify(outputProducts, null, 2) + '\n'], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = url; link.download = 'products.json';
    document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  }
  async function downloadTemplate() {
    try {
      const response = await fetch('../imports/catalog-template.csv');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a'); link.href = url; link.download = 'catalog-template.csv';
      document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
    } catch {
      setStatus('Не удалось загрузить шаблон. Он находится в imports/catalog-template.csv.', 'error');
    }
  }

  if (!Core) {
    setStatus('Не загрузился модуль импорта. Проверьте путь к import-core.js.', 'error');
    return;
  }
  $('#analyse').addEventListener('click', analyse);
  $('#download-json').addEventListener('click', downloadJson);
  $('#download-template').addEventListener('click', downloadTemplate);
  $('#show-only-changes').addEventListener('change', renderPreview);
})();

/**
 * AirT request receiver — Google Apps Script Web App.
 * Deployment: Execute as ME; access ANYONE.
 * Script Property required: ORDER_EMAIL (set by setOrderRecipient()).
 * This test receiver sends email via MailApp; it is not a CRM or permanent archive.
 */
const AIR_T = {
  MAX_PAYLOAD_CHARS: 12000000,
  MAX_TEXT_CHARS: 60000,
  MAX_FILES: 6,
  MAX_TOTAL_FILE_BYTES: 8 * 1024 * 1024,
  MAX_FILE_BYTES: 8 * 1024 * 1024,
  RATE_LIMIT_COUNT: 3,
  RATE_GLOBAL_COUNT: 30,
  RATE_WINDOW_SECONDS: 600,
  DEDUPE_SECONDS: 21600,
  ALLOWED_MIME: ['image/jpeg','image/png','image/webp','image/gif','image/heic','video/mp4','video/quicktime','application/pdf']
};

function doGet() {
  return HtmlService.createHtmlOutput('<!doctype html><meta charset="utf-8"><title>AirT</title><p>AirT request endpoint is running.</p>');
}

function doPost(e) {
  var nonce = '';
  try {
    var raw = e && e.parameter ? e.parameter.payload : '';
    if (!raw) throw new Error('Не получены данные заявки.');
    if (raw.length > AIR_T.MAX_PAYLOAD_CHARS) throw new Error('Заявка слишком большая. Уменьшите размер вложений.');
    var payload = JSON.parse(raw);
    nonce = safeText_(payload.nonce, 120);
    if (!nonce) throw new Error('Не удалось проверить запрос. Обновите страницу.');
    if (safeText_(payload.honeypot, 500)) return resultPage_(nonce, true, '');
    validatePayload_(payload);

    var props = PropertiesService.getScriptProperties();
    var recipient = safeText_(props.getProperty('ORDER_EMAIL'), 240);
    if (!isEmail_(recipient)) throw new Error('Владелец не указал адрес получения заявок в настройках Apps Script.');

    var requestId = safeText_(payload.requestId, 80) || Utilities.getUuid().slice(0, 8).toUpperCase();
    var cache = CacheService.getScriptCache();
    var duplicate = cache.get('request_' + hash_(requestId));
    if (duplicate) return resultPage_(nonce, true, duplicate);

    applyRateLimit_(cache, safeText_(payload.contact, 240));
    var attachments = decodeAttachments_(payload.files || []);
    var date = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Europe/Moscow', 'dd.MM.yyyy HH:mm:ss');
    var title = safeText_(payload.title, 120) || 'Запрос AirT';
    var body = 'AirT — новая заявка\n' + 'Номер: ' + requestId + '\n' + 'Дата получения: ' + date + '\n\n' + String(payload.text || '').slice(0, AIR_T.MAX_TEXT_CHARS);
    var options = {
      to: recipient,
      subject: 'AirT — ' + title + ' — ' + requestId,
      body: body,
      htmlBody: '<div style="font:14px Arial,sans-serif;color:#202427"><h2 style="color:#bd171f">AirT — новая заявка</h2><p><b>Номер:</b> ' + escapeHtml_(requestId) + '<br><b>Дата:</b> ' + escapeHtml_(date) + '</p><pre style="white-space:pre-wrap;font:13px/1.55 Arial,sans-serif;background:#f4f4f2;padding:16px;border:1px solid #ddd;border-radius:7px">' + escapeHtml_(body) + '</pre></div>',
      name: 'AirT — заявки',
      attachments: attachments
    };
    var replyTo = safeText_(payload.replyTo, 240);
    if (isEmail_(replyTo)) options.replyTo = replyTo;
    if (MailApp.getRemainingDailyQuota() < 1) throw new Error('Дневной лимит отправки писем исчерпан. Попробуйте позже.');
    MailApp.sendEmail(options);
    cache.put('request_' + hash_(requestId), requestId, AIR_T.DEDUPE_SECONDS);
    return resultPage_(nonce, true, requestId);
  } catch (error) {
    var message = error && error.message ? error.message : 'Внутренняя ошибка службы отправки.';
    return resultPage_(nonce, false, message);
  }
}

function validatePayload_(payload) {
  if (!payload || payload.consent !== true) throw new Error('Не подтверждено согласие на обработку данных.');
  var text = String(payload.text || '');
  if (!text.trim() || text.length > AIR_T.MAX_TEXT_CHARS) throw new Error('Пустой или слишком длинный текст заявки.');
  if (!safeText_(payload.contact, 240)) throw new Error('Не указан контакт для ответа.');
  var started = Number(payload.clientStartedAt || 0);
  if (started && Date.now() - started < 900) throw new Error('Не удалось проверить отправку. Попробуйте ещё раз.');
  if (Array.isArray(payload.files) && payload.files.length > AIR_T.MAX_FILES) throw new Error('Слишком много вложений.');
}

function decodeAttachments_(files) {
  if (!Array.isArray(files)) return [];
  var total = 0;
  return files.map(function(file) {
    var mime = safeText_(file.mimeType, 100).toLowerCase();
    var name = safeFileName_(file.name);
    var base64 = String(file.base64 || '');
    if (AIR_T.ALLOWED_MIME.indexOf(mime) === -1) throw new Error('Формат вложения не поддерживается: ' + name);
    if (!base64 || base64.length > 12 * 1024 * 1024) throw new Error('Файл слишком большой: ' + name);
    var bytes = Utilities.base64Decode(base64);
    total += bytes.length;
    if (bytes.length > AIR_T.MAX_FILE_BYTES || total > AIR_T.MAX_TOTAL_FILE_BYTES) throw new Error('Общий размер вложений превышает 8 МБ.');
    return Utilities.newBlob(bytes, mime, name);
  });
}

function applyRateLimit_(cache, contact) {
  var key = 'rate_' + hash_(String(contact || '').toLowerCase().trim());
  var globalKey = 'rate_global';
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var count = Number(cache.get(key) || 0);
    var globalCount = Number(cache.get(globalKey) || 0);
    if (count >= AIR_T.RATE_LIMIT_COUNT) throw new Error('Слишком много заявок с этого контакта за короткое время. Подождите несколько минут.');
    if (globalCount >= AIR_T.RATE_GLOBAL_COUNT) throw new Error('Служба временно ограничила поток заявок. Попробуйте позже.');
    cache.put(key, String(count + 1), AIR_T.RATE_WINDOW_SECONDS);
    cache.put(globalKey, String(globalCount + 1), AIR_T.RATE_WINDOW_SECONDS);
  } finally {
    lock.releaseLock();
  }
}

function resultPage_(nonce, ok, value) {
  var result = { type: 'AIRT_SUBMIT_RESULT', nonce: String(nonce || ''), ok: Boolean(ok) };
  if (ok) result.requestId = String(value || '');
  else result.message = String(value || 'Не удалось отправить заявку.').slice(0, 300);
  var serialized = JSON.stringify(result).replace(/</g, '\\u003c');
  var html = '<!doctype html><html lang="ru"><meta charset="utf-8"><title>AirT</title><body><script>window.parent.postMessage(' + serialized + ', "*");</script><p>AirT</p></body></html>';
  return HtmlService.createHtmlOutput(html).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function initializeAuthorization() {
  return MailApp.getRemainingDailyQuota();
}

function setOrderRecipient() {
  PropertiesService.getScriptProperties().setProperty('ORDER_EMAIL', 'elfyara@gmail.com');
  return 'ORDER_EMAIL saved.';
}

function safeText_(value, max) {
  return String(value == null ? '' : value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max || 500);
}
function safeFileName_(value) {
  return safeText_(value, 100).replace(/[\\/:*?"<>|\r\n]/g, '_') || 'attachment';
}
function isEmail_(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || ''));
}
function hash_(value) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value), Utilities.Charset.UTF_8);
  return bytes.map(function(b) { var n = (b + 256) % 256; return ('0' + n.toString(16)).slice(-2); }).join('');
}
function escapeHtml_(value) {
  return String(value).replace(/[&<>"']/g, function(ch) { return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]); });
}

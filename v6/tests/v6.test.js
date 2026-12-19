'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('index.html');
const app = read('assets/js/app.js');
const sender = read('assets/js/request-send.js');
const css = read('assets/css/site.css');
const products = JSON.parse(read('data/products.json'));
const config = JSON.parse(read('data/site.json'));
const parser = require('../assets/js/parser.js');
const catalog = require('../assets/js/catalog-core.js');
const importer = require('../tools/import-core.js');

test('v6 is one coherent AirT release and no former joke name leaks into client pages', () => {
  assert.match(html, /AirT/);
  for (const file of ['index.html','policy.html','assets/js/app.js','assets/js/request-send.js','assets/css/site.css']) {
    assert.doesNotMatch(read(file), /Дядя\s+Лёша/i, `${file} contains the removed former label`);
  }
  assert.match(html, /"version":"6\.0\.0"/);
});

test('browser scripts load in dependency order and sender is actually connected', () => {
  const scripts = [...html.matchAll(/<script defer src="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(scripts, ['assets/js/parser.js','assets/js/catalog-core.js','assets/js/request-send.js','assets/js/app.js']);
  assert.match(sender, /form\.addEventListener\('submit', submit\)/);
  assert.match(app, /window\.AirTSend\.open\(/);
  assert.match(app, /AirTSend\.open\(payload\)/);
});

test('all visible page sections from the approved product structure are present', () => {
  for (const id of ['top','catalog','quick-order','comparison-info','about','services','delivery','contacts','faq']) assert.match(html, new RegExp(`id="${id}"`));
  assert.doesNotMatch(html, /Для кого/);
  assert.match(html, /Крепёж, который/);
  assert.match(html, /Розничные цены публикуются после согласования; оптовые — по запросу/);
});

test('brand palette and typography return to the approved AirT V4 design values', () => {
  for (const value of ['--red:#bd171f','--red-dark:#99121a','--ink:#1d2023','--paper:#f5f5f3','--green:#466a51','font-family:Arial,Helvetica,sans-serif']) assert.ok(css.includes(value), `missing design token ${value}`);
});

test('all document IDs are unique and all internal anchors resolve', () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'duplicate HTML id');
  const idSet = new Set(ids);
  for (const [, href] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(idSet.has(href), `broken anchor #${href}`);
});

test('every static button has a binding contract (direct ID, delegated data action, or form submit)', () => {
  const knownIds = new Set([
    'mobile-menu-toggle','favorites-open','compare-open','request-open',
    'featured-prev','featured-next','featured-rotation','category-all','clear-search','reset-filters','catalog-retry',
    'parse-list','clear-list','send-request','copy-request','save-list','open-saved-lists','share-list',
    'dock-compare','dock-clear','send-close','send-submit','send-success-done'
  ]);
  const buttons = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)];
  assert.ok(buttons.length >= 50, `unexpectedly few controls found: ${buttons.length}`);
  for (const [markup, attrs] of buttons) {
    const id = attrs.match(/\bid="([^"]+)"/)?.[1];
    const isDataAction = /\bdata-(category|slide|close-dialog|open-form)(?:\s*=|\b)/.test(attrs);
    const isSubmit = /\btype="submit"/.test(attrs);
    if (id) assert.ok(knownIds.has(id) || id === 'compare-to-request' || id === 'compare-clear' || id === 'detail-add-request' || id === 'detail-compat' || id === 'list-to-order', `button #${id} is not in the binding map`);
    else assert.ok(isDataAction || isSubmit, `button has no ID, delegated data attribute or submit role: ${markup.slice(0,160)}`);
  }
  for (const id of knownIds) assert.ok(html.includes(`id="${id}"`), `missing documented button #${id}`);
  for (const id of knownIds) assert.ok(app.includes(`#${id}`) || sender.includes(`#${id}`), `no JS handler references #${id}`);
});

test('all three individual request forms and the bulk list use the same direct sender', () => {
  for (const form of ['compat-form','repair-form','task-form']) {
    assert.match(html, new RegExp(`id="${form}"`));
    assert.match(app, /\['compat', 'repair', 'task'\]\.forEach/);
    assert.ok(app.includes('$(`#${kind}-form`)'));
    assert.match(app, /AirTSend\.open\(payload\)/);
  }
  assert.match(app, /function openBulkRequest\(/);
  assert.match(app, /window\.AirTSend\.open\(/);
  assert.doesNotMatch(html, /wa\.me|mailto:/, 'the request modal must not show legacy external-app delivery routes');
  assert.match(html, /id="send-form"/);
  assert.match(sender, /form\.action = endpointUrl\.href/);
  assert.match(sender, /form\.target = frame\.name/);
  assert.match(sender, /AIRT_SUBMIT_RESULT/);
});

test('bulk request no longer reads non-existent contact fields from the page', () => {
  assert.match(app, /customer: \$\('#customer-name'\)\?\.value\.trim\(\) \|\| ''/);
  assert.match(app, /contact: \$\('#customer-contact'\)\?\.value\.trim\(\) \|\| ''/);
  assert.match(html, /id="send-contact"/);
  assert.match(sender, /\$\('#send-contact'\)/);
  assert.match(sender, /if \(!contact\)/);
});

test('server and client payload contracts match the deployed Apps Script receiver', () => {
  const server = read('server/Code.gs');
  for (const key of ['nonce','requestId','title','text','contact','replyTo','consent','honeypot','clientStartedAt','files']) assert.ok(sender.includes(key), `client misses ${key}`);
  for (const fragment of ['e.parameter.payload','ORDER_EMAIL','MailApp.sendEmail(options)','AIRT_SUBMIT_RESULT','ALLOWALL','setOrderRecipient']) assert.ok(server.includes(fragment), `server misses ${fragment}`);
  assert.equal(config.phone, '+7-916-015-34-71');
  assert.equal(config.email, 'elfyara@gmail.com');
  assert.equal(config.whatsappNumber, '79160153471');
  assert.match(config.submissionEndpoint, /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/);
});

test('request sender keeps a stable request ID on retries and shows success only after server acknowledgement', () => {
  assert.match(sender, /requestId: payload\.requestId \|\| makeRequestId\(\)/);
  assert.match(sender, /function onMessage\(/);
  assert.match(sender, /if \(result\.ok\)/);
  assert.match(sender, /Сервер не подтвердил приём за 45 секунд/);
  assert.match(sender, /Повторить отправку/);
  assert.match(sender, /clientStartedAt: Date\.now\(\) - 1500/);
});

test('owner diagnostic page provides an explicit one-click path to a real test email', () => {
  const diag = read('tools/diagnostics.html');
  const js = read('tools/diagnostics.js');
  assert.match(diag, /id="test-mail"/);
  assert.match(js, /window\.AirTSend\?\.sendDiagnostic\(email\)/);
  assert.match(sender, /function sendDiagnostic\(/);
  assert.match(js, /Подтверди согласие и нажми/);
});

test('category buttons have fixed HTML label positions and user V5 images are the primary source', () => {
  for (const group of ['staples','nails','pins','tools']) {
    assert.match(html, new RegExp(`src="\\.\\./v5/assets/images/categories/${group}\\.jpg"`));
    assert.match(html, new RegExp(`data-fallback="assets/images/categories/${group}\\.jpg"`));
    assert.ok(fs.existsSync(path.join(root,`assets/images/categories/${group}.jpg`)));
  }
  assert.match(css, /\.category-card-copy\{left:16px;right:52px;bottom:15px/);
  assert.match(css, /\.category-card-copy b\{font-size:16px/);
});

test('favicon uses the exact supplied AirT mark at all standard resolutions', () => {
  for (const file of ['favicon.ico','assets/images/brand/favicon-16.png','assets/images/brand/favicon-32.png','assets/images/brand/favicon-48.png','assets/images/brand/favicon-180.png','assets/images/brand/favicon-512.png']) assert.ok(fs.existsSync(path.join(root,file)), `${file} missing`);
  assert.match(html, /favicon-16\.png\?v=6/);
  assert.match(html, /favicon-32\.png\?v=6/);
  assert.match(html, /favicon-180\.png\?v=6/);
});

test('all local HTML assets exist and parent-V5 media has V6 local fallbacks', () => {
  const refs = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map(m => m[1]);
  for (const ref of refs) {
    if (/^(https?:|mailto:|tel:|data:|\.\.\/v5\/)/.test(ref)) continue;
    const clean = ref.split('?')[0];
    assert.ok(fs.existsSync(path.join(root,clean)), `missing local asset ${clean}`);
  }
  for (const [, primary, fallback] of html.matchAll(/src="(\.\.\/v5\/assets\/images\/[^\"]+)" data-fallback="([^\"]+)"/g)) {
    assert.ok(fallback.startsWith('assets/images/'));
    assert.ok(fs.existsSync(path.join(root,fallback)));
  }
});

test('catalog counts and initial state agree with the five real test records', () => {
  const counts = catalog.categoryCounts(products);
  assert.equal(counts.all,5); assert.equal(counts.staples,4); assert.equal(counts.nails,1);
  assert.equal(counts.pins,0); assert.equal(counts.tools,0);
  assert.match(app, /category: 'all'/);
  assert.match(app, /renderCategoryCounts\(\)/);
  assert.match(app, /Каталог временно недоступен/);
  assert.match(app, /Недоступно/);
});

test('comparison still restricts products to a comparable group and retains missing values', () => {
  const first = products.find(p=>p.sku==='B06BAAP');
  const second = products.find(p=>p.sku==='C06BAAP');
  const third = products.find(p=>p.sku==='PSE90EG');
  const one = catalog.toggleSelection([],first,products,4);
  const two = catalog.toggleSelection(one.ids,second,products,4);
  const mixed = catalog.toggleSelection(two.ids,third,products,4);
  assert.equal(two.ok,true); assert.equal(mixed.ok,false);
  const rows = catalog.comparisonRows([first,second]);
  assert.equal(rows.ok,true);
  assert.ok(rows.rows.some(row=>row.values.some(value=>value.value==='Не указано')));
});

test('parser keeps source lines, duplicates, unknown codes and manual matching remains explicit', () => {
  const source = ['PSE90EG\t2','B06BAAP\t5','B06BAAP\t7','UNKNOWN-X\t1','PSE90EG 2,5','M17BAB\t3','N21BAB\t4','C06BAAP\t10','X1\t1','X2\t2','X3\t3','X4\t4','X5\t5','X6\t6','X7\t7','X8\t8','X9\t9','X10\t10','X11\t11','X12\t12'].join('\n');
  const rows = parser.parseLines(source,products);
  assert.equal(rows.length,20);
  assert.equal(rows.filter(row=>row.duplicate).length,4);
  assert.equal(rows.filter(row=>row.duplicateOccurrence).length,2);
  assert.ok(rows.some(row=>row.status==='unknown'));
  assert.ok(rows.some(row=>row.quantityInvalid));
  assert.equal(rows[1].raw,'B06BAAP\t5');
});

test('three practical procurement features exist: repeat lists, shareable list and explicit code suggestion', () => {
  for (const id of ['save-list','open-saved-lists','share-list','saved-lists-dialog','suggest-dialog']) assert.ok(html.includes(`id="${id}"`), `${id} missing`);
  for (const code of ['function currentListRecord','function renderSavedLists','function shareCurrentList','function loadSharedListFromUrl','function openSuggestions']) assert.ok(app.includes(code), `${code} missing`);
  assert.match(app, /Исходная строка сохранена/);
  assert.match(html, /В ссылку для коллег попадают только артикулы и количества/);
});

test('secondary sections and contact actions have separate destinations and no compressed inline text', () => {
  for (const id of ['comparison-info','about','faq']) assert.match(html,new RegExp(`id="${id}"`));
  assert.match(css,/\.contact-links\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(app,/contact-link-phone/); assert.match(app,/contact-link-email/); assert.match(app,/contact-link-whatsapp/);
});


test('CSV import updates price without deleting photos/specs and preserves omitted SKU', () => {
  const csv = 'sku;price\nPSE90EG;1450';
  const result = importer.mergeCsv(csv, products);
  assert.deepEqual(result.errors, []);
  assert.equal(result.products.length, products.length);
  const updated = result.products.find(item => item.sku === 'PSE90EG');
  const before = products.find(item => item.sku === 'PSE90EG');
  assert.equal(updated.price, 1450);
  assert.deepEqual(updated.images, before.images);
  assert.deepEqual(updated.attributes, before.attributes);
  assert.ok(result.products.some(item => item.sku === 'B06BAAP'));
});

test('CSV importer blocks duplicate SKU and does not publish new products by default', () => {
  const duplicate = importer.mergeCsv('sku;price\nPSE90EG;100\npse90eg;200', products);
  assert.ok(duplicate.errors.length > 0);
  assert.equal(duplicate.products, null);
  const add = importer.mergeCsv('sku;title;category\nNEW-SKU;Новая скоба;staples', products);
  assert.deepEqual(add.errors, []);
  const created = add.products.find(item => item.sku === 'NEW-SKU');
  assert.ok(created);
  assert.equal(created.published, false);
  assert.equal(created.price, null);
});

test('CSV importer blocks public price when the numeric price is missing', () => {
  const result = importer.mergeCsv('sku;priceVisible\nPSE90EG;да', products);
  assert.ok(result.errors.some(error => error.includes('нельзя показывать цену')));
});


test('every owner-tool button has an event handler or form submit action', () => {
  const settings = read('tools/site-settings.html');
  const importerPage = read('tools/catalog-import.html');
  const importerJs = read('tools/import.js');
  const diagnostics = read('tools/diagnostics.js');
  for (const id of ['settings-reset']) assert.match(settings, new RegExp(`id="${id}"`));
  for (const id of ['analyse','download-template','download-json','json-file','csv-file']) assert.match(importerPage, new RegExp(`id="${id}"`));
  for (const id of ['run-checks','test-mail']) assert.match(read('tools/diagnostics.html'), new RegExp(`id="${id}"`));
  for (const selector of ["'#settings-reset'", "'#analyse'", "'#download-json'", "'#download-template'", "'#run-checks'", "'#test-mail'"]) {
    assert.ok(settings.includes(selector) || importerJs.includes(selector) || diagnostics.includes(selector), `no handler for ${selector}`);
  }
  assert.match(settings, /form\.addEventListener\('submit'/);
  assert.match(importerJs, /AirTImportCore\.mergeCsv/);
});

test('hero background is fixed while only the featured product image/caption rotates', () => {
  assert.match(html, /id="hero-fixed-photo"/);
  assert.match(app, /function initHeroPhoto\(/);
  assert.match(app, /function renderFeatured\(/);
  assert.match(app, /image\.src = latestV5AssetUrl\(source\)/);
  assert.match(app, /function setRotation\(/);
  assert.match(html, /id="featured-rotation"/);
  assert.doesNotMatch(app.slice(app.indexOf('function renderFeatured'), app.indexOf('function setRotation')), /hero-fixed-photo.*backgroundImage/);
});

test('category image titles and counts remain HTML overlays, not image-baked text', () => {
  for (const category of ['staples','nails','pins','tools']) {
    const re = new RegExp(`<img[^>]+src="\\.\\./v5/assets/images/categories/${category}\\.jpg"[\\s\\S]*?<\\/button>`);
    const match = html.match(re);
    assert.ok(match, `${category} image button exists`);
    assert.match(match[0], /category-card-copy/);
    assert.match(match[0], /category-arrow/);
  }
  assert.match(css, /\.category-card-copy\{left:16px;right:52px;bottom:15px/);
});

test('diagnostic sender policy link resolves from the nested tools page', () => {
  const diag = read('tools/diagnostics.html');
  assert.match(diag, /href="\.\.\/policy\.html"/);
  assert.ok(fs.existsSync(path.join(root, 'policy.html')));
});

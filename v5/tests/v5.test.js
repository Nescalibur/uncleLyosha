'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const exists = relative => fs.existsSync(path.join(root, relative));
const html = read('index.html');
const products = JSON.parse(read('data/products.json'));
const config = JSON.parse(read('data/site.json'));
const parser = require('../assets/js/parser.js');
const catalog = require('../assets/js/catalog-core.js');
const importerCore = require('../tools/import-core.js');

function idsFromHtml(source) {
  return new Set([...source.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
}

test('public AirT v5 data is the supplied configuration and five seed records', () => {
  assert.equal(config.brandName, 'AirT');
  assert.equal(config.phone, '+7-916-015-34-71');
  assert.equal(config.email, 'elfyara@gmail.com');
  assert.equal(config.whatsappNumber, '79160153471');
  assert.match(config.submissionEndpoint, /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/);
  assert.equal(products.length, 5);
  assert.deepEqual(products.map(p => p.sku).sort(), ['B06BAAP','C06BAAP','M17BAB','N21BAB','PSE90EG']);
});

test('catalog counts are computed from the same published records used by the grid', () => {
  const counts = catalog.categoryCounts(products);
  assert.equal(counts.all, 5);
  assert.equal(counts.staples, 4);
  assert.equal(counts.nails, 1);
  for (const key of ['pins','tools','spares','hoses','air','compressors','packaging','handtools','other']) assert.equal(counts[key], 0);
});

test('the first selected catalogue state is All products and the control is permanently in HTML', () => {
  assert.match(html, /id="category-all"[^>]*data-category="all"/);
  assert.match(read('assets/js/app.js'), /category: 'all'/);
  assert.match(read('assets/js/app.js'), /state\.category === 'all'/);
});

test('parser keeps 24 lines, duplicate rows and original source text', () => {
  const input = ['Артикул\tКоличество', ...Array.from({length: 24}, (_,i) => `${i===0?'PSE90EG':i===1?'B06BAAP':`UNKNOWN-${i}`}\t${i+1}`), 'B06BAAP\t99'].join('\n');
  const rows = parser.parseLines(input, products);
  assert.equal(rows.length, 25);
  assert.equal(rows[0].raw, 'PSE90EG\t1');
  assert.equal(rows[1].duplicate, true);
  assert.equal(rows.at(-1).duplicateOccurrence, true);
  assert.equal(rows.at(-1).raw, 'B06BAAP\t99');
  assert.equal(rows.find(row => row.code === 'UNKNOWN-2').status, 'unknown');
});

test('parser marks decimal quantity as invalid rather than splitting it into code and quantity', () => {
  const row = parser.parseLines('PSE90EG 2,5', products)[0];
  assert.equal(row.code, 'PSE90EG');
  assert.equal(row.quantityInvalid, true);
  assert.equal(row.status, 'quantity_invalid');
});

test('parser detects Cyrillic look-alike codes and keeps them in the request', () => {
  const row = parser.parseLines('В06ВААР 10', products)[0];
  assert.equal(row.status, 'confusable');
  assert.ok(row.raw.includes('В06ВААР'));
});

test('the four staple identifiers stay in their two separate comparison groups', () => {
  const group = Object.fromEntries(products.map(p => [p.sku, p.comparisonGroup]));
  assert.equal(group.B06BAAP, 'upholstery-staples');
  assert.equal(group.C06BAAP, 'upholstery-staples');
  assert.equal(group.M17BAB, 'framing-staples');
  assert.equal(group.N21BAB, 'framing-staples');
});

test('comparison allows two upholstery staples and reports missing measurements', () => {
  const a = products.find(p => p.sku === 'B06BAAP');
  const b = products.find(p => p.sku === 'C06BAAP');
  const one = catalog.toggleSelection([], a, products);
  const two = catalog.toggleSelection(one.ids, b, products);
  assert.equal(two.ok, true);
  const table = catalog.comparisonRows([a,b]);
  assert.equal(table.ok, true);
  const crown = table.rows.find(row => row.label === 'Ширина спинки');
  assert.equal(crown.values[0].value, 'Не указано');
  assert.equal(crown.values[1].value, 'Не указано');
});

test('comparison rejects mixed staple classes and enforces a four-item limit', () => {
  const upholstery = products.find(p => p.sku === 'B06BAAP');
  const framing = products.find(p => p.sku === 'M17BAB');
  assert.equal(catalog.toggleSelection([upholstery.id], framing, products).ok, false);
  const fake = [1,2,3,4,5].map(i => ({id:`x${i}`, comparisonGroup:'same'}));
  let ids = [];
  for (const product of fake.slice(0,4)) { const r = catalog.toggleSelection(ids, product, fake); assert.equal(r.ok,true); ids = r.ids; }
  assert.equal(catalog.toggleSelection(ids, fake[4], fake).ok, false);
});

test('index loads exactly one catalogue app and one direct sender in dependency order', () => {
  const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(scripts, ['assets/js/parser.js','assets/js/catalog-core.js','assets/js/request-send.js','assets/js/app.js']);
  assert.equal((html.match(/id="send-dialog"/g)||[]).length, 1);
  assert.equal((html.match(/id="send-view"/g)||[]).length, 1);
  assert.equal((html.match(/id="send-form"/g)||[]).length, 1);
});

test('direct sender selectors all exist in the exact delivered HTML', () => {
  const source = read('assets/js/request-send.js');
  const ids = idsFromHtml(html);
  const selectors = [...source.matchAll(/\$\('#([a-zA-Z0-9_-]+)'\)/g)].map(m => m[1]);
  const missing = [...new Set(selectors)].filter(id => !ids.has(id));
  assert.deepEqual(missing, [], `sender references missing HTML IDs: ${missing.join(', ')}`);
  assert.match(source, /form\.method = 'POST'/);
  assert.match(source, /form\.target = frame\.name/);
  assert.match(source, /input\.name = 'payload'/);
  assert.match(source, /AIRT_SUBMIT_RESULT/);
});

test('all three customer forms call the same direct send API; no legacy chooser remains', () => {
  const app = read('assets/js/app.js');
  for (const id of ['compat-form','repair-form','task-form']) assert.match(html, new RegExp(`id="${id}"`));
  assert.match(app, /AirTSend\.open\(payload\)/);
  assert.doesNotMatch(html, /send-whatsapp|send-gmail|send-choice-view|Выберите, куда отправить/);
  assert.doesNotMatch(read('assets/js/request-send.js'), /wa\.me|mailto:|mail\.google\.com/);
});

test('sender can recover its own configuration and updates the complete attachment list', () => {
  const sender = read('assets/js/request-send.js');
  assert.match(sender, /async function ensureConfig\(\)/);
  assert.match(sender, /fetch\(SETTINGS_URL/);
  assert.match(sender, /function updateFileSummary\(\)/);
  assert.match(sender, /send-extra-files.*addEventListener\('change'/s);
});

test('bulk and individual forms pass existing customer/contact values into the single send dialog', () => {
  const app = read('assets/js/app.js');
  assert.match(app, /customer: \$\('#customer-name'\)\.value\.trim\(\)/);
  assert.match(app, /contact: \$\('#customer-contact'\)\.value\.trim\(\)/);
  assert.match(app, /return \{ title, summary:.*files, customer, contact \}/s);
});

test('server contract matches client payload and response handshake', () => {
  const client = read('assets/js/request-send.js');
  const server = read('server/Code.gs');
  for (const field of ['nonce','requestId','title','text','contact','replyTo','consent','honeypot','clientStartedAt','files']) assert.ok(client.includes(field));
  assert.match(server, /e\.parameter\s*\?\s*e\.parameter\.payload/);
  assert.match(server, /AIRT_SUBMIT_RESULT/);
  assert.match(server, /MailApp\.sendEmail\(options\)/);
  assert.match(server, /setXFrameOptionsMode\(HtmlService\.XFrameOptionsMode\.ALLOWALL\)/);
  assert.match(server, /ORDER_EMAIL/);
});

test('catalogue and settings fetch resolve from the executing app script rather than the current document URL', () => {
  const app = read('assets/js/app.js');
  assert.match(app, /new URL\('\.\.\/\.\.\/', scriptUrl\)/);
  assert.match(app, /new URL\('data\/products\.json', APP_BASE\)/);
  assert.match(app, /new URL\('data\/site\.json', APP_BASE\)/);
});

test('the carousel script never modifies the fixed hero background', () => {
  const app = read('assets/js/app.js');
  assert.match(html, /class="hero-fixed-photo"/);
  assert.match(app, /featured-image/);
  assert.doesNotMatch(app, /hero-fixed-photo\.style|hero-photo\.style|backgroundImage\s*=/);
  assert.match(html, /id="featured-rotation"/);
  assert.match(app, /prefers-reduced-motion/);
  assert.match(app, /focusin/);
});

test('category buttons have no dash placeholder and failed loading has a distinct state', () => {
  assert.doesNotMatch(html, /id="count-(?:all|staples|nails|pins|tools)"[^>]*>\s*[—–-]/);
  const app = read('assets/js/app.js');
  assert.ok(app.includes("return `${count} ${plural(count,"));
  assert.match(app, /Недоступно/);
  assert.match(html, /id="catalog-retry"/);
});

test('all product images and category images exist inside the v5 folder', () => {
  for (const product of products) for (const image of product.images || []) assert.ok(exists(image), `${product.sku}: ${image}`);
  const refs = [...html.matchAll(/(?:src|href)="(assets\/images\/[^"#]+)"/g)].map(m => m[1]);
  for (const ref of refs) assert.ok(exists(ref), `HTML image/favicon missing: ${ref}`);
  assert.ok(exists('assets/images/hero/hero-ring-nails.jpg'));
});

test('all IDs are unique and every static local HTML reference exists', () => {
  const matches = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(matches).size, matches.length, 'duplicate HTML id');
  const refs = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map(m => m[1]).filter(x => !/^https?:|^mailto:|^tel:|^data:|^#/.test(x));
  for (const ref of refs) assert.ok(exists(ref), `missing local reference ${ref}`);
});

test('no old joke brand, AI-sounding labels or legacy chooser survives in the public page', () => {
  const files = ['index.html','assets/css/site.css','assets/js/app.js','assets/js/request-send.js','policy.html'];
  for (const file of files) {
    const content = read(file);
    assert.doesNotMatch(content, /Дядя\s+Лёша/i, file);
    assert.doesNotMatch(content, /FASTENERS\s*\/\s*PRODUCT LINE/i, file);
  }
  assert.doesNotMatch(html, /условная схема не в масштабе/i);
});

test('owner tools use one site.json and the CSV import keeps destructive changes guarded', () => {
  const settings = read('tools/site-settings.html');
  const importer = read('tools/catalog-import.html');
  const importerCore = read('tools/import-core.js');
  assert.match(settings, /new URL\('\.\.\/data\/site\.json'/);
  for (const key of ['region','phone','email','whatsappNumber','submissionEndpoint','address','workingHours','deliveryNote','payment','prices']) assert.match(settings, new RegExp(`name="${key}"`));
  assert.match(importer, /products\.json/);
  assert.match(importerCore, /неизвестная категория/i);
  assert.match(importer, /Пустые ячейки не стирают существующие данные/i);
  assert.match(importerCore, /повторяющ/i);
});

test('the questionnaire audit contains all 49 question IDs and calls out unresolved facts', () => {
  const doc = read('docs/questionnaire-coverage-q01-q49.md');
  for (let i=1;i<=49;i++) assert.match(doc, new RegExp(`Q${String(i).padStart(2,'0')}`));
  assert.match(doc, /Q03/);
  assert.match(doc, /101–500/);
  assert.match(doc, /локализац/i);
});


test('CSV importer preserves existing fields for blank cells and never deletes omitted SKU records', () => {
  const result = importerCore.mergeCsv('sku;price;title\nPSE90EG;123,45;\n', products);
  assert.equal(result.errors.length, 0);
  assert.equal(result.products.length, products.length);
  const updated = result.products.find(product => product.sku === 'PSE90EG');
  assert.equal(updated.price, 123.45);
  assert.equal(updated.title, products.find(product => product.sku === 'PSE90EG').title);
  assert.deepEqual(updated.images, products.find(product => product.sku === 'PSE90EG').images);
});

test('CSV importer blocks duplicate SKUs and keeps new records unpublished by default', () => {
  const duplicate = importerCore.mergeCsv('sku;price\nPSE90EG;10\nPSE90EG;20\n', products);
  assert.ok(duplicate.errors.some(message => /повтор артикула/i.test(message)));
  const added = importerCore.mergeCsv('sku;title;category\nNEW-001;Тестовая скоба;staples\n', products);
  assert.equal(added.errors.length, 0);
  const item = added.products.find(product => product.sku === 'NEW-001');
  assert.ok(item);
  assert.equal(item.published, false);
  assert.equal(item.priceVisible, false);
});

test('Apps Script email validation and filename sanitisation use normal regex classes', () => {
  const server = read('server/Code.gs');
  assert.ok(server.includes("return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/"));
  const fileRule = server.split('\n').find(line => line.startsWith('function safeFileName_')) || '';
  assert.ok(fileRule.includes('\\\\'));
  assert.ok(fileRule.includes('\\r\\n'));
  assert.ok(server.includes("replace(/[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F]/g, '')"));
});

test('GitHub Pages subfolder URL resolves both catalogue and settings to v5/data', () => {
  const page = 'https://nescalibur.github.io/uncleLyosha/v5/';
  const script = new URL('assets/js/app.js', page);
  const base = new URL('../../', script);
  assert.equal(new URL('data/products.json', base).pathname, '/uncleLyosha/v5/data/products.json');
  assert.equal(new URL('data/site.json', base).pathname, '/uncleLyosha/v5/data/site.json');
});

test('Windows preview does not require Python or Node on the owner PC', () => {
  assert.ok(exists('start.bat'));
  assert.ok(exists('Start-AirT.ps1'));
  const bat = read('start.bat');
  assert.match(bat, /powershell\.exe/);
  assert.doesNotMatch(bat, /python|node|npm/i);
});

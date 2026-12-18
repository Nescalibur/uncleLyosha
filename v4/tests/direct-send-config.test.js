'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

test('single public config contains the supplied contacts and deployed endpoint', () => {
  const config = JSON.parse(read('data/site.json'));
  assert.equal(config.phone, '+7-916-015-34-71');
  assert.equal(config.email, 'elfyara@gmail.com');
  assert.equal(config.whatsappNumber, '79160153471');
  assert.equal(config.email, 'elfyara@gmail.com');
  assert.match(config.submissionEndpoint, /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/);
});

test('main page loads the direct sender after the existing catalogue code', () => {
  const html = read('index.html');
  assert.match(html, /assets\/js\/site\.js/);
  assert.match(html, /assets\/js\/request-send\.js/);
  assert.doesNotMatch(html, /id="initial-site"/);
});

test('direct sender uses server POST in a hidden iframe, not mailto or wa.me', () => {
  const js = read('assets/js/request-send.js');
  assert.match(js, /form\.method\s*=\s*'POST'/);
  assert.match(js, /form\.target\s*=\s*iframe\.name/);
  assert.match(js, /input\.name\s*=\s*'payload'/);
  assert.match(js, /AIRT_SUBMIT_RESULT/);
  assert.doesNotMatch(js, /mailto:/);
  assert.doesNotMatch(js, /wa\.me/);
});

test('site and sender resolve data relative to their own script location', () => {
  const site = read('assets/js/site.js');
  const sender = read('assets/js/request-send.js');
  assert.match(site, /function appUrl\(path\)/);
  assert.match(site, /fetch\(appUrl\('data\/products\.json'\)/);
  assert.match(sender, /new URL\('\.\.\/\.\.\/', scriptUrl\)/);
  assert.match(sender, /new URL\('data\/site\.json', APP_BASE\)/);
});

test('settings editor loads the current central config and exposes the endpoint field', () => {
  const html = read('tools/site-settings.html');
  assert.match(html, /name="submissionEndpoint"/);
  assert.match(html, /new URL\('\.\.\/data\/site\.json',location\.href\)/);
  assert.match(html, /loadCurrent\(\)/);
});

test('client payload and Apps Script response contract match', () => {
  const client = read('assets/js/request-send.js');
  const server = read('apps-script/Code.gs');
  for (const field of ['nonce','requestId','title','text','contact','replyTo','consent','honeypot','clientStartedAt','files']) {
    assert.match(client, new RegExp(field));
  }
  assert.match(client, /input\.name\s*=\s*'payload'/);
  assert.match(server, /e\.parameter\s*\?\s*e\.parameter\.payload/);
  assert.match(server, /AIRT_SUBMIT_RESULT/);
  assert.match(server, /setXFrameOptionsMode\(HtmlService\.XFrameOptionsMode\.ALLOWALL\)/);
});

test('public region in header is updated from the central site settings', () => {
  const html = read('index.html');
  const js = read('assets/js/site.js');
  assert.match(html, /id="topline-region"/);
  assert.match(js, /top\.textContent=`\$?\{settings\.region\} · Доставка по России`/);
});

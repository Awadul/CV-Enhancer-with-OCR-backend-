const { test } = require('node:test');
const assert = require('node:assert/strict');
const loaded = require('puppeteer');
const puppeteer = loaded.default || loaded;
const { launchPdfBrowser, warmUpPdfBrowser } = require('../dist/utils/pdfBrowser.js');

test('a slow first browser start is given longer than the default 30 seconds', async () => {
  const original = puppeteer.launch;
  let options;
  puppeteer.launch = async value => { options = value; return {}; };
  try { await launchPdfBrowser(); } finally { puppeteer.launch = original; }
  assert.ok(options.timeout >= 60_000);
  assert.equal(options.headless, true);
});
test('warming up closes the browser, and a failure never stops the server', async () => {
  let closed = 0;
  assert.equal(await warmUpPdfBrowser(async () => ({ close: async () => { closed++; } })), true);
  assert.equal(closed, 1);
  assert.equal(await warmUpPdfBrowser(async () => { throw new Error('no browser'); }), false);
});

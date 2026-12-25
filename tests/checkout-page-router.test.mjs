import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LOCAL_SERVER_ORIGIN } from '../scripts/local-server-config.mjs';
import { routeCheckoutPages } from '../scripts/checkout-page-router.mjs';
import { auditPage } from '../scripts/audit-cursor-click-hotspots.mjs';

const checkout = fs.mkdtempSync(path.join(os.tmpdir(), 'checkout-'));
fs.mkdirSync(path.join(checkout, 'promo/demo'), { recursive: true });
fs.mkdirSync(path.join(checkout, 'docs'), { recursive: true });
fs.writeFileSync(path.join(checkout, 'promo/demo/demo.html'), 'this checkout');
fs.writeFileSync(path.join(checkout, 'docs/index.html'), 'docs page');
test.after(() => fs.rmSync(checkout, { recursive: true, force: true }));

async function answer(url) {
  let onRequest;
  const page = { setRequestInterception: async () => {}, on: (event, handler) => { if (event === 'request') onRequest = handler; } };
  await routeCheckoutPages(page, checkout);
  let result;
  onRequest({ url: () => url, continue: () => { result = 'network'; }, respond: (response) => { result = response; } });
  return result;
}

test('local pages come from this checkout, promo first and then the repository root', async () => {
  const promo = await answer(`${LOCAL_SERVER_ORIGIN}/demo/demo.html?clean=true`);
  assert.equal(promo.status, 200);
  assert.equal(String(promo.body), 'this checkout');
  assert.match(promo.contentType, /text\/html/);
  assert.equal(String((await answer(`${LOCAL_SERVER_ORIGIN}/docs/index.html`)).body), 'docs page');
});

test('a missing or escaping path is a 404, never a network request', async () => {
  assert.equal((await answer(`${LOCAL_SERVER_ORIGIN}/demo/gone.html`)).status, 404);
  assert.equal((await answer(`${LOCAL_SERVER_ORIGIN}/%2e%2e/%2e%2e/etc/passwd`)).status, 404);
});

test('other origins still go to the network', async () => {
  assert.equal(await answer('https://fonts.googleapis.com/css2?family=Geist'), 'network');
});

const pageWith = (results) => ({ goto: async () => {}, evaluate: async () => ({ results }) });
const click = { id: 'send', label: 'Send', t: 1, curTipX: 5, curTipY: 5, ripCenterX: 5, ripCenterY: 5, delta: 0, targetHit: true, hasTargetEl: true };

test('hotspot audit fails a page that registers no click events', async () => {
  assert.equal(await auditPage(pageWith([]), { name: 'demo', path: '/demo.html' }), false);
  assert.equal(await auditPage(pageWith([click]), { name: 'demo', path: '/demo.html' }), true);
});

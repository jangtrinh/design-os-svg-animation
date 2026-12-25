import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { TARGETS, openTargetPage } from '../scripts/export-60fps-video.mjs';
import { openEncoder } from '../scripts/video-encoder-pipe.mjs';
import { routeCheckoutPages } from '../scripts/checkout-page-router.mjs';
import { LOCAL_SERVER_ORIGIN } from '../scripts/local-server-config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (args, env = {}) => spawnSync(process.execPath, ['scripts/export-60fps-video.mjs', ...args],
  { cwd: ROOT, encoding: 'utf8', timeout: 20000, env: { ...process.env, CHROME_BIN: '/nonexistent/chrome', ...env } });

test('an unknown target fails and lists the valid ones', () => {
  const result = run(['no-such-target']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /no-such-target/);
  assert.match(result.stderr, /codex, claude, v0, tutorial, origami/);
  assert.doesNotMatch(result.stdout, /COMPLETED/);
});

test('an unknown flag or a bad subframe count fails instead of being ignored', () => {
  assert.match(run(['origami', '--beat-sheet-onyl']).stderr, /--beat-sheet-onyl/);
  assert.match(run(['origami', '--subframes', 'many']).stderr, /--subframes/);
});

test('the --subframes value is not read as a target', () => {
  const result = run(['--subframes', '2'], { FFMPEG_BIN: '/nonexistent/ffmpeg' });
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stderr, /target/i);
});

test('a missing ffmpeg is named before anything renders', () => {
  const result = run(['origami'], { FFMPEG_BIN: '/nonexistent/ffmpeg' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\/nonexistent\/ffmpeg/);
  assert.match(result.stderr, /FFMPEG_BIN/);
  assert.doesNotMatch(result.stderr, /at ChildProcess|node:internal/);
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'encoder-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const frame = Buffer.alloc(1024 * 1024);
const fakeEncoder = (script, outPath) => openEncoder(process.execPath, (pending) => ['-e', script, pending], outPath);
const feed = async (encoder, frames) => {
  for (let i = 0; i < frames; i++) await encoder.write(frame);
  await encoder.finish();
};

test('an encoder that dies mid-render rejects instead of hanging, and keeps the previous video', { timeout: 10000 }, async () => {
  const out = path.join(dir, 'kept.mp4');
  fs.writeFileSync(out, 'previous good video');
  const encoder = fakeEncoder("require('fs').writeFileSync(process.argv[1], 'half'); console.error('disk full'); process.exit(3)", out);
  await assert.rejects(feed(encoder, 64), /code 3[\s\S]*disk full/);
  await encoder.abort();
  assert.equal(fs.readFileSync(out, 'utf8'), 'previous good video');
  assert.deepEqual(fs.readdirSync(dir), ['kept.mp4']);
});

test('an encoder that stops reading early is an error, not a shorter video', { timeout: 10000 }, async () => {
  const encoder = fakeEncoder('process.exit(0)', path.join(dir, 'short.mp4'));
  await assert.rejects(feed(encoder, 64), /before every frame/);
  await encoder.abort();
});

test('an encoder that cannot start rejects', { timeout: 10000 }, async () => {
  const encoder = openEncoder('/nonexistent/ffmpeg', (pending) => [pending], path.join(dir, 'none.mp4'));
  await assert.rejects(feed(encoder, 4), /failed to start/);
  await encoder.abort();
});

test('a finished encode replaces the output', { timeout: 10000 }, async () => {
  const out = path.join(dir, 'new.mp4');
  await feed(fakeEncoder("let n = 0; process.stdin.on('data', (d) => { n += d.length; }).on('end', () => require('fs').writeFileSync(process.argv[1], String(n)))", out), 3);
  assert.equal(fs.readFileSync(out, 'utf8'), String(3 * frame.length));
  assert.ok(!fs.existsSync(path.join(dir, 'new.pending.mp4')));
});

const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const skip = fs.existsSync(CHROME) ? false : 'Chrome is not installed';

test('every target fills the whole video frame', { skip }, async (t) => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'], defaultViewport: { width: 1920, height: 1080 } });
  t.after(() => browser.close());
  for (const [name, config] of Object.entries(TARGETS)) {
    await t.test(name, async () => { await (await openTargetPage(browser, config)).close(); });
  }
});

test('a page with its own export size keeps it at any viewport', { skip }, async (t) => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'], defaultViewport: { width: 1280, height: 720 } });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await routeCheckoutPages(page, ROOT);
  await page.goto(`${LOCAL_SERVER_ORIGIN}/astra-law/astra-law-promo.html?clean=true&autoplay=false`, { waitUntil: 'load' });
  const frame = await page.$eval('.studio-stage-frame', (el) => { const { x, y, width, height } = el.getBoundingClientRect(); return { x, y, width, height }; });
  assert.deepEqual(frame, { x: 0, y: 0, width: 1920, height: 1080 });
});

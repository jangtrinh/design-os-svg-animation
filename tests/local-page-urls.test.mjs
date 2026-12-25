import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPTS = path.join(ROOT, 'scripts');
const PYTHON_ENV = { ...process.env, PYTHONDONTWRITEBYTECODE: '1' };

// dev-server serves promo/ and the repository root; the docs capture scripts serve docs/ themselves.
test('every local page a script opens exists in this repository', () => {
  const missing = [];
  for (const entry of fs.readdirSync(SCRIPTS, { withFileTypes: true }).filter((item) => item.isFile())) {
    const source = fs.readFileSync(path.join(SCRIPTS, entry.name), 'utf8');
    for (const [, page] of source.matchAll(/(?:127\.0\.0\.1:4323|LOCAL_SERVER_ORIGIN\})(\/[\w./-]+\.html)/g)) {
      if (!['promo', 'docs', '.'].some((base) => fs.existsSync(path.join(ROOT, base, page)))) missing.push(`${entry.name}: ${page}`);
    }
    for (const [, page] of source.matchAll(/(?:promo_page\(|PROMO_PAGE = )"([^"]+)"/g)) {
      if (!fs.existsSync(path.join(ROOT, 'promo', page))) missing.push(`${entry.name}: ${page}`);
    }
  }
  assert.deepEqual(missing, []);
});

// Scripts that open a file:// page or start their own server cannot meet a foreign one.
test('every Python script that films through the shared dev server checks the page first', () => {
  const filming = fs.readdirSync(SCRIPTS).filter((name) => name.endsWith('.py'))
    .map((name) => [name, fs.readFileSync(path.join(SCRIPTS, name), 'utf8')])
    .filter(([, source]) => source.includes('--screenshot=') && /4323|SERVER_ORIGIN|promo_page/.test(source) && !source.includes('"http.server"'));
  assert.ok(filming.length >= 4, `found only ${filming.map(([name]) => name)}`);
  assert.deepEqual(filming.filter(([, source]) => !/^ +(?:\w+ = )?promo_page\(/m.test(source)).map(([name]) => name), []);
});

test('capture refuses a page that is missing, foreign or not served', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'served-'));
  const local = path.join(dir, 'page.html');
  const html = '<link href="https://fonts.example/a.css"><link href="style.css?v=2"><script src="app.js"></script><!-- <script src="retired.js"></script> -->';
  fs.writeFileSync(local, html);
  fs.writeFileSync(path.join(dir, 'style.css'), 'a {}');
  fs.writeFileSync(path.join(dir, 'app.js'), 'local engine');
  let engine = 'local engine';
  const server = http.createServer((request, response) => {
    if (request.url.startsWith('/page.html')) response.end(html);
    else if (request.url.startsWith('/style.css')) response.end('a {}');
    else if (request.url.startsWith('/app.js')) response.end(engine);
    else if (request.url.startsWith('/other.html')) response.end('page from another checkout');
    else response.writeHead(404).end('404 Not Found');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  t.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const check = (url) => new Promise((resolve) => {
    execFile('python3', ['-c', 'import sys; sys.path.insert(0, "scripts"); from promo_capture import require_served_page; require_served_page(sys.argv[1], sys.argv[2])', url, local],
      { cwd: ROOT, env: PYTHON_ENV }, (error, stdout, stderr) => resolve({ status: error ? error.code : 0, text: stdout + stderr }));
  });
  assert.equal((await check(`http://127.0.0.1:${port}/page.html`)).status, 0);
  engine = 'engine from another checkout';
  const mixed = await check(`http://127.0.0.1:${port}/page.html`);
  assert.equal(mixed.status, 1, 'same HTML, different script');
  assert.match(mixed.text, /app\.js/);
  const missing = await check(`http://127.0.0.1:${port}/gone.html`);
  assert.equal(missing.status, 1);
  assert.match(missing.text, /404/);
  const foreign = await check(`http://127.0.0.1:${port}/other.html`);
  assert.equal(foreign.status, 1);
  assert.match(foreign.text, /another checkout/);
  const down = await check('http://127.0.0.1:9/page.html');
  assert.equal(down.status, 1);
  assert.match(down.text, /npm run dev/);
  assert.doesNotMatch(down.text, /Traceback/);
});

test('a failed capture or encode keeps the previous video and leaves no partial file', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'encode-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'film.mp4');
  fs.writeFileSync(video, 'previous video');
  const python = (code, ...args) => spawnSync('python3', ['-c', `import sys; sys.path.insert(0, "scripts"); import promo_capture as c; ${code}`, ...args], { cwd: ROOT, env: PYTHON_ENV, encoding: 'utf8' });
  const partial = python('c.encode_video(["sh", "-c", "echo half > $0; echo disk full >&2; exit 1"], sys.argv[1])', video);
  assert.equal(partial.status, 1);
  assert.match(partial.stderr, /disk full/);
  assert.equal(python('c.encode_video(["/nonexistent/ffmpeg"], sys.argv[1])', video).status, 1);
  assert.equal(fs.readFileSync(video, 'utf8'), 'previous video');
  assert.deepEqual(fs.readdirSync(dir), ['film.mp4']);
  fs.writeFileSync(path.join(dir, 'frame_0000.png'), 'png');
  fs.writeFileSync(path.join(dir, 'frame_0001.png'), '');
  assert.match(python('c.require_frames(sys.argv[1], 2)', dir).stderr, /\[1\]/);
  assert.equal(python('c.encode_video(["sh", "-c", "echo new > $0"], sys.argv[1])', video).status, 0);
  assert.equal(fs.readFileSync(video, 'utf8'), 'new\n');
});

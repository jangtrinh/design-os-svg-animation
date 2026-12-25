import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPTS = path.join(ROOT, 'scripts');

// dev-server serves promo/ and the repository root; the docs capture scripts serve docs/ themselves.
test('every local page a script opens exists in this repository', () => {
  const missing = [];
  for (const name of fs.readdirSync(SCRIPTS)) {
    const source = fs.readFileSync(path.join(SCRIPTS, name), 'utf8');
    for (const [, page] of source.matchAll(/(?:127\.0\.0\.1:4323|LOCAL_SERVER_ORIGIN\})(\/[\w./-]+\.html)/g)) {
      if (!['promo', 'docs', '.'].some((base) => fs.existsSync(path.join(ROOT, base, page)))) missing.push(`${name}: ${page}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('capture refuses a page that is missing, foreign or not served', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'served-'));
  const local = path.join(dir, 'page.html');
  fs.writeFileSync(local, 'local page');
  const server = http.createServer((request, response) => {
    if (request.url.startsWith('/page.html')) response.end('local page');
    else if (request.url.startsWith('/other.html')) response.end('page from another checkout');
    else response.writeHead(404).end('404 Not Found');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  t.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const check = (url) => new Promise((resolve) => {
    execFile('python3', ['-c', 'import sys; sys.path.insert(0, "scripts"); from promo_capture import require_served_page; require_served_page(sys.argv[1], sys.argv[2])', url, local],
      { cwd: ROOT }, (error, stdout, stderr) => resolve({ status: error ? error.code : 0, text: stdout + stderr }));
  });
  assert.equal((await check(`http://127.0.0.1:${port}/page.html`)).status, 0);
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

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gates-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const run = (bin, args, cwd = ROOT) => {
  const result = spawnSync(bin, args, { cwd, encoding: 'utf8', timeout: 30000 });
  return { status: result.status, text: `${result.stdout}${result.stderr}` };
};
const write = (relative, content) => {
  const file = path.join(dir, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
};

const auditDir = (target) => run('python3', ['scripts/jev-svg-auditor.py', 'audit-dir', target]);
const auditSvg = (body, viewBox = '0 0 24 24') =>
  run('python3', ['scripts/jev-svg-auditor.py', 'audit-svg', write('one.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"><title>t</title>${body}</svg>`)]);

test('svg audit fails when there is nothing to audit', () => {
  fs.mkdirSync(path.join(dir, 'empty'));
  for (const target of [path.join(dir, 'gone'), path.join(dir, 'empty'), write('plain/file.svg', '<svg/>')]) {
    const { status, text } = auditDir(target);
    assert.equal(status, 1, `${target}: ${text}`);
    assert.doesNotMatch(text, /Traceback/);
  }
  const missing = run('python3', ['scripts/jev-svg-auditor.py', 'audit-svg', path.join(dir, 'gone.svg')]);
  assert.equal(missing.status, 1);
  assert.doesNotMatch(missing.text, /Traceback/);
  assert.match(missing.text, /gone\.svg/);
});

test('svg audit reads subfolders and says why a file failed', () => {
  write('tree/ok.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><title>t</title></svg>');
  write('tree/deep/broken.svg', '<svg><path</svg>');
  const { status, text } = auditDir(path.join(dir, 'tree'));
  assert.equal(status, 1);
  assert.match(text, /deep\/broken\.svg/);
  assert.match(text, /Malformed XML/);
  assert.match(text, /1\/2 passed/);
});

test('svg audit handles folders named like files, unreadable links and upper-case extensions', () => {
  write('mixed/LOGO.SVG', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><title>t</title></svg>');
  fs.mkdirSync(path.join(dir, 'mixed/icons.svg'));
  const healthy = auditDir(path.join(dir, 'mixed'));
  assert.equal(healthy.status, 0, healthy.text);
  assert.match(healthy.text, /1\/1 passed/);
  fs.symlinkSync('nowhere', path.join(dir, 'mixed/link.svg'));
  const broken = auditDir(path.join(dir, 'mixed'));
  assert.equal(broken.status, 1);
  assert.match(broken.text, /link\.svg/);
  assert.doesNotMatch(broken.text, /Traceback/);
});

test('svg audit rejects XML that is not an SVG', () => {
  assert.equal(run('python3', ['scripts/jev-svg-auditor.py', 'audit-svg', write('note.svg', '<note viewBox="0 0 1 1"/>')]).status, 1);
});

test('svg audit rejects non-finite viewBox values and accepts comma separators', () => {
  assert.equal(auditSvg('', '0 0 inf 24').status, 1);
  assert.equal(auditSvg('', 'nan 0 24 24').status, 1);
  assert.equal(auditSvg('', '0,0,24,24').status, 0);
  assert.equal(auditSvg('', '0, 0, 24, 24').status, 0);
});

const GUARD_FILES = ['scripts/motion-preflight-guard.py', 'scripts/export-codex-promo.py', 'scripts/export-promo-video.py',
  'promo/codex-app/codex-app-promo.html', 'promo/codex-app/codex-app-engine.js',
  'promo/claude-design/claude-design-promo.html', 'promo/claude-design/claude-design-engine.js'];
function guardWith(name, change) {
  const checkout = path.join(dir, `guard-${name}`);
  for (const file of GUARD_FILES) {
    fs.mkdirSync(path.dirname(path.join(checkout, file)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, file), path.join(checkout, file));
  }
  change(checkout);
  return run('python3', ['scripts/motion-preflight-guard.py'], checkout);
}
const edit = (checkout, file, from, to) => {
  const target = path.join(checkout, file);
  const before = fs.readFileSync(target, 'utf8');
  assert.ok(before.includes(from), `${file} should contain ${from}`);
  fs.writeFileSync(target, before.replaceAll(from, to));
};

test('guard passes the unchanged promos and reports the spring values it read', () => {
  assert.equal(guardWith('clean', () => {}).status, 0);
  const { status, text } = guardWith('softer', (checkout) => {
    edit(checkout, 'promo/codex-app/codex-app-engine.js', 'const zeta = 0.65', 'let zeta = 0.7');
    edit(checkout, 'promo/codex-app/codex-app-promo.html', '</body>', '<!-- <use href="#retired"></use> --></body>');
  });
  assert.equal(status, 0, text);
  assert.match(text, /zeta=0\.7, omega=7\.5/);
});

test('guard fails when a file it inspects is missing', () => {
  for (const file of GUARD_FILES.slice(1)) {
    const { status, text } = guardWith(`gone-${path.basename(file)}`, (checkout) => fs.rmSync(path.join(checkout, file)));
    assert.equal(status, 1, `${file}: ${text}`);
    assert.match(text, new RegExp(path.basename(file).replaceAll('.', '\\.')));
    assert.doesNotMatch(text, /READY FOR BROADCAST/);
  }
});

test('guard fails when an engine loses the seekable clock or a <use> points nowhere', () => {
  const clock = guardWith('clock', (checkout) => edit(checkout, 'promo/codex-app/codex-app-engine.js', 'window.__seekToTime =', '// window.__seekToTime ='));
  assert.equal(clock.status, 1, clock.text);
  assert.match(clock.text, /__seekToTime/);
  const icon = guardWith('icon', (checkout) => edit(checkout, 'promo/codex-app/codex-app-promo.html', 'id="icon-arrow-up"', 'id="icon-renamed"'));
  assert.equal(icon.status, 1, icon.text);
  assert.match(icon.text, /icon-arrow-up/);
});

test('guard reads the spring damping from code, not from the comment above it', () => {
  const { text } = guardWith('spring', (checkout) => edit(checkout, 'promo/codex-app/codex-app-engine.js', 'const zeta = 0.65', '// const zeta = 0.65\n/*\n    const zeta = 0.65;\n*/\n    const zeta = 1.4'));
  assert.match(text, /zeta=1\.4 is outside/);
  assert.doesNotMatch(text, /READY FOR BROADCAST/);
});

test('player compile fails on a missing or invalid spec instead of shipping the sample scene', () => {
  const out = path.join(dir, 'player.html');
  const compile = (spec) => run(process.execPath, ['scripts/export-player-deliverable.mjs', '--spec', spec, '--out', out]);
  const missing = compile(path.join(dir, 'gone.json'));
  assert.equal(missing.status, 1, missing.text);
  assert.match(missing.text, /gone\.json/);
  const invalid = compile(write('bad.json', '{ "title": '));
  assert.equal(invalid.status, 1);
  assert.match(invalid.text, /bad\.json/);
  for (const content of ['null', '[]', '42', '"text"']) assert.equal(compile(write('shape.json', content)).status, 1, content);
  const bare = (...args) => run(process.execPath, ['scripts/export-player-deliverable.mjs', '--out', out, ...args]);
  assert.equal(bare('--spec').status, 1);
  assert.match(bare('--spek', 'a.json').text, /--spek/);
  assert.match(bare('--title', '--spec').text, /--title/, 'an option is not the value of the one before it');
  assert.ok(!fs.existsSync(out));
  assert.equal(compile(write('good.json', '{ "title": "Mine" }')).status, 0);
  assert.match(fs.readFileSync(out, 'utf8'), /Mine/);
  assert.equal(bare('--title', '').status, 0, 'an empty title is still allowed');
});

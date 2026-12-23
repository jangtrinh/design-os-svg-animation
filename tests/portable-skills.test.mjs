/* Portable line-art-motion and motion-video-recreation skills: bundled files exist,
 * match canonical sources, SKILL.md links resolve inside a copied skill folder,
 * and the repository locator finds this checkout. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BUNDLES, bundleDrift } from '../scripts/sync-portable-skills.mjs';
import { locateDesignOsRepo } from '../scripts/locate-design-os-repo.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKILLS = Object.keys(BUNDLES);

function readSkill(name) {
  return fs.readFileSync(path.join(ROOT, 'skills', name, 'SKILL.md'), 'utf8');
}

function markdownLinks(text) {
  return [...text.matchAll(/\[[^\]]*]\(([^)]+)\)/g)].map((m) => m[1]).filter((href) => !href.startsWith('http'));
}

test('portable skill bundles match canonical repository files', () => {
  for (const name of SKILLS) {
    assert.deepEqual(bundleDrift(name), [], `${name} bundle is stale`);
  }
});

test('each portable SKILL.md tells the user to clone the engine and has no repo-escaping links', () => {
  for (const name of SKILLS) {
    const text = readSkill(name);
    assert.match(text, /git clone https:\/\/github\.com\/jangtrinh\/design-os-svg-animation\.git/);
    assert.match(text, /Installing this skill copies only this folder/);
    assert.doesNotMatch(text, /\.\.\/\.\.\//);
    assert.equal(text.match(/^name: (.+)$/m)[1].trim(), name);
  }
});

test('relative SKILL.md links resolve when only the skill folder is copied', () => {
  for (const name of SKILLS) {
    const copied = fs.mkdtempSync(path.join(os.tmpdir(), `${name}-skill-`));
    fs.cpSync(path.join(ROOT, 'skills', name), copied, { recursive: true });
    const text = fs.readFileSync(path.join(copied, 'SKILL.md'), 'utf8');
    for (const href of markdownLinks(text)) {
      const target = path.resolve(copied, href);
      assert.ok(target.startsWith(copied), `${name}: ${href} escapes the skill folder`);
      assert.ok(fs.existsSync(target), `${name}: ${href} is missing from the copied skill folder`);
    }
    for (const entry of BUNDLES[name]) {
      assert.ok(fs.existsSync(path.join(copied, entry.to)), `${name}: bundled ${entry.to} missing after copy`);
    }
    fs.rmSync(copied, { recursive: true, force: true });
  }
});

test('locate-repo finds this checkout from the repository root and from a skill folder', () => {
  assert.equal(locateDesignOsRepo({ cwd: ROOT }), ROOT);
  assert.equal(locateDesignOsRepo({ cwd: path.join(ROOT, 'skills', 'line-art-motion') }), ROOT);
  const isolated = fs.mkdtempSync(path.join(os.tmpdir(), 'no-engine-'));
  const copiedLocator = path.join(isolated, 'locate-repo.mjs');
  fs.copyFileSync(path.join(ROOT, 'scripts/locate-design-os-repo.mjs'), copiedLocator);
  const missing = spawnSync(process.execPath, [copiedLocator], {
    encoding: 'utf8',
    cwd: isolated,
    env: { ...process.env, DESIGN_OS_SVG_ANIMATION_ROOT: '' },
  });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /git clone https:\/\/github\.com\/jangtrinh\/design-os-svg-animation\.git/);
  fs.rmSync(isolated, { recursive: true, force: true });
});

test('line-art-motion commands and case paths match the current repository', () => {
  const text = readSkill('line-art-motion');
  for (const rel of [
    'scripts/new-line-art-case.mjs',
    'scripts/trace-line-art-centerline.py',
    'scripts/build-line-art-geometry.mjs',
    'scripts/extract-line-art-silhouette.py',
    'scripts/render-drone-404-deliverable.mjs',
    'scripts/sync-line-art-pages.mjs',
    'scripts/requirements-line-art.txt',
    'research/drone-404/drone-parts.json',
    'plans/cases/drone-404-svg-animation.md',
    'docs/pipelines/line-art-to-motion-pipeline.md',
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), rel);
    assert.ok(text.includes(path.basename(rel)) || text.includes(rel), `SKILL.md does not mention ${rel}`);
  }
  assert.match(text, /plans\/cases\/<case>\.md/);
  assert.doesNotMatch(text, /plans\/<case>\.md/);
  assert.match(text, /--source vector/);
  const pipeline = fs.readFileSync(path.join(ROOT, 'docs/pipelines/line-art-to-motion-pipeline.md'), 'utf8');
  assert.match(pipeline, /plans\/cases\/<case>\.md/);
  assert.doesNotMatch(pipeline, /plans\/<case>\.md/);
});

test('motion-video-recreation commands and runtime paths match the current repository', () => {
  const text = readSkill('motion-video-recreation');
  for (const rel of [
    'scripts/detect-scene-cuts.mjs',
    'scripts/extract-audio-waveform.mjs',
    'src/runtime/hyperframes-engine.mjs',
    'src/runtime/hyperframes-motion-presets.mjs',
    'schemas/motion-ir.schema.json',
    'docs/pipelines/motion-video-recreation-pipeline.md',
    'docs/pipelines/motion-video-recreation-workflow-guide.md',
    'skills/product-designer/SKILL.md',
    'AGENTS.md',
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), rel);
  }
  assert.match(text, /scripts\/detect-scene-cuts\.mjs/);
  assert.match(text, /src\/runtime\/hyperframes-engine\.mjs/);
  assert.match(text, /schemas\/motion-ir\.schema\.json/);
});

test('bundled self-contained helpers print usage without the rest of the engine', () => {
  const cuts = spawnSync(process.execPath, [path.join(ROOT, 'skills/motion-video-recreation/scripts/detect-scene-cuts.mjs')], {
    encoding: 'utf8',
  });
  assert.equal(cuts.status, 1);
  assert.match(cuts.stdout, /Usage: node scripts\/detect-scene-cuts\.mjs/);

  const wave = spawnSync(process.execPath, [path.join(ROOT, 'skills/motion-video-recreation/scripts/extract-audio-waveform.mjs')], {
    encoding: 'utf8',
  });
  assert.equal(wave.status, 1);
  assert.match(wave.stdout, /Usage: node scripts\/extract-audio-waveform\.mjs/);
});

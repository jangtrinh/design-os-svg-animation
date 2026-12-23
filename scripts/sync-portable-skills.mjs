#!/usr/bin/env node
/**
 * sync-portable-skills.mjs — copy each portable skill's required docs, templates,
 * and self-contained helpers into skills/<name>/ so installing only that folder
 * still has the files SKILL.md names.
 *
 * Canonical sources stay in the repository. Bundled markdown snapshots rewrite
 * docs/pipelines-relative links (`../../plans/...`) into repository-root paths.
 *
 * Usage:
 *   node scripts/sync-portable-skills.mjs --write
 *   node scripts/sync-portable-skills.mjs --check
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SNAPSHOT_BANNER = (canonical) =>
  `<!-- Bundled snapshot of ${canonical}. Paths in this file are relative to the cloned design-os-svg-animation repository root, except sibling files that live in this skill folder. -->\n\n`;

/** @type {Record<string, Array<{ from: string, to: string, snapshot?: boolean }>>} */
export const BUNDLES = {
  'line-art-motion': [
    { from: 'LICENSE', to: 'LICENSE' },
    { from: 'scripts/locate-design-os-repo.mjs', to: 'locate-repo.mjs' },
    { from: 'docs/pipelines/line-art-to-motion-pipeline.md', to: 'line-art-to-motion-pipeline.md', snapshot: true },
    { from: 'skills/product-designer/SKILL.md', to: 'product-designer.md' },
    { from: 'scripts/requirements-line-art.txt', to: 'requirements-line-art.txt' },
    { from: 'research/drone-404/drone-parts.json', to: 'templates/drone-parts.json' },
    { from: 'plans/cases/drone-404-svg-animation.md', to: 'examples/drone-404-svg-animation.md' },
    { from: 'scripts/trace-line-art-centerline.py', to: 'scripts/trace-line-art-centerline.py' },
    { from: 'scripts/extract-line-art-silhouette.py', to: 'scripts/extract-line-art-silhouette.py' },
  ],
  'motion-video-recreation': [
    { from: 'LICENSE', to: 'LICENSE' },
    { from: 'scripts/locate-design-os-repo.mjs', to: 'locate-repo.mjs' },
    { from: 'AGENTS.md', to: 'AGENTS.md' },
    { from: 'skills/product-designer/SKILL.md', to: 'product-designer.md' },
    { from: 'docs/pipelines/motion-video-recreation-pipeline.md', to: 'motion-video-recreation-pipeline.md', snapshot: true },
    { from: 'docs/pipelines/motion-video-recreation-workflow-guide.md', to: 'motion-video-recreation-workflow-guide.md', snapshot: true },
    { from: 'schemas/motion-ir.schema.json', to: 'schemas/motion-ir.schema.json' },
    { from: 'scripts/detect-scene-cuts.mjs', to: 'scripts/detect-scene-cuts.mjs' },
    { from: 'scripts/extract-audio-waveform.mjs', to: 'scripts/extract-audio-waveform.mjs' },
    { from: 'src/runtime/hyperframes-engine.mjs', to: 'runtime/hyperframes-engine.mjs' },
    { from: 'src/runtime/hyperframes-extra-beats.mjs', to: 'runtime/hyperframes-extra-beats.mjs' },
    { from: 'src/runtime/hyperframes-motion-presets.mjs', to: 'runtime/hyperframes-motion-presets.mjs' },
  ],
};

export function renderBundleFile(entry, sourceText) {
  if (!entry.snapshot) return sourceText;
  const rewritten = sourceText.replaceAll('](../../', '](');
  return SNAPSHOT_BANNER(entry.from) + rewritten;
}

function skillDir(name) {
  return path.join(ROOT, 'skills', name);
}

export function expectedBundle(name) {
  const entries = BUNDLES[name];
  if (!entries) throw new Error(`unknown skill bundle: ${name}`);
  return entries.map((entry) => {
    const source = fs.readFileSync(path.join(ROOT, entry.from), 'utf8');
    return { ...entry, contents: renderBundleFile(entry, source) };
  });
}

export function writeBundle(name) {
  const dir = skillDir(name);
  for (const file of expectedBundle(name)) {
    const dest = path.join(dir, file.to);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, file.contents);
  }
}

export function bundleDrift(name) {
  const dir = skillDir(name);
  const drift = [];
  for (const file of expectedBundle(name)) {
    const dest = path.join(dir, file.to);
    if (!fs.existsSync(dest)) {
      drift.push(`missing ${path.relative(ROOT, dest)}`);
      continue;
    }
    const have = fs.readFileSync(dest, 'utf8');
    if (have !== file.contents) drift.push(`stale ${path.relative(ROOT, dest)}`);
  }
  return drift;
}

function main() {
  const write = process.argv.includes('--write');
  const check = process.argv.includes('--check') || !write;
  if (write) {
    for (const name of Object.keys(BUNDLES)) writeBundle(name);
    console.log(`wrote portable skill bundles: ${Object.keys(BUNDLES).join(', ')}`);
  }
  if (check) {
    const drift = Object.keys(BUNDLES).flatMap((name) => bundleDrift(name));
    if (drift.length) {
      for (const item of drift) console.error(item);
      console.error('Run: node scripts/sync-portable-skills.mjs --write');
      process.exit(1);
    }
    console.log('ok: portable skill bundles match their canonical sources');
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();

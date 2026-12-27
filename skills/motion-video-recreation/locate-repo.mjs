#!/usr/bin/env node
/**
 * locate-design-os-repo.mjs — print the design-os-svg-animation checkout root.
 *
 * Search order:
 *   1. DESIGN_OS_SVG_ANIMATION_ROOT
 *   2. current working directory and its parents
 *   3. this file's directory and its parents (skill folder inside a checkout)
 *
 * Exit 1 with clone instructions when no checkout is found.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MARKERS = [
  'package.json',
  'scripts/anti-flop-gate.py',
  'skills/line-art-motion/SKILL.md',
  'skills/motion-video-recreation/SKILL.md',
];

export function isDesignOsRoot(dir) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    return pkg.name === 'design-os-svg-animation'
      && MARKERS.every((rel) => fs.existsSync(path.join(dir, rel)));
  } catch {
    return false;
  }
}

export function walkForRoot(start) {
  let dir = path.resolve(start);
  for (;;) {
    if (isDesignOsRoot(dir)) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

export function locateDesignOsRepo({
  cwd = process.cwd(),
  env = process.env,
  fromFile = fileURLToPath(import.meta.url),
} = {}) {
  const fromEnv = env.DESIGN_OS_SVG_ANIMATION_ROOT;
  if (fromEnv && isDesignOsRoot(fromEnv)) return path.resolve(fromEnv);
  return walkForRoot(cwd) || walkForRoot(path.dirname(fromFile));
}

export const CLONE_HELP = `Clone the engine first, then run commands from that checkout:
  git clone https://github.com/jangtrinh/design-os-svg-animation.git
  cd design-os-svg-animation
  npm ci
Or set DESIGN_OS_SVG_ANIMATION_ROOT to an existing checkout.`;

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = locateDesignOsRepo();
  if (!root) {
    console.error(CLONE_HELP);
    process.exit(1);
  }
  console.log(root);
}

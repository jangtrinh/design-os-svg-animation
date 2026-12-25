#!/usr/bin/env node
/**
 * 60fps Broadcast Video Exporter for Facebook & Social Platforms
 * Renders deterministic, frame-accurate 60fps 1080p MP4 videos for Codex and Claude promo animations.
 * 
 * Features:
 * - Direct memory-piped MJPEG stream into FFmpeg (zero disk space consumed for temporary frames)
 * - H.264 High Profile 4.2, YUV420P, CRF 17, Rec.709 colorimetry
 * - Silent stereo AAC 44.1kHz audio track for 100% Facebook / IG upload compliance
 * - Faststart moov atom optimization for instant streaming
 *
 * Pages are read from this checkout, so no dev server is needed. A failed export keeps the previous MP4.
 * CHROME_BIN / FFMPEG_BIN override the binaries.
 *
 * Usage:
 *   node scripts/export-60fps-video.mjs [codex|claude|v0|tutorial|origami|all] [--subframes K] [--beat-sheet|--beat-sheet-only]
 */

import puppeteer from 'puppeteer-core';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { LOCAL_SERVER_ORIGIN } from './local-server-config.mjs';
import { routeCheckoutPages } from './checkout-page-router.mjs';
import { seekWithCssMotion } from './css-motion-clock.mjs';
import { assertFfmpeg, ffmpegBin, openEncoder } from './video-encoder-pipe.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PROMO_DIR = path.join(ROOT_DIR, 'promo');
const DOCS_PROMO_DIR = path.join(ROOT_DIR, 'docs', 'promo');

const CHROME_BIN = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export const TARGETS = {
  codex: {
    name: 'OpenAI Codex App Promo',
    url: `${LOCAL_SERVER_ORIGIN}/codex-app/codex-app-promo.html?clean=true&autoplay=false`,
    duration: 38.0,
    fps: 60,
    width: 1920,
    height: 1080,
    outputFilename: 'codex-app/codex-app-promo.mp4'
  },
  claude: {
    name: 'Claude Design Master Promo',
    url: `${LOCAL_SERVER_ORIGIN}/claude-design/claude-design-promo.html?clean=true&autoplay=false`,
    duration: 82.0,
    fps: 60,
    width: 1920,
    height: 1080,
    outputFilename: 'claude-design/claude-design-promo.mp4'
  },
  v0: {
    name: 'Vercel v0: Generative UI Launch Video',
    url: `${LOCAL_SERVER_ORIGIN}/v0-generative-ui/v0-generative-ui.html?clean=true&autoplay=false`,
    duration: 47.5,
    fps: 60,
    width: 1920,
    height: 1080,
    outputFilename: 'v0-generative-ui/v0-generative-ui.mp4'
  },
  tutorial: {
    name: 'Design OS Tutorial Explainer (OpenAI Templates Edition)',
    url: `${LOCAL_SERVER_ORIGIN}/design-os-tutorial/design-os-tutorial.html?clean=true&autoplay=false`,
    duration: 30.0,
    fps: 60,
    width: 1920,
    height: 1080,
    outputFilename: 'design-os-tutorial/design-os-tutorial.mp4'
  },
  origami: {
    name: 'DESIGN:OS Origami CAD — 15s 120BPM Monochrome Motion Showreel',
    url: `file://${path.join(PROMO_DIR, 'origami-cad', 'origami-cad-promo.html')}?clean=true&autoplay=false`,
    duration: 15.0,
    fps: 60,
    subframes: 3,
    bpm: 120,
    width: 1920,
    height: 1080,
    audioFilename: 'origami-cad/origami-cad-promo.wav',
    outputFilename: 'origami-cad/origami-cad-promo.mp4'
  }
};

async function renderBeatSheet(page, key, config) {
  const bpm = config.bpm || 120;
  const beatSec = 60 / bpm;
  const totalBeats = Math.round(config.duration / beatSec);
  const beatDir = `/tmp/design_os_beats_${key}`;
  fs.mkdirSync(beatDir, { recursive: true });

  console.log(`🎼 Rendering ${totalBeats}-beat pre-flight contact sheet (${bpm} BPM)...`);
  for (let b = 0; b < totalBeats; b++) {
    const t = b === totalBeats - 1 ? config.duration : b * beatSec + beatSec * 0.5;
    await page.evaluate(seekWithCssMotion, t);
    const frameFile = path.join(beatDir, `beat_${String(b).padStart(2, '0')}.png`);
    await page.screenshot({ path: frameFile, type: 'png' });
  }

  const sheetPath = path.join(PROMO_DIR, path.dirname(config.outputFilename), `${key}-beat-sheet.png`);
  await new Promise((resolve, reject) => {
    const cols = 6;
    const rows = Math.ceil(totalBeats / cols);
    const ff = spawn(ffmpegBin(), [
      '-y',
      '-framerate', '1',
      '-i', path.join(beatDir, 'beat_%02d.png'),
      '-vf', `scale=384:216,tile=${cols}x${rows}:padding=4:margin=4:color=0x1A1A1A`,
      '-frames:v', '1',
      sheetPath
    ]);
    ff.on('error', reject);
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`Beat sheet FFmpeg exited ${code}`))));
  });
  console.log(`✅ Beat sheet saved: ${sheetPath}`);
}

/** Open a target ready to capture, or throw when the export would film an error page or a cropped stage. */
export async function openTargetPage(browser, config) {
  const page = await browser.newPage();
  await routeCheckoutPages(page, ROOT_DIR);
  const response = await page.goto(config.url, { waitUntil: 'load', timeout: 30000 });
  if (!response?.ok()) throw new Error(`${config.url}: HTTP ${response?.status()}`);
  const seekable = await page.evaluate(() => typeof (window.seek ?? window.__seekToTime) === 'function');
  if (!seekable) throw new Error(`${config.url} exposes neither window.seek nor window.__seekToTime`);
  const stage = await page.evaluate(() => {
    const frame = ['video-stage-frame', 'video-stage', 'stage'].map((id) => document.getElementById(id)).find(Boolean);
    if (!frame) return 'no stage element';
    const { x, y, width, height } = frame.getBoundingClientRect();
    return [x, y, width, height].map(Math.round).join(',');
  });
  const viewport = `0,0,${config.width},${config.height}`;
  if (stage !== viewport) throw new Error(`${config.url}: the stage is at ${stage}, not ${viewport}, so the video would be cropped`);
  return page;
}

async function encodeFrames(page, config, outputPath, subframes) {
  const captureFps = config.fps * subframes;
  const totalSubframes = Math.round(config.duration * config.fps) * subframes;
  const audioPath = config.audioFilename ? path.join(PROMO_DIR, config.audioFilename) : null;
  const hasAudioFile = audioPath && fs.existsSync(audioPath);

  const weights = subframes === 3 ? '1 2 1' : Array.from({ length: subframes }, () => '1').join(' ');
  const vfFilter = subframes > 1
    ? ['-vf', `tmix=frames=${subframes}:weights='${weights}',fps=${config.fps}`]
    : [];

  const ffmpegArgs = (videoPath) => [
    '-y',
    '-f', 'image2pipe',
    '-vcodec', 'mjpeg',
    '-r', String(captureFps),
    '-i', '-',
    ...(hasAudioFile
      ? ['-i', audioPath]
      : ['-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100']),
    ...vfFilter,
    '-c:v', 'libx264',
    '-profile:v', 'high',
    '-level', '4.2',
    '-pix_fmt', 'yuv420p',
    '-preset', 'fast',
    '-crf', '17',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-colorspace', 'bt709',
    '-c:a', 'aac',
    '-b:a', hasAudioFile ? '192k' : '128k',
    '-ar', '44100',
    '-shortest',
    '-movflags', '+faststart',
    videoPath
  ];

  const encoder = openEncoder(ffmpegBin(), ffmpegArgs, outputPath);
  const startTime = Date.now();
  let lastLogTime = startTime;

  try {
    for (let sf = 0; sf < totalSubframes; sf++) {
      const timeSec = sf / captureFps;

      await page.evaluate(seekWithCssMotion, timeSec);

      // Capture crisp JPEG buffer (quality: 96 for visually lossless rendering)
      const buf = await page.screenshot({ type: 'jpeg', quality: 96 });

      await encoder.write(buf);

      const now = Date.now();
      if (now - lastLogTime > 2500 || sf === totalSubframes - 1) {
        const elapsed = (now - startTime) / 1000;
        const currentFps = (sf + 1) / elapsed;
        const progress = (((sf + 1) / totalSubframes) * 100).toFixed(1);
        const remainingSec = ((totalSubframes - (sf + 1)) / currentFps).toFixed(0);
        process.stdout.write(`\r  [${sf + 1}/${totalSubframes}] ${progress}% | ${currentFps.toFixed(1)} sf/s | Elapsed: ${elapsed.toFixed(0)}s | ETA: ${remainingSec}s `);
        lastLogTime = now;
      }
    }

    process.stdout.write('\n');
    console.log('Finalizing FFmpeg encoding...');
    await encoder.finish();
  } catch (error) {
    await encoder.abort();
    throw error;
  }
}

async function renderTarget(key, config, cliFlags = {}) {
  const subframes = cliFlags.subframes || config.subframes || 1;
  const captureFps = config.fps * subframes;
  const totalFrames = Math.round(config.duration * config.fps);
  const totalSubframes = totalFrames * subframes;

  console.log(`\n============================================================`);
  console.log(`🎬 STARTING 60FPS EXPORT: ${config.name}`);
  console.log(`Duration: ${config.duration}s | Output: ${config.fps} fps | Subframes: ${subframes}x (${captureFps} fps)`);
  console.log(`Total Subframes to Render: ${totalSubframes.toLocaleString()}`);
  console.log(`============================================================\n`);

  const outputPath = path.join(PROMO_DIR, config.outputFilename);
  const docsOutputPath = path.join(DOCS_PROMO_DIR, config.outputFilename);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  const w = config.width || 1920;
  const h = config.height || 1080;

  // 1. Launch Puppeteer Headless Chrome
  const browser = await puppeteer.launch({
    executablePath: CHROME_BIN,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-gpu',
      `--window-size=${w},${h}`,
      '--hide-scrollbars',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding'
    ],
    defaultViewport: {
      width: w,
      height: h,
      deviceScaleFactor: 1
    }
  });

  const startTime = Date.now();
  try {
    // The beat sheet seeks through the whole scene; a page of its own keeps that state out of the video.
    if (cliFlags.beatSheet) {
      const sheetPage = await openTargetPage(browser, config);
      await renderBeatSheet(sheetPage, key, config);
      await sheetPage.close();
    }
    if (cliFlags.beatSheetOnly) return;
    await encodeFrames(await openTargetPage(browser, config), config, outputPath, subframes);
  } finally {
    await browser.close();
  }

  // Sync to docs/promo for GitHub Pages showcase
  if (fs.existsSync(DOCS_PROMO_DIR)) {
    fs.mkdirSync(path.dirname(docsOutputPath), { recursive: true });
    fs.copyFileSync(outputPath, docsOutputPath);
  }

  const stat = fs.statSync(outputPath);
  const mb = (stat.size / (1024 * 1024)).toFixed(2);
  const totalElapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  console.log(`✅ Success! Rendered in ${totalElapsed}s`);
  console.log(`📦 Output File: ${outputPath}`);
  console.log(`📦 Size:        ${mb} MB`);
  console.log(`📦 Framerate:   60 fps constant`);
}

function parseArgs(args) {
  const known = Object.keys(TARGETS);
  const isTarget = (name) => name === 'all' || known.includes(name);
  const cliFlags = {};
  let target;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--beat-sheet') cliFlags.beatSheet = true;
    else if (arg === '--beat-sheet-only') cliFlags.beatSheet = cliFlags.beatSheetOnly = true;
    else if (arg === '--subframes') {
      const hasValue = args[i + 1] !== undefined && !args[i + 1].startsWith('--') && !isTarget(args[i + 1]);
      cliFlags.subframes = hasValue ? Number(args[++i]) : 3;
      if (!(Number.isInteger(cliFlags.subframes) && cliFlags.subframes > 0)) throw new Error(`--subframes must be a positive whole number, got ${args[i]}`);
    } else if (arg.startsWith('--')) throw new Error(`unknown flag ${arg}`);
    else if (target !== undefined) throw new Error(`one target at a time, got ${target} and ${arg}`);
    else target = arg;
  }
  target ??= 'all';
  if (!isTarget(target)) throw new Error(`unknown target "${target}"; expected all or one of ${known.join(', ')}`);
  return { targets: target === 'all' ? known : [target], cliFlags };
}

async function main() {
  const { targets, cliFlags } = parseArgs(process.argv.slice(2));
  assertFfmpeg();
  if (!fs.existsSync(CHROME_BIN)) throw new Error(`Chrome not found at ${CHROME_BIN}. Set CHROME_BIN to its path.`);

  for (const key of targets) await renderTarget(key, TARGETS[key], cliFlags);

  console.log('\n🎉 ALL 60FPS VIDEO EXPORTS COMPLETED SUCCESSFULLY!\n');
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === __filename) {
  main().catch((err) => {
    console.error(`\n❌ Export Error: ${err.message}`);
    process.exit(1);
  });
}


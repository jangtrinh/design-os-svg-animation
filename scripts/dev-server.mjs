#!/usr/bin/env node
/**
 * dev-server.mjs — Design OS Motion Engine Local Dev Server
 * 
 * High-performance static server with Range support, CORS headers,
 * and unified routing across /promo and /docs.
 */

import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { LOCAL_SERVER_PORT, LOCAL_SERVER_HOST, LOCAL_SERVER_ORIGIN, MIME_TYPES, resolveCheckoutFile } from './local-server-config.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PROMO_DIR = path.join(ROOT_DIR, 'promo');

const PORT = LOCAL_SERVER_PORT;

function resolveFilePath(reqUrl) {
  const urlPath = reqUrl.split('?')[0];

  if (urlPath === '/' || urlPath === '') {
    const landing = path.join(PROMO_DIR, 'design-os-tutorial/design-os-tutorial.html');
    return fs.existsSync(landing) ? landing : null; // a moved landing page must 404, not crash the server
  }

  return resolveCheckoutFile(ROOT_DIR, reqUrl);
}

const server = http.createServer((req, res) => {
  // CORS Headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const filePath = resolveFilePath(req.url);

  if (!filePath) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`404 Not Found: ${req.url}`);
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`404 Not Found: ${req.url}`);
    return;
  }

  // Handle Range requests for video seeking (.mp4)
  const range = req.headers.range;
  if (range && ext === '.mp4') {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
    const chunksize = (end - start) + 1;

    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunksize,
      'Content-Type': contentType
    });

    const stream = fs.createReadStream(filePath, { start, end });
    stream.pipe(res);
    return;
  }

  // Standard File Stream
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache'
  });

  const stream = fs.createReadStream(filePath);
  stream.pipe(res);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Find the owner with: lsof -nP -iTCP:${PORT} -sTCP:LISTEN`);
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, LOCAL_SERVER_HOST, () => {
  console.log('='.repeat(70));
  console.log(` 🚀 DESIGN OS DEV SERVER RUNNING AT: ${LOCAL_SERVER_ORIGIN}`);
  console.log('='.repeat(70));
  console.log(` 📺 Tutorial (Codex Light):  ${LOCAL_SERVER_ORIGIN}/design-os-tutorial/design-os-tutorial.html`);
  console.log(` 🤖 OpenAI Codex Promo:      ${LOCAL_SERVER_ORIGIN}/codex-app/codex-app-promo.html`);
  console.log(` ⚡ Vercel v0 Generative UI:  ${LOCAL_SERVER_ORIGIN}/v0-generative-ui/v0-generative-ui.html`);
  console.log(` 🌐 Claude Design 3D Globe:  ${LOCAL_SERVER_ORIGIN}/claude-design/claude-design-promo.html`);
  console.log(` 📐 Architecture Dashboard:  ${LOCAL_SERVER_ORIGIN}/docs/architecture/architecture-dashboard.html`);
  console.log(` 🧩 Primitives Live Gallery:  ${LOCAL_SERVER_ORIGIN}/docs/reference/primitives-showcase.html`);
  console.log('='.repeat(70));
});

process.on('SIGINT', () => {
  server.close(() => process.exit(0));
});
process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
});

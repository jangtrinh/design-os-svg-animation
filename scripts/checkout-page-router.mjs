/**
 * checkout-page-router.mjs — answer LOCAL_SERVER_ORIGIN requests from this checkout's own files.
 *
 * Every worktree shares one localhost port, so a server already listening there may belong to another
 * checkout. A gate or an export that loads its page over the network would then read that checkout's
 * files. Routed pages need no server and no port.
 */

import fs from 'node:fs';
import path from 'node:path';
import { LOCAL_SERVER_ORIGIN, MIME_TYPES, resolveCheckoutFile } from './local-server-config.mjs';

export async function routeCheckoutPages(page, checkoutRoot) {
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith(`${LOCAL_SERVER_ORIGIN}/`)) return request.continue();
    const file = resolveCheckoutFile(checkoutRoot, url.slice(LOCAL_SERVER_ORIGIN.length));
    if (!file) return request.respond({ status: 404, contentType: 'text/plain; charset=utf-8', body: `404 Not Found: ${url}` });
    return request.respond({
      status: 200,
      contentType: MIME_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      body: fs.readFileSync(file)
    });
  });
}

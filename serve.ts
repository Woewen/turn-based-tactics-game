// Local preview server for Ember Banner.
//
// Serves the static files under game/ so the tactics board can be
// opened in a desktop browser with no build step and no network:
//   node serve.ts            -> http://127.0.0.1:8080
//   node serve.ts --port 9000
// Anything resolving outside game/ is turned away.

import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import * as path from 'node:path';

const gameRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'game');

function pickPort(argv: string[]): number {
  const flagAt = argv.indexOf('--port');
  const wanted = flagAt >= 0 ? Number(argv[flagAt + 1]) : 8080;
  return Number.isInteger(wanted) && wanted >= 1 && wanted <= 65535 ? wanted : 8080;
}

const contentTypes = new Map<string, string>([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.jpg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
]);

const listenPort = pickPort(process.argv.slice(2));

createServer((req, res) => {
  const parsed = new URL(req.url || '/', 'http://127.0.0.1');
  let wantedPath: string;
  try {
    wantedPath = decodeURIComponent(parsed.pathname);
  } catch {
    res.writeHead(400).end('malformed path');
    return;
  }
  if (wantedPath.endsWith('/')) wantedPath += 'index.html';
  const diskPath = path.resolve(path.join(gameRoot, path.normalize(wantedPath)));
  if (!diskPath.startsWith(gameRoot + path.sep)) {
    res.writeHead(403).end('outside the game folder');
    return;
  }
  let byteCount: number;
  try {
    const info = statSync(diskPath);
    if (!info.isFile()) throw new Error('not a regular file');
    byteCount = info.size;
  } catch {
    res.writeHead(404).end('no such file');
    return;
  }
  res.writeHead(200, {
    'content-type': contentTypes.get(path.extname(diskPath).toLowerCase()) || 'application/octet-stream',
    'content-length': byteCount,
    'cache-control': 'no-store',
  });
  createReadStream(diskPath).pipe(res);
}).listen(listenPort, '127.0.0.1', () => {
  console.log('Ember Banner preview at http://127.0.0.1:' + listenPort);
});

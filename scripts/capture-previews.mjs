import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const distDir = path.resolve('static/ui/dist');
const docsDir = path.resolve('docs');
fs.mkdirSync(docsDir, { recursive: true });

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const fullPath = path.join(distDir, rel);
  if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
    const ext = path.extname(fullPath);
    res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
    fs.createReadStream(fullPath).pipe(res);
  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});

const chromeCandidates = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];
const chromeBin = chromeCandidates.find((p) => fs.existsSync(p));
if (!chromeBin) {
  console.error('No Chromium/Edge binary found for screenshot capture');
  process.exit(1);
}

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();

const shots = [
  { query: '?preview=project', out: path.join(docsDir, 'preview-dashboard.png'), size: '1360,900' },
  { query: '?preview=project&tab=gaps', out: path.join(docsDir, 'preview-gaps.png'), size: '1360,900' },
  { query: '?preview=issue', out: path.join(docsDir, 'preview-issue-panel.png'), size: '1120,760' },
  { query: '?preview=project&tab=signoffs', out: path.join(docsDir, 'preview-signoffs.png'), size: '1360,900' },
  { query: '?preview=project&tab=rovo', out: path.join(docsDir, 'preview-rovo-mcp.png'), size: '1360,900' },
];

const tmpProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'regpulse-shot-'));
for (const shot of shots) {
  await execFileAsync(
    chromeBin,
    [
      '--headless=new',
      `--user-data-dir=${tmpProfile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--hide-scrollbars',
      `--window-size=${shot.size}`,
      '--virtual-time-budget=2500',
      `--screenshot=${shot.out}`,
      `http://127.0.0.1:${port}/${shot.query}`,
    ],
    { timeout: 25000 }
  );
  console.log('Captured:', shot.out, fs.statSync(shot.out).size, 'bytes');
}
fs.rmSync(tmpProfile, { recursive: true, force: true });

server.close();

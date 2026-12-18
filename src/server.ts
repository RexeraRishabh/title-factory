import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { files, openFile } from './store.ts';
import { pdfText } from './read/pdf.ts';
import { readContract } from './read/contract.ts';
import { filePage } from './pages/file.ts';
import { homePage } from './pages/home.ts';
import { confirmPage, newFilePage } from './pages/new-file.ts';
import { notFoundPage } from './pages/not-found.ts';

const sampleContract = new URL('../data/samples/contract/linden-avenue.pdf', import.meta.url);

/** The commit this app was started from, read once: COMMIT_SHA, else git's checked-out commit, else "unknown". */
const commit = process.env.COMMIT_SHA || (() => {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: import.meta.dirname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return 'unknown';
  }
})();

/** The posted form; a body that is not a form reads as an empty one. */
const formOf = (request: http.IncomingMessage): Promise<FormData> =>
  new Request('http://localhost', { method: 'POST', headers: request.headers as HeadersInit, body: Readable.toWeb(request) as ReadableStream, duplex: 'half' } as RequestInit).formData().catch(() => new FormData());

http.createServer(async (request, response) => {
  const path = new URL(request.url ?? '/', 'http://localhost').pathname;
  const send = (status: number, page: string) => response.writeHead(status, { 'content-type': 'text/html; charset=utf-8' }).end(page);
  const go = (location: string) => response.writeHead(303, { location }).end();

  if (request.method === 'POST' && path === '/files/new') {
    const contractAddedAt = new Date().toISOString();
    const form = await formOf(request);
    const upload = form.get('contract');
    const bytes = form.has('sample') ? readFileSync(sampleContract) : upload instanceof Blob ? new Uint8Array(await upload.arrayBuffer()) : new Uint8Array();
    return send(200, confirmPage(await readContract(await pdfText(bytes).catch(() => '')), contractAddedAt));
  }
  if (request.method === 'POST' && path === '/files') {
    const form = await formOf(request);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    const details = { property: text('property'), buyer: text('buyer'), seller: text('seller'), price: Math.round(Number(text('price'))), closingDate: text('closingDate'), contractAddedAt: text('contractAddedAt') };
    if (!details.property || !details.buyer || !details.seller || !(details.price > 0) || !/^\d{4}-\d\d-\d\d$/.test(details.closingDate) || !(Date.parse(details.contractAddedAt) <= Date.now())) return go('/files/new');
    const deadlines = form.getAll('deadline').map(String);
    return go(`/files/${openFile({
      ...details,
      ...(text('earnestMoney') && { earnestMoney: Math.round(Number(text('earnestMoney'))) }),
      contingencies: form.getAll('contingency').map((name, index) => ({ name: String(name).trim(), deadline: deadlines[index] || null })).filter(contingency => contingency.name),
    }).id}`);
  }
  if (request.method === 'GET' && path === '/version') return response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ commit }));
  const file = files.find(file => path === `/files/${encodeURIComponent(file.id)}`);
  const page = request.method !== 'GET' ? undefined : path === '/' ? homePage(files) : path === '/files/new' ? newFilePage() : file && filePage(file);
  send(page ? 200 : 404, page ?? notFoundPage());
}).listen(Number(process.env.PORT) || 3000, '127.0.0.1');

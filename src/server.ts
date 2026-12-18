import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { statuses } from './files.ts';
import { files, openFile, tasks } from './store.ts';
import { statusWith, tasksFor } from './tasks.ts';
import { pdfText } from './read/pdf.ts';
import { readCommitment } from './read/commitment.ts';
import { readContract } from './read/contract.ts';
import { readPayoff } from './read/payoff.ts';
import { filePage } from './pages/file.ts';
import { homePage } from './pages/home.ts';
import { confirmPage, newFilePage } from './pages/new-file.ts';
import { notFoundPage } from './pages/not-found.ts';

const sampleContract = new URL('../data/samples/contract/linden-avenue.pdf', import.meta.url);
const sampleCommitment = new URL('../data/samples/commitment/maple-street.pdf', import.meta.url);
const samplePayoff = new URL('../data/samples/payoff/first-federal.pdf', import.meta.url);

/** Why a document just added changed nothing, by the name the file page's address carries. */
const problems: Record<string, string> = {
  unreadable: 'We could not read this file as a PDF, so no tasks were added. Choose the title commitment PDF.',
  'unreadable-letter': 'We could not read this file as a PDF, so no payoff was read. Choose the payoff letter PDF.',
  'no-requirements': 'This document has no Schedule B-I requirements, so no tasks were added. Choose the title commitment.',
};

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

/** The PDF a form sends under the given name, or the sample when its sample button was used. */
const uploaded = async (form: FormData, name: string, sample: URL): Promise<Uint8Array> => {
  const upload = form.get(name);
  return form.has('sample') ? readFileSync(sample) : upload instanceof Blob ? new Uint8Array(await upload.arrayBuffer()) : new Uint8Array();
};

http.createServer(async (request, response) => {
  const { pathname: path, searchParams } = new URL(request.url ?? '/', 'http://localhost');
  const send = (status: number, page: string) => response.writeHead(status, { 'content-type': 'text/html; charset=utf-8' }).end(page);
  const go = (location: string) => response.writeHead(303, { location }).end();

  if (request.method === 'POST' && path === '/files/new') {
    const contractAddedAt = new Date().toISOString();
    const bytes = await uploaded(await formOf(request), 'contract', sampleContract);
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

  const [, id, action, index, change] = path.match(/^\/files\/([^/]+)(?:\/(commitment|status|tasks\/(\d+)\/(done|reopen|payoff|payoff\/confirm)))?$/) ?? [];
  const file = files.find(file => encodeURIComponent(file.id) === id);
  if (request.method === 'POST' && file && action) {
    const address = `/files/${id}`;
    if (action === 'commitment') {
      const text = await pdfText(await uploaded(await formOf(request), 'commitment', sampleCommitment)).catch(() => null);
      const requirements = text === null ? null : readCommitment(text);
      if (!requirements) return go(`${address}?problem=${text === null ? 'unreadable' : 'no-requirements'}`);
      tasks.set(file.id, tasksFor(file, requirements));
      if (statuses.findIndex(status => status.id === file.status) < statuses.findIndex(status => status.id === 'curative')) file.status = 'curative';
      return go(address);
    }
    if (action === 'status') {
      const wanted = (await formOf(request)).get('status');
      const chosen = statuses.find(status => status.id === wanted);
      if (chosen) file.status = chosen.id;
      return go(address);
    }
    const task = tasks.get(file.id)?.[Number(index)];
    if (task && (change === 'done' || change === 'reopen')) {
      task.done = change === 'done';
      return go(address);
    }
    if (task?.kind === 'payoff' && change === 'payoff') {
      const text = await pdfText(await uploaded(await formOf(request), 'letter', samplePayoff)).catch(() => null);
      if (text === null) return go(`${address}?problem=unreadable-letter`);
      task.payoff = { letter: readPayoff(text) };
      return go(address);
    }
    if (task?.payoff && change === 'payoff/confirm') {
      const form = await formOf(request);
      const text = (name: string) => String(form.get(name) ?? '').trim();
      const cents = (name: string) => text(name) ? Math.round(Number(text(name)) * 100) / 100 : NaN;
      const values = { amount: cents('amount'), goodThrough: text('goodThrough'), perDiem: cents('perDiem') };
      const { letter } = task.payoff;
      if (values.amount > 0 && /^\d{4}-\d\d-\d\d$/.test(values.goodThrough) && values.perDiem >= 0) task.payoff.confirmed = { ...values, corrected: (['amount', 'goodThrough', 'perDiem'] as const).filter(name => values[name] !== letter[name].value) };
      return go(address);
    }
  }
  // Each load settles every file against its tasks, so the list and the file page agree.
  for (const each of files) each.status = statusWith(each.status, tasks.get(each.id));
  const page = request.method !== 'GET' ? undefined : path === '/' ? homePage(files) : path === '/files/new' ? newFilePage() : file && !action ? filePage(file, tasks.get(file.id), problems[searchParams.get('problem') ?? '']) : undefined;
  send(page ? 200 : 404, page ?? notFoundPage());
}).listen(Number(process.env.PORT) || 3000, '127.0.0.1');

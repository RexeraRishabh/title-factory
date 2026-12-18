import http from 'node:http';
import { readFileSync } from 'node:fs';
import { statuses } from './files.ts';
import { files, tasks } from './store.ts';
import { tasksFor } from './tasks.ts';
import { pdfText } from './read/pdf.ts';
import { readCommitment } from './read/commitment.ts';
import { filePage } from './pages/file.ts';
import { homePage } from './pages/home.ts';
import { notFoundPage } from './pages/not-found.ts';

const sampleCommitment = new URL('../data/samples/commitment/maple-street.pdf', import.meta.url);

/** The fields of a posted form, as a browser sends them. */
const posted = async (request: http.IncomingMessage): Promise<FormData> => new Request('http://localhost', {
  method: 'POST', headers: { 'content-type': request.headers['content-type'] ?? '' }, body: Buffer.concat(await Array.fromAsync(request)),
}).formData();

http.createServer(async (request, response) => {
  const path = new URL(request.url ?? '/', 'http://localhost').pathname;
  const [, id = '', action, index, change] = path.match(/^\/files\/([^/]+)(?:\/(commitment|tasks)(?:\/(\d+)\/(done|reopen))?)?$/) ?? [];
  const file = files.find(file => encodeURIComponent(file.id) === id);
  const send = (page: string | undefined) => {
    response.writeHead(page ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
    response.end(page ?? notFoundPage());
  };
  const backToFile = () => response.writeHead(303, { location: `/files/${id}` }).end();

  if (request.method === 'GET') return send(path === '/' ? homePage(files) : file && !action ? filePage(file, tasks.get(file.id)) : undefined);
  if (request.method !== 'POST' || !file) return send(undefined);

  const task = action === 'tasks' && change ? tasks.get(file.id)?.[Number(index)] : undefined;
  if (task) {
    task.done = change === 'done';
    return backToFile();
  }
  if (action !== 'commitment' || index) return send(undefined);

  const form = await posted(request).catch(() => new FormData());
  const upload = form.get('commitment');
  const bytes = form.has('sample') || !(upload instanceof Blob) ? readFileSync(sampleCommitment) : new Uint8Array(await upload.arrayBuffer());
  const text = await pdfText(bytes).catch(() => null);
  const requirements = text === null ? null : readCommitment(text);
  if (!requirements) return send(filePage(file, tasks.get(file.id), text === null
    ? 'We could not read this file as a PDF, so no tasks were added. Choose the title commitment PDF.'
    : 'This document has no Schedule B-I requirements, so no tasks were added. Choose the title commitment.'));
  tasks.set(file.id, tasksFor(file, requirements));
  const curative = statuses.findIndex(status => status.id === 'curative');
  if (statuses.findIndex(status => status.id === file.status) < curative) file.status = 'curative';
  backToFile();
}).listen(Number(process.env.PORT) || 3000, '127.0.0.1');

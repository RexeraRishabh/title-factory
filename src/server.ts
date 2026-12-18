import http from 'node:http';
import { files } from './store.ts';
import { filePage } from './pages/file.ts';
import { homePage } from './pages/home.ts';
import { notFoundPage } from './pages/not-found.ts';

http.createServer((request, response) => {
  const path = new URL(request.url ?? '/', 'http://localhost').pathname;
  const file = files.find(file => path === `/files/${encodeURIComponent(file.id)}`);
  const page = request.method !== 'GET' ? undefined : path === '/' ? homePage(files) : file && filePage(file);
  response.writeHead(page ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
  response.end(page ?? notFoundPage());
}).listen(Number(process.env.PORT) || 3000, '127.0.0.1');

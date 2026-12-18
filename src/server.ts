import http from 'node:http';
import { routes } from './feature.ts';
import { features } from './features/index.ts';
import { notFoundPage } from './pages/not-found.ts';

const listed = routes(features);

http.createServer(async (request, response) => {
  const { pathname: path, searchParams } = new URL(request.url ?? '/', 'http://localhost');
  const route = listed.find(route => route.method === request.method && route.pattern.test(path));
  if (route) await route.handle(request, response, path.match(route.pattern)!, searchParams);
  // No route claims the address, or the one that does had nothing behind it.
  if (!response.writableEnded) response.writeHead(404, { 'content-type': 'text/html; charset=utf-8' }).end(notFoundPage());
}).listen(Number(process.env.PORT) || 3000, '127.0.0.1');

import type http from 'node:http';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import type { File } from './files.ts';
import type { Task } from './tasks.ts';

/** One address a feature answers. `example` is a request it answers, used to check that no two features claim the same route. */
export type Route = {
  method: 'GET' | 'POST';
  pattern: RegExp;
  example: string;
  /** `match` is the pattern's match on the path; `query` is the request's query. */
  handle: (request: http.IncomingMessage, response: http.ServerResponse, match: RegExpMatchArray, query: URLSearchParams) => unknown;
};

/** What a file page's parts are given: the file, its tasks in list order, its address and the query's `problem` name. */
export type FilePage = { file: File; tasks: Task[]; address: string; problem?: string };

/** A feature: its routes, its part of the file page, its styles. Every hook is optional. */
export type Feature = {
  name: string;
  routes?: Route[];
  /** This feature's part of the file page, in the order src/features/index.ts lists features. */
  fileSection?: (page: FilePage) => string;
  /** Extra rows for the facts at the top of the file page. */
  facts?: (page: FilePage) => [string, string][];
  /** This feature's part of one task on the file page. */
  taskPart?: (page: FilePage, task: Task) => string;
  /** Why a document just added changed nothing, by the name the file page's address carries. */
  problems?: Record<string, string>;
  styles?: string;
};

/** The listed features' routes, refusing any route whose example another route of the same method also matches. */
export const routes = (features: Feature[]): Route[] => {
  const owned = features.flatMap(feature => (feature.routes ?? []).map(route => ({ route, owner: feature.name })));
  for (const [at, { route, owner }] of owned.entries()) {
    const other = owned.find((each, index) => index !== at && each.route.method === route.method && each.route.pattern.test(route.example));
    if (other) throw new Error(`${route.method} ${route.example} is claimed by both ${owner} and ${other.owner}`);
  }
  return owned.map(each => each.route);
};

export const html = (response: http.ServerResponse, status: number, page: string) => response.writeHead(status, { 'content-type': 'text/html; charset=utf-8' }).end(page);

export const redirect = (response: http.ServerResponse, location: string) => response.writeHead(303, { location }).end();

/** The posted form; a body that is not a form reads as an empty one. */
export const formOf = (request: http.IncomingMessage): Promise<FormData> =>
  new Request('http://localhost', { method: 'POST', headers: request.headers as HeadersInit, body: Readable.toWeb(request) as ReadableStream, duplex: 'half' } as RequestInit).formData().catch(() => new FormData());

/** The PDF a form sends under the given name, or the sample when its sample button was used. */
export const uploaded = async (form: FormData, name: string, sample: URL): Promise<Uint8Array> => {
  const upload = form.get(name);
  return form.has('sample') ? readFileSync(sample) : upload instanceof Blob ? new Uint8Array(await upload.arrayBuffer()) : new Uint8Array();
};

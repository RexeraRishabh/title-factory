import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import net from 'node:net';

const root = new URL('..', import.meta.url);
const source = (path: string) => readFileSync(new URL(path, root), 'utf8');
const { features } = await import(new URL('src/features/index.ts', root).href);
const { routes } = await import(new URL('src/feature.ts', root).href);

test('unit:features — every module under src/features is listed, and server, file page and layout hold no feature code', () => {
  const modules = readdirSync(new URL('src/features', root)).filter(name => name !== 'index.ts');
  const index = source('src/features/index.ts');
  for (const name of modules) assert.match(index, new RegExp(`from './${name.replace('.', '\\.')}'`), `src/features/index.ts lists ${name}`);
  assert.equal(features.length, modules.length);
  assert.equal(new Set(features.map((feature: { name: string }) => feature.name)).size, features.length, 'feature names are unique');

  const generic = ['./features/index.ts', '../features/index.ts', './feature.ts', '../feature.ts', './pages/not-found.ts', './layout.ts', '../files.ts', '../tasks.ts'];
  const classes = features.flatMap((feature: { styles?: string }) => [...(feature.styles ?? '').matchAll(/^\s*\.([a-z][\w-]*)/gm)].map(match => match[1]));
  assert.ok(classes.length, 'features bring their own styles');
  for (const path of ['src/server.ts', 'src/pages/file.ts', 'src/pages/layout.ts']) {
    const text = source(path);
    for (const [, from] of text.matchAll(/from '([^']+)'/g)) assert.ok(from!.startsWith('node:') || generic.includes(from!), `${path} imports only generic modules, not ${from}`);
    assert.doesNotMatch(text.replace(/^import .*$/gm, ''), /\/(files|risk|version)\b/, `${path} names no feature's address`);
    for (const name of classes) assert.doesNotMatch(text, new RegExp(`[".]${name}\\b`), `${path} uses no feature's class ${name}`);
  }
  assert.match(source('src/pages/file.ts'), /\.fileSection/, 'the file page renders each feature\'s section');
  assert.match(source('src/pages/layout.ts'), /\.styles/, 'the layout joins each feature\'s styles');
  assert.match(source('src/server.ts'), /routes\(features\)/, 'the server answers the listed features\' routes');
});

test('unit:features — each listed feature\'s routes answer through npm start', async () => {
  const port = await new Promise<number>(resolve => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
  const served = spawn('npm start', { cwd: root, shell: true, detached: true, stdio: 'ignore', env: { ...process.env, PORT: String(port) } });
  try {
    const origin = `http://127.0.0.1:${port}`;
    const send = (method: string, path: string) => {
      const body = new FormData();
      body.set('sample', 'sub');
      return fetch(origin + path, { method, redirect: 'manual', ...(method === 'POST' && { body }) });
    };
    let ready = null;
    for (let tries = 0; !ready && tries < 100; tries++) ready = await fetch(origin).catch(() => new Promise<null>(resolve => setTimeout(resolve, 100, null)));
    assert.ok(ready, 'the server answers');
    // The sample commitment gives file 1004 an HOA task (1), a payoff task (2) and a property tax task (4), which the payoff, estoppel and tax bill examples use.
    assert.equal((await send('POST', '/files/1004/commitment')).status, 303);

    // A share link's token is random, so a tracker GET example is the first link file 1001's page offers, and a tracker POST the first button on that page as it then stands.
    const shared = (await (await send('GET', '/files/1001')).text()).match(/href="(\/track\/[^"]+)"/)![1]!.replaceAll('&amp;', '&');
    const real = async ({ method, example }: { method: string; example: string }) => !example.startsWith('/track/') ? example
      : method === 'GET' ? shared : (await (await send('GET', shared)).text()).match(/<form method="post" action="([^"]+)"/)![1]!;

    let answered = 0;
    for (const feature of features) {
      for (const route of feature.routes ?? []) {
        const response = await send(route.method, await real(route));
        const page = await response.text();
        assert.ok(route.method === 'GET' ? response.status === 200 : [200, 303].includes(response.status), `${feature.name}: ${route.method} ${route.example} answers (got ${response.status})`);
        assert.doesNotMatch(page, /Page not found/);
        answered++;
      }
    }
    assert.ok(answered >= 14, `every route answered (${answered})`);
    assert.equal((await send('GET', '/no-such-page')).status, 404, 'an unclaimed address is not found');
    assert.equal((await send('POST', '/files/1004/tasks/99/done')).status, 404, 'a claimed address with nothing behind it is not found');
  } finally {
    process.kill(-served.pid!);
  }
});

test('unit:features — two features cannot claim the same route', () => {
  assert.doesNotThrow(() => routes(features));
  const [first] = features.filter((feature: { routes?: unknown[] }) => feature.routes?.length);
  assert.throws(() => routes([...features, { name: 'Copy', routes: [first.routes[0]] }]), new RegExp(`${first.routes[0].method} ${first.routes[0].example} is claimed by both ${first.name} and Copy`));
  const broad = { name: 'Broad', routes: [{ method: 'GET', pattern: /^\/files\/(\w+)$/, example: '/files/abc', handle: () => {} }] };
  assert.throws(() => routes([...features, broad]), /GET \/files\/\w+ is claimed by both [\w ]+ and Broad/);
  assert.doesNotThrow(() => routes([...features, { name: 'Post version', routes: [{ method: 'POST', pattern: /^\/version$/, example: '/version', handle: () => {} }] }]), 'the same address under another method is a different route');
});

test('unit:features — the featureMap is in alphabetical order by name', () => {
  const names = JSON.parse(source('mainworks.json')).featureMap.map((feature: { name: string }) => feature.name);
  assert.deepEqual(names, [...names].sort((a: string, b: string) => a.localeCompare(b)), 'mainworks.json featureMap entries are sorted by name');
});

test('unit:features — the README says how to add a feature', () => {
  const section = source('README.md').split(/^## Adding a feature$/m)[1];
  assert.ok(section, 'README.md has an "Adding a feature" section');
  for (const step of [/src\/features/, /src\/features\/index\.ts/, /e2e\/cases/, /featureMap/]) assert.match(section!, step);
});

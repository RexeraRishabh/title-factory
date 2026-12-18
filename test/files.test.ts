import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { statuses, stepStates } from '../src/files.ts';
import { date } from '../src/pages/layout.ts';

test('unit:files — the seven statuses keep their order and plain-English labels', () => {
  assert.deepEqual(statuses.map(status => [status.id, status.label]), [
    ['opened', 'Opened'],
    ['search', 'Title search'],
    ['commitment', 'Commitment issued'],
    ['curative', 'Clearing issues'],
    ['clear-to-close', 'Clear to close'],
    ['closed', 'Closed'],
    ['recorded', 'Recorded'],
  ]);
  for (const status of statuses) assert.ok(status.meaning.length > 0, `${status.label} says what it means`);
});

test('unit:files — a file is done before its status, current at it and upcoming after', () => {
  assert.deepEqual(stepStates('curative').map(step => step.state), ['done', 'done', 'done', 'current', 'upcoming', 'upcoming', 'upcoming']);
  assert.deepEqual(stepStates('opened').map(step => step.state), ['current', 'upcoming', 'upcoming', 'upcoming', 'upcoming', 'upcoming', 'upcoming']);
  assert.deepEqual(stepStates('recorded').map(step => step.state), ['done', 'done', 'done', 'done', 'done', 'done', 'current']);
});

test('unit:files — npm start serves the list, each file page and a 404 with a way back', async () => {
  const port = await new Promise<number>(resolve => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
  const served = spawn('npm start', { cwd: new URL('..', import.meta.url), shell: true, detached: true, stdio: 'ignore', env: { ...process.env, PORT: String(port) } });
  try {
    const get = async (path: string) => {
      const response = await fetch(`http://127.0.0.1:${port}${path}`);
      return { status: response.status, body: await response.text() };
    };
    let home = null;
    for (let tries = 0; !home && tries < 100; tries++) home = await get('/').catch(() => new Promise<null>(resolve => setTimeout(resolve, 100, null)));
    assert.ok(home, 'the server answers');
    assert.match(home.body, /<title>Clear to Close<\/title>/);
    assert.match(home.body, /<h1>Clear to Close<\/h1>/);

    const links = [...home.body.matchAll(/href="(\/files\/[^"]+)"/g)].map(match => match[1]!);
    assert.ok(links.length >= 3, 'the list links at least three files');
    for (const link of links) assert.equal((await get(link)).status, 200, `${link} opens`);

    const labels = statuses.map(status => home.body.indexOf(`<dt>${status.label}</dt>`));
    assert.ok(labels.every(at => at >= 0), 'the list defines all seven statuses');
    assert.deepEqual(labels, [...labels].sort((a, b) => a - b), 'in order');

    const file = await get('/files/1001');
    for (const shown of ['418 Maple Street, Columbus, OH 43215', 'Dana Whitfield', 'Harold and June Pruitt', 'Buckeye Home Lending', '$425,000', date(new Date(Date.now() + 27 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10))]) assert.ok(file.body.includes(shown), `the file page shows ${shown}`);
    assert.equal(file.body.match(/class="done"/g)?.length, 3);
    assert.equal(file.body.match(/class="current"/g)?.length, 1);
    assert.equal(file.body.match(/class="upcoming"/g)?.length, 3);

    for (const path of ['/files/no-such-file', '/files/1001/extra', '/files/', '/no-such-page']) {
      const missing = await get(path);
      assert.equal(missing.status, 404, `${path} is not found`);
      assert.match(missing.body, /<a href="\/">/, `${path} links back to the list`);
    }
  } finally {
    process.kill(-served.pid!);
  }
});

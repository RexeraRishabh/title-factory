import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url);

/** What GET /version answers from an app started by npm start with these extra environment variables. */
const versionOf = async (env: Record<string, string>) => {
  const port = await new Promise<number>(resolve => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
  const { COMMIT_SHA: _, ...inherited } = process.env;
  const served = spawn('npm start', { cwd: root, shell: true, detached: true, stdio: 'ignore', env: { ...inherited, ...env, PORT: String(port) } });
  try {
    let response = null;
    for (let tries = 0; !response && tries < 100; tries++) response = await fetch(`http://127.0.0.1:${port}/version`).catch(() => new Promise<null>(resolve => setTimeout(resolve, 100, null)));
    assert.ok(response, 'the server answers');
    return { status: response.status, type: response.headers.get('content-type'), body: await response.json() };
  } finally {
    process.kill(-served.pid!);
  }
};

const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();

test('unit:version — COMMIT_SHA wins over git', async () => {
  const sha = 'c0ffee0123456789c0ffee0123456789c0ffee01';
  assert.notEqual(sha, head);
  assert.deepEqual(await versionOf({ COMMIT_SHA: sha }), { status: 200, type: 'application/json', body: { commit: sha } });
});

test('unit:version — without COMMIT_SHA the commit is the full SHA git has checked out', async () => {
  assert.match(head, /^[0-9a-f]{40}$/);
  assert.deepEqual((await versionOf({})).body, { commit: head });
});

test('unit:version — with neither COMMIT_SHA nor git the app still starts and the commit is unknown', async () => {
  const noRepository = mkdtempSync(join(tmpdir(), 'version-'));
  assert.deepEqual(await versionOf({ GIT_DIR: noRepository }), { status: 200, type: 'application/json', body: { commit: 'unknown' } });
});

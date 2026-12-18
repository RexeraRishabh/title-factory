import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { daysLeft, today } from '../src/files.ts';

test('unit:contingency-deadlines — the days-left wording for yesterday, today, tomorrow and no deadline', () => {
  assert.deepEqual(daysLeft('2026-12-17', '2026-12-18'), { words: 'missed 1 day ago', missed: true });
  assert.deepEqual(daysLeft('2026-12-18', '2026-12-18'), { words: 'due today', missed: false });
  assert.deepEqual(daysLeft('2026-12-19', '2026-12-18'), { words: '1 day left', missed: false });
  assert.deepEqual(daysLeft(null, '2026-12-18'), { words: 'no deadline', missed: false });
  assert.deepEqual(daysLeft('2027-01-02', '2026-12-18'), { words: '15 days left', missed: false });
  assert.deepEqual(daysLeft('2026-11-28', '2026-12-18'), { words: 'missed 20 days ago', missed: true });
});

test('unit:contingency-deadlines — npm start lists a file\'s contingencies soonest first and marks only an open file\'s missed ones', async () => {
  const port = await new Promise<number>(resolve => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
  const served = spawn('npm start', { cwd: new URL('..', import.meta.url), shell: true, detached: true, stdio: 'ignore', env: { ...process.env, PORT: String(port) } });
  try {
    const get = (path: string) => fetch(`http://127.0.0.1:${port}${path}`).then(response => response.text());
    let up = null;
    for (let tries = 0; !up && tries < 100; tries++) up = await get('/').catch(() => new Promise<null>(resolve => setTimeout(resolve, 100, null)));
    assert.ok(up, 'the server answers');
    const rows = async (path: string) => [...(await get(path)).matchAll(/<li class="deadline">(.*?)<\/li>/g)].map(match => match[1]!.replace(/<\/span><span/, '</span> <span').replace(/<span>|<\/span>/g, ''));
    const day = (offset: number) => new Date(Date.parse(`${today()}T00:00:00Z`) + offset * 86400000).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });

    assert.deepEqual(await rows('/files/1001'), [
      `Inspection — due ${day(-3)} <span class="missed">missed 3 days ago`,
      `Appraisal — due ${day(2)} <span class="left">2 days left`,
      `Financing — due ${day(10)} <span class="left">10 days left`,
      'HOA documents — no deadline',
    ]);
    assert.deepEqual(await rows('/files/1004'), [
      'Inspection — due Nov 12, 2026',
      'Financing — due Nov 24, 2026',
      'Appraisal — due Nov 30, 2026',
      'Title review — no deadline',
    ], 'a recorded file shows the deadlines only');
  } finally {
    process.kill(-served.pid!);
  }
});

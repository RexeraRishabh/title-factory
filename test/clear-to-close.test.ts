import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { statuses, type StatusId } from '../src/files.ts';
import { statusWith, type Task } from '../src/tasks.ts';

const task = (done: boolean) => ({ done }) as Task;

test('unit:clear-to-close — a file follows its requirements between Clearing issues and Clear to close, and nowhere else', () => {
  assert.equal(statusWith('curative', [task(true), task(false)]), 'curative');
  assert.equal(statusWith('curative', [task(true), task(true)]), 'clear-to-close', 'the last requirement done clears the file');
  assert.equal(statusWith('clear-to-close', [task(true), task(false)]), 'curative', 'a reopened requirement blocks it again');
  assert.equal(statusWith('clear-to-close', [task(true)]), 'clear-to-close');
  for (const status of statuses.map(status => status.id).filter(id => id !== 'curative' && id !== 'clear-to-close')) {
    for (const tasks of [[task(false)], [task(true)], []]) assert.equal(statusWith(status, tasks), status, `${status} stays as set`);
  }
  for (const status of ['curative', 'clear-to-close'] as StatusId[]) {
    assert.equal(statusWith(status, []), status, `${status} with no requirements read yet stays as set`);
    assert.equal(statusWith(status, undefined), status);
  }
});

test('unit:clear-to-close — the served file moves with its tasks, a closer sets the status by hand, and Closed and Recorded never move back', async () => {
  const port = await new Promise<number>(resolve => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
  const served = spawn('npm start', { cwd: new URL('..', import.meta.url), shell: true, detached: true, stdio: 'ignore', env: { ...process.env, PORT: String(port) } });
  const origin = `http://127.0.0.1:${port}`;
  const get = async (path: string) => (await fetch(origin + path)).text();
  const post = async (path: string, body?: URLSearchParams) => {
    const response = await fetch(origin + path, { method: 'POST', body, redirect: 'manual' });
    return { status: response.status, location: response.headers.get('location') };
  };
  /** The file's status as its page marks it and as the file list shows it, which must agree. */
  const statusOf = async (id: string, property: string) => {
    const onPage = (await get(`/files/${id}`)).match(/<li class="current">(.+?) — now<\/li>/)![1]!;
    const onList = (await get('/')).match(new RegExp(`>${property}</a><span>[^<]* · ([^<]+)</span>`))![1]!;
    assert.equal(onList, onPage, 'the file list and the file page show the same status');
    return onPage;
  };
  const quarry = () => statusOf('1007', '5810 Old Quarry Road, Franklin, TN 37064');
  const setByHand = (id: string, status: string) => post(`/files/${id}/status`, new URLSearchParams({ status }));
  try {
    let up = false;
    for (let tries = 0; !up && tries < 100; tries++) up = await get('/').then(() => true, () => new Promise<boolean>(resolve => setTimeout(resolve, 100, false)));
    assert.ok(up, 'the server answers');

    assert.equal(await quarry(), 'Clearing issues');
    // 1007 starts with seeded requirements (data/tasks.json); 1004 has no commitment read.
    const before = await get('/files/1004');
    assert.ok(!before.includes('block closing') && !before.includes('Nothing is blocking'), 'a file with no commitment read claims nothing about blockers');

    assert.equal((await post('/files/1007/commitment', new URLSearchParams({ sample: '1' }))).status, 303);
    const added = await get('/files/1007');
    assert.ok(added.includes('<h2>10 things still block closing</h2>'));
    const titles = [...added.matchAll(/aria-label="Mark done: ([^"]+)"/g)].map(match => match[1]!);
    assert.equal(titles.length, 10, 'each open requirement is a line');
    for (const title of titles) assert.ok(added.includes(`${title}</strong>`), `${title} is listed`);
    assert.ok(titles.includes('The seller&#39;s old mortgage must be paid off at closing'), 'in plain English');

    for (let index = 0; index < 9; index++) assert.equal((await post(`/files/1007/tasks/${index}/done`)).status, 303);
    const one = await get('/files/1007');
    assert.ok(one.includes('<h2>1 thing still blocks closing</h2>') && !one.includes('Nothing is blocking'));
    assert.equal(one.match(/aria-label="Mark done: /g)?.length, 1, 'only the open requirement is listed as blocking');
    assert.equal(await quarry(), 'Clearing issues');

    assert.deepEqual(await post('/files/1007/tasks/9/done'), { status: 303, location: '/files/1007' });
    assert.equal(await quarry(), 'Clear to close', 'marking the last requirement done clears the file');
    const clear = await get('/files/1007');
    assert.ok(clear.includes('Nothing is blocking this file. Clear to close.') && !clear.includes('block closing'));

    assert.equal((await post('/files/1007/tasks/3/reopen')).status, 303);
    assert.equal(await quarry(), 'Clearing issues', 'reopening a task moves the file back');
    const reopened = await get('/files/1007');
    assert.ok(reopened.includes('<h2>1 thing still blocks closing</h2>') && !reopened.includes('Nothing is blocking'));
    assert.equal(reopened.match(/aria-label="Mark done: ([^"]+)"/)![1], titles[3], 'the reopened task is the blocker again');

    // By hand: the page offers every status, and the chosen one is where the file stands.
    for (const status of statuses) assert.ok(reopened.includes(`<option value="${status.id}"`), `the closer can choose ${status.label}`);
    assert.ok(reopened.includes('<option value="curative" selected>'), 'the choice starts at the current status');
    assert.deepEqual(await setByHand('1007', 'closed'), { status: 303, location: '/files/1007' });
    assert.equal(await quarry(), 'Closed', 'a closer closes a file that still has an open requirement');
    assert.ok((await get('/files/1007')).includes('<h2>1 thing still blocks closing</h2>'), 'which the page still lists');
    await post('/files/1007/tasks/3/done');
    assert.equal(await quarry(), 'Closed', 'finishing the tasks does not move a closed file');
    assert.ok(!(await get('/files/1007')).includes('Clear to close.'), 'and a closed file is not called clear to close');
    await post('/files/1007/tasks/3/reopen');
    assert.equal(await quarry(), 'Closed', 'reopening a task does not move a closed file back');
    await setByHand('1007', 'recorded');
    assert.equal(await quarry(), 'Recorded');
    await post('/files/1007/tasks/3/done');
    await post('/files/1007/tasks/0/reopen');
    assert.equal(await quarry(), 'Recorded', 'a recorded file never moves back');
    assert.equal((await post('/files/1007/commitment', new URLSearchParams({ sample: '1' }))).status, 303);
    assert.equal(await quarry(), 'Recorded', 'not even when a new commitment brings open requirements');

    // By hand back into the flow: the file follows its requirements again.
    await setByHand('1007', 'search');
    assert.equal(await quarry(), 'Title search', 'an earlier status set by hand stays');
    await setByHand('1007', 'clear-to-close');
    assert.equal(await quarry(), 'Clearing issues', 'a file with open requirements is not clear to close');
    for (let index = 0; index < 10; index++) await post(`/files/1007/tasks/${index}/done`);
    assert.equal(await quarry(), 'Clear to close');
    await setByHand('1007', 'curative');
    assert.equal(await quarry(), 'Clear to close', 'a file with nothing open is clear to close');

    // A file with no commitment read has nothing to follow, so the closer's choice stands.
    const larkspur = () => statusOf('1004', '9 Larkspur Court, Asheville, NC 28801');
    assert.equal(await larkspur(), 'Opened');
    await setByHand('1004', 'clear-to-close');
    assert.equal(await larkspur(), 'Clear to close');
    await setByHand('1004', 'curative');
    assert.equal(await larkspur(), 'Clearing issues');

    assert.equal((await setByHand('1004', 'no-such-status')).status, 303);
    assert.equal((await post('/files/1004/status')).status, 303);
    assert.equal(await larkspur(), 'Clearing issues', 'an unknown or missing status changes nothing');
    assert.equal((await setByHand('no-such-file', 'closed')).status, 404);
  } finally {
    process.kill(-served.pid!);
  }
});

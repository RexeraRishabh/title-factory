import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import { pdfText } from '../src/read/pdf.ts';
import { readCommitment } from '../src/read/commitment.ts';
import { files } from '../src/store.ts';

const sample = (name: string) => new URL(`../data/samples/commitment/${name}`, import.meta.url);
const pdf = (name: string) => readFileSync(sample(`${name}.pdf`));
type Expected = { kind: string; owner: string; explanation: string };
const expected = (name: string): Expected[] => JSON.parse(readFileSync(sample(`${name}.expected.json`), 'utf8')).requirements;
const decode = (text: string) => text.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));

/** Each task on a file page, in page order, under the heading it sits below. */
const shownTasks = (page: string) => {
  const doneAt = page.indexOf('<h2>Done');
  return [...page.matchAll(/<li class="task">([\s\S]*?)<\/li>/g)].map(match => {
    const item = match[1]!;
    const part = (pattern: RegExp) => decode(item.match(pattern)?.[1] ?? '');
    return {
      title: part(/<strong>(?:<em class="next">Next step:<\/em> )?(.*?)<\/strong>/),
      next: item.includes('Next step:'),
      hidden: page.lastIndexOf('<details>', match.index) > page.lastIndexOf('</details>', match.index),
      review: item.includes('Needs review'),
      due: part(/Due (.*?) ·/),
      daysBefore: Number(part(/· (\d+) days? before closing/)),
      owner: part(/before closing · (.*?)</),
      explanation: part(/<p>(.*?)<\/p>/),
      source: part(/<q>(.*?)<\/q>/),
      action: part(/<form method="post" action="([^"]*\/(?:done|reopen))">/),
      button: part(/<button class="quiet" aria-label="(.*?)">/),
      done: doneAt >= 0 && match.index > doneAt,
    };
  });
};

/** Runs the check against the app started the way a closer's server starts it. */
const withApp = async (check: (app: { get: (path: string) => Promise<{ status: number; body: string }>; post: (path: string, body?: FormData) => Promise<{ status: number; location: string | null; body: string }>; upload: (file: string, bytes: Uint8Array) => Promise<{ status: number; location: string | null; body: string }> }) => Promise<void>) => {
  const port = await new Promise<number>(resolve => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
  const served = spawn('npm start', { cwd: new URL('..', import.meta.url), shell: true, detached: true, stdio: 'ignore', env: { ...process.env, PORT: String(port) } });
  const origin = `http://127.0.0.1:${port}`;
  const get = async (path: string) => {
    const response = await fetch(origin + path);
    return { status: response.status, body: await response.text() };
  };
  const post = async (path: string, body?: FormData) => {
    const response = await fetch(origin + path, { method: 'POST', body, redirect: 'manual' });
    return { status: response.status, location: response.headers.get('location'), body: await response.text() };
  };
  const upload = (file: string, bytes: Uint8Array) => {
    const form = new FormData();
    form.set('commitment', new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), 'commitment.pdf');
    return post(`/files/${file}/commitment`, form);
  };
  try {
    let home = null;
    for (let tries = 0; !home && tries < 100; tries++) home = await get('/').catch(() => new Promise<null>(resolve => setTimeout(resolve, 100, null)));
    assert.ok(home, 'the server answers');
    await check({ get, post, upload });
  } finally {
    process.kill(-served.pid!);
  }
};

test('unit:read-commitment — at least 90% of the Schedule B-I requirements on the sample commitments become a task with the expected kind, owner and explanation', async () => {
  let matched = 0;
  let total = 0;
  const kinds = new Set<string>();
  for (const name of ['maple-street', 'harbor-view']) {
    const text = await pdfText(pdf(name));
    const tasks = readCommitment(text);
    const wanted = expected(name);
    assert.ok(tasks, `${name} has a Schedule B-I`);
    assert.equal(tasks.length, wanted.length, `${name}: one task per requirement`);
    const flat = text.replace(/\s+/g, ' ');
    for (const task of tasks) {
      assert.ok(task.source.length > 20 && flat.includes(task.source), `${name}: a task carries its requirement's wording, got ${JSON.stringify(task.source)}`);
      assert.ok(task.title.length > 0 && task.daysBeforeClosing >= 1, `${name}: ${task.kind} has a title and is due before closing`);
    }
    assert.equal(new Set(tasks.map(task => task.source)).size, tasks.length, `${name}: no requirement is read twice`);
    const hits = wanted.filter((want, index) => {
      const task = tasks[index]!;
      return task.kind === want.kind && task.owner === want.owner && task.explanation === want.explanation;
    });
    for (const hit of hits) kinds.add(hit.kind);
    console.log(`${name}: ${hits.length}/${wanted.length} requirements matched (${Math.round(100 * hits.length / wanted.length)}%)`);
    matched += hits.length;
    total += wanted.length;
  }
  console.log(`all sample commitments: ${matched}/${total} requirements matched (${Math.round(100 * matched / total)}%)`);
  assert.ok(total >= 12, 'the samples hold at least twelve requirements');
  for (const kind of ['payoff', 'hoa', 'judgment', 'lien', 'authority']) assert.ok(kinds.has(kind), `a ${kind} requirement is matched`);
  assert.ok(matched / total >= 0.9, `${matched}/${total} is at least 90%`);
});

test('unit:read-commitment — an unrecognised requirement becomes a Needs review task with its wording, and a document with no Schedule B-I gives nothing', async () => {
  const tasks = readCommitment(await pdfText(pdf('harbor-view')))!;
  const unknown = tasks.filter(task => task.kind === 'needs-review');
  assert.deepEqual(unknown.map(task => task.source), ['Furnish a boundary agreement, in recordable form, resolving the encroachment of the carport serving Unit 3B onto the adjoining parcel shown on the survey dated October 2, 2026.']);
  assert.equal(unknown[0]!.owner, 'title');

  const odd = readCommitment('SCHEDULE B-I\nRequirements\n1. Deliver the original stock certificate for the cooperative apartment.\n2. The well must pass a water potability test.\nSCHEDULE B-II\n1. Rights of tenants.');
  assert.deepEqual(odd?.map(task => [task.kind, task.source]), [
    ['needs-review', 'Deliver the original stock certificate for the cooperative apartment.'],
    ['needs-review', 'The well must pass a water potability test.'],
  ]);

  const unnumbered = readCommitment('Schedule B, Part I\nThe seller must appear in person before the examiner.');
  assert.deepEqual(unnumbered?.map(task => [task.kind, task.source]), [['needs-review', 'The seller must appear in person before the examiner.']], 'a requirement without a number is still kept');

  assert.equal(readCommitment(await pdfText(pdf('no-requirements'))), null);
  assert.equal(readCommitment('SCHEDULE A\n1. Commitment Date: December 1, 2026\nSCHEDULE B, PART II\nExceptions\n1. Taxes for 2027.'), null);
});

test('unit:read-commitment — an uploaded commitment PDF fills the file page with tasks, moves the file to Clearing issues, and a task can be marked done and reopened', async () => {
  await withApp(async ({ get, post, upload }) => {
    const before = await get('/files/1002');
    assert.ok(before.body.includes('<li class="current">Commitment issued — now</li>'));
    assert.deepEqual(shownTasks(before.body), []);
    assert.match(before.body, /<form method="post" action="\/files\/1002\/commitment" enctype="multipart\/form-data">/);
    assert.match(before.body, /<input[^>]* type="file"[^>]* name="commitment"/);

    const added = await upload('1002', pdf('harbor-view'));
    assert.equal(added.status, 303);
    assert.equal(added.location, '/files/1002');
    const page = (await get('/files/1002')).body;
    assert.ok(page.includes('<li class="current">Clearing issues — now</li>'), 'adding the commitment moves the file to Clearing issues');
    const tasks = shownTasks(page);
    assert.equal(tasks.length, 10);
    assert.ok(page.includes('<h2>10 things still block closing</h2>') && !page.includes('<h2>Done'));

    const closing = files.find(file => file.id === '1002')!.closingDate;
    const day = (text: string) => new Date(`${text} UTC`).getTime();
    for (const task of tasks) {
      assert.ok(task.title && task.explanation && task.source, `${task.title} has a title, an explanation and its source`);
      assert.ok(['Seller', 'Buyer', 'Lender', 'Title company'].includes(task.owner), `${task.title} has an owner, got ${task.owner}`);
      assert.ok(task.daysBefore >= 1);
      assert.equal(day(task.due), new Date(`${closing}T00:00:00Z`).getTime() - task.daysBefore * 24 * 60 * 60 * 1000, `${task.title} is due ${task.daysBefore} days before closing`);
    }
    assert.deepEqual(tasks.map(task => task.daysBefore), tasks.map(task => task.daysBefore).sort((a, b) => b - a), 'open tasks are listed soonest due first');
    assert.deepEqual(new Set(tasks.map(task => task.owner)), new Set(['Seller', 'Buyer', 'Lender', 'Title company']));
    const payoff = tasks.find(task => task.title === 'The seller\'s old mortgage must be paid off at closing')!;
    assert.equal(payoff.owner, 'Seller');
    assert.equal(payoff.source, 'Obtain and record a satisfaction of the Mortgage executed by Bayside Holdings LLC in favor of Suncoast Commercial Bank, recorded in Official Records Book 24815, Page 1107, Public Records of Hillsborough County, Florida.');
    const review = tasks.filter(task => task.review);
    assert.equal(review.length, 1);
    assert.match(review[0]!.source, /^Furnish a boundary agreement/);
    assert.deepEqual(tasks.map(task => task.next), [true, ...Array(9).fill(false)], 'only the open task due first is marked as the next step');
    assert.deepEqual(tasks.map(task => task.hidden), [...Array(5).fill(false), ...Array(5).fill(true)], 'five tasks show and the rest sit behind the count');
    assert.ok(page.includes('<summary>Show 5 more</summary>'));
    assert.equal(page.match(/Next step/g)?.length, 1, 'the next step is said once');

    const first = tasks[0]!;
    assert.equal(first.button, `Mark done: ${first.title}`);
    assert.equal((await post(first.action)).status, 303);
    const after = shownTasks((await get('/files/1002')).body);
    assert.deepEqual(after.map(task => task.done), [...Array(9).fill(false), true], 'done tasks come after open ones');
    assert.equal(after[9]!.title, first.title);
    const afterPage = (await get('/files/1002')).body;
    assert.ok(afterPage.includes('<h2>9 things still block closing</h2>') && afterPage.includes('<h2>Done (1)</h2>'));
    assert.ok(after[0]!.next && after[0]!.title !== first.title && !after[9]!.next, 'the next step moves on');
    assert.ok(afterPage.includes('<summary>Show 4 more</summary>'));
    assert.equal(after[9]!.button, `Reopen: ${first.title}`);
    assert.equal((await post(after[9]!.action)).status, 303);
    assert.deepEqual(shownTasks((await get('/files/1002')).body), tasks, 'reopening puts the task back where it was');

    for (const open of tasks) assert.equal((await post(open.action)).status, 303);
    const allDone = (await get('/files/1002')).body;
    assert.ok(allDone.includes('Nothing is blocking this file. Clear to close.') && !allDone.includes('Next step:'));
    assert.ok(shownTasks(allDone).every(task => task.done && !task.next));
    assert.equal(shownTasks(allDone).filter(task => task.hidden).length, 5, 'a long done list also shows five');

    const viaSample = new FormData();
    viaSample.set('commitment', new Blob([]), '');
    viaSample.set('sample', '1');
    assert.equal((await post('/files/1003/commitment', viaSample)).status, 303);
    assert.equal((await upload('no-such-file', pdf('maple-street'))).status, 404, 'an unknown file is not found');
    assert.equal((await upload('1001', pdf('maple-street'))).status, 303);
    const strip = (body: string) => shownTasks(body).map(({ due, action, ...task }) => task);
    const fromSample = strip((await get('/files/1003')).body);
    assert.equal(fromSample.length, 10);
    assert.deepEqual(strip((await get('/files/1001')).body), fromSample, 'uploading the sample PDF gives the tasks the sample button gives');
    assert.ok((await get('/files/1003')).body.includes('<li class="current">Clearing issues — now</li>'), 'a clear-to-close file whose commitment brings open requirements is clearing issues again');

    for (const path of ['/files/1002/tasks/99/done', '/files/1002/tasks/0/nonsense', '/files/nope/tasks/0/done']) assert.equal((await post(path)).status, 404, `${path} is not found`);
  });
});

test('unit:read-commitment — a document with no Schedule B-I, or a file that is not a PDF, says so in plain English and adds nothing', async () => {
  await withApp(async ({ get, upload }) => {
    const sent = await upload('1002', pdf('no-requirements'));
    assert.equal(sent.status, 303, 'the answer is a page a refresh does not re-post');
    const none = await get(sent.location!);
    assert.equal(none.status, 200);
    assert.ok(none.body.includes('This document has no Schedule B-I requirements, so no tasks were added. Choose the title commitment.'));
    assert.deepEqual(shownTasks(none.body), []);
    const page = (await get('/files/1002')).body;
    assert.deepEqual(shownTasks(page), []);
    assert.ok(page.includes('<li class="current">Commitment issued — now</li>'), 'the file does not move');
    assert.ok(!page.includes('no tasks were added'), 'the message is gone on the next visit');

    for (const [what, bytes] of [['a text file', new TextEncoder().encode('This is a letter, not a PDF.')], ['an empty file', new Uint8Array()], ['a cut-off PDF', pdf('maple-street').subarray(0, 300)]] as const) {
      const bad = await get((await upload('1002', bytes)).location!);
      assert.equal(bad.status, 200, `${what} does not fail the page`);
      assert.ok(bad.body.includes('We could not read this file as a PDF, so no tasks were added. Choose the title commitment PDF.'), `${what}: the page says the file could not be read`);
      assert.deepEqual(shownTasks(bad.body), []);
    }

    assert.equal((await upload('1002', pdf('maple-street'))).status, 303);
    const kept = await get((await upload('1002', pdf('no-requirements'))).location!);
    assert.equal(shownTasks(kept.body).length, 10, 'a document without requirements leaves the existing tasks alone');
    assert.ok(kept.body.indexOf('no tasks were added') < kept.body.indexOf('things still block closing</h2>'), 'the message sits above the task list, where the page loads');
  });
});

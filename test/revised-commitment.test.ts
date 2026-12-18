import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import { pdfText } from '../src/read/pdf.ts';
import { readCommitment } from '../src/read/commitment.ts';
import { files } from '../src/store.ts';
import { reviseTasks, tasksFor } from '../src/tasks.ts';

const pdf = (name: string) => readFileSync(new URL(`../data/samples/commitment/${name}.pdf`, import.meta.url));
const requirements = async (name: string) => readCommitment(await pdfText(pdf(name)))!;

const payoffTitle = 'The seller\'s old mortgage must be paid off at closing';
const judgmentTitle = 'A court judgment against the seller must be paid off';
const nameTitle = 'The seller must confirm a name that differs in the records';
const lienTitle = "A contractor's lien must be paid and released";

test('unit:revised-commitment — the revised sample keeps what is still listed with its progress, adds the new requirement and names the dropped one', async () => {
  const file = files.find(each => each.id === '1001')!;
  const original = await requirements('maple-street');
  const revised = await requirements('maple-street-revised');
  const before = tasksFor(file, original);
  const payoff = before.find(task => task.title === payoffTitle)!;
  const payoffRecord = { letter: { amount: { value: 1, source: 'a' }, goodThrough: { value: '2027-01-15', source: 'b' }, perDiem: { value: 2, source: 'c' } } } as never;
  Object.assign(payoff, { done: true, payoff: payoffRecord });
  before.find(task => task.title === judgmentTitle)!.done = true;
  before.find(task => task.title === nameTitle)!.done = true;

  const reworded = revised.find(requirement => requirement.kind === 'payoff')!;
  assert.notEqual(reworded.source, payoff.source, 'the sample rewords the payoff requirement');
  assert.equal(reworded.source.replace(/[^a-z0-9]/gi, ''), payoff.source.replace(/[^a-z0-9]/gi, ''), 'only in spacing and punctuation');

  const { tasks, kept, added, dropped } = reviseTasks(file, before, revised);
  assert.equal(kept, 9);
  assert.deepEqual(added.map(task => task.title), [lienTitle]);
  assert.deepEqual(dropped.map(task => task.title), [nameTitle]);
  assert.equal(tasks.length, 10);
  assert.ok(!tasks.some(task => task.title === nameTitle), 'the dropped requirement no longer blocks closing');
  const lien = tasks.find(task => task.title === lienTitle)!;
  assert.equal(lien.done, false, 'a new requirement is an open task');

  const keptPayoff = tasks.find(task => task.kind === 'payoff')!;
  assert.equal(keptPayoff.done, true, 'the reworded requirement keeps its done state');
  assert.equal(keptPayoff.payoff, payoffRecord, 'and what was recorded on it');
  assert.equal(keptPayoff.source, reworded.source, 'and shows the revision\'s wording');
  assert.equal(tasks.find(task => task.title === judgmentTitle)!.done, true);
  assert.deepEqual(tasks.filter(task => task.done).map(task => task.title).sort(), [judgmentTitle, payoffTitle].sort(), 'nothing else changes state');
  assert.deepEqual(tasks.map(task => task.daysBeforeClosing), tasks.map(task => task.daysBeforeClosing).sort((a, b) => b - a), 'still listed soonest due first');

  const again = reviseTasks(file, tasks, revised);
  assert.deepEqual([again.kept, again.added, again.dropped], [10, [], []], 'adding the same commitment again changes nothing');
  assert.deepEqual(again.tasks, tasks);
});

/** Runs the check against the app started the way a closer's server starts it. */
const withApp = async (check: (get: (path: string) => Promise<string>, post: (path: string, body?: FormData) => Promise<number>) => Promise<void>) => {
  const port = await new Promise<number>(resolve => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
  const served = spawn('npm start', { cwd: new URL('..', import.meta.url), shell: true, detached: true, stdio: 'ignore', env: { ...process.env, PORT: String(port) } });
  const origin = `http://127.0.0.1:${port}`;
  const get = async (path: string) => (await fetch(origin + path)).text();
  const post = async (path: string, body?: FormData) => (await fetch(origin + path, { method: 'POST', body, redirect: 'manual' })).status;
  try {
    let up = false;
    for (let tries = 0; !up && tries < 100; tries++) up = await get('/').then(() => true, () => new Promise<boolean>(resolve => setTimeout(resolve, 100, false)));
    assert.ok(up, 'the server answers');
    await check(get, post);
  } finally {
    process.kill(-served.pid!);
  }
};

const upload = (name: string) => {
  const form = new FormData();
  form.set('commitment', new Blob([pdf(name)], { type: 'application/pdf' }), `${name}.pdf`);
  return form;
};
const decode = (text: string) => text.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
/** The address of the button for this label, e.g. "Mark done: …". */
const action = (page: string, label: string) => {
  const at = decode(page).indexOf(`aria-label="${label}"`);
  assert.ok(at >= 0, `the page has a button "${label}"`);
  return [...decode(page).slice(0, at).matchAll(/<form method="post" action="([^"]+)">/g)].at(-1)![1]!;
};

test('unit:revised-commitment — uploading a revised commitment on the file page keeps progress, shows one dismissable summary and moves a clear file back to clearing issues', async () => {
  await withApp(async (get, post) => {
    assert.equal(await post('/files/1005/commitment', upload('maple-street')), 303);
    let page = await get('/files/1005');
    assert.ok(!page.includes('The revised commitment'), 'a first commitment is not a revision');
    assert.equal(await post(action(page, `Mark done: ${judgmentTitle}`)), 303);
    page = await get('/files/1005');
    const payoffAt = action(page, `Mark done: ${payoffTitle}`);
    const sample = new FormData();
    sample.set('sample', '1');
    assert.equal(await post(payoffAt.replace(/done$/, 'payoff'), sample), 303);
    assert.equal(await post(payoffAt), 303);
    page = await get('/files/1005');
    assert.ok(page.includes('<h2>8 things still block closing</h2>') && page.includes('<h2>Done (2)</h2>'));

    assert.equal(await post('/files/1005/commitment', upload('maple-street-revised')), 303);
    page = decode(await get('/files/1005'));
    assert.ok(page.includes('The revised commitment keeps 9 requirements, adds 1 and drops 1.'), 'the summary counts what changed');
    assert.ok(page.includes(`Added: ${lienTitle}`));
    assert.ok(page.includes(`Dropped: ${nameTitle}`));
    assert.ok(page.includes('<h2>8 things still block closing</h2>') && page.includes('<h2>Done (2)</h2>'), 'done tasks stay done; the new one replaces the dropped one');
    assert.ok(page.includes(`Reopen: ${payoffTitle}`) && page.includes(`Reopen: ${judgmentTitle}`));
    assert.ok(page.includes('Total Payoff Amount: $187,436.52'), 'the payoff letter read on the task is still there');
    assert.ok(page.includes(`Mark done: ${lienTitle}`));
    assert.ok(!page.includes(`Mark done: ${nameTitle}`) && !page.includes(`Reopen: ${nameTitle}`), 'the dropped task is no longer a task');
    assert.equal(page.match(/The revised commitment keeps/g)?.length, 1, 'the summary is said once');

    assert.equal(await post('/files/1005/revision/dismiss'), 303);
    page = decode(await get('/files/1005'));
    assert.ok(!page.includes('The revised commitment keeps') && !page.includes(`Dropped: ${nameTitle}`), 'the summary can be dismissed');
    assert.ok(page.includes('<h2>8 things still block closing</h2>'), 'dismissing changes no task');

    for (; page.includes('Mark done: '); page = await get('/files/1005')) assert.equal(await post(page.match(/<form method="post" action="([^"]+\/done)">/)![1]!), 303);
    assert.ok(page.includes('<li class="current">Clear to close — now</li>'));
    assert.equal(await post('/files/1005/commitment', upload('maple-street')), 303);
    page = decode(await get('/files/1005'));
    assert.ok(page.includes('The revised commitment keeps 9 requirements, adds 1 and drops 1.'));
    assert.ok(page.includes(`Added: ${nameTitle}`) && page.includes(`Dropped: ${lienTitle}`));
    assert.ok(page.includes('<h2>1 thing still blocks closing</h2>'));
    assert.ok(page.includes('<li class="current">Clearing issues — now</li>'), 'a clear-to-close file with a new open requirement is clearing issues again');
    assert.match(await get('/'), />1632 Sandpiper Lane, Chandler, AZ 85224<\/a><span>[^<]* · Clearing issues<\/span>/);

    // A revision that leaves nothing open: the summary is the page's one banner and says the file is clear.
    for (; page.includes('Mark done: '); page = decode(await get('/files/1005'))) assert.equal(await post(page.match(/<form method="post" action="([^"]+\/done)">/)![1]!), 303);
    assert.equal(await post('/files/1005/commitment', upload('maple-street')), 303);
    page = decode(await get('/files/1005'));
    assert.ok(page.includes('<strong>The revised commitment keeps 10 requirements. Nothing is blocking this file. Clear to close.</strong>'));
    assert.equal(page.match(/class="notice/g)?.length, 1, 'one banner, not the summary and a clear-to-close notice');
    assert.equal(await post('/files/1005/commitment', new FormData()), 303);
    page = decode(await get('/files/1005?problem=unreadable'));
    assert.ok(!page.includes('The revised commitment keeps'), 'an upload problem shows without the summary beside it');
    assert.equal(await post('/files/1005/revision/dismiss'), 303);
    page = decode(await get('/files/1005'));
    assert.equal(page.match(/class="notice/g)?.length, 1);
    assert.ok(page.includes('<p class="notice clear">Nothing is blocking this file. Clear to close.</p>'), 'dismissed, the clear notice stands alone');

    assert.equal(await post('/files/1008/commitment', upload('maple-street')), 303);
    page = decode(await get('/files/1008'));
    assert.ok(page.includes('The revised commitment replaces 3 requirements, adds 7 and drops 4.'), 'a requirement whose wording changed is counted once, as replaced');
    assert.ok(page.includes('Replaced: The seller must sign a sworn statement about the home. It was done, so it needs doing again.'), 'and says done work is open again');
    assert.ok(page.includes(`Replaced: ${payoffTitle}</p>`), 'an open one is just replaced');
    assert.ok(!page.includes(`Added: ${payoffTitle}`) && !page.includes(`Dropped: ${payoffTitle}`), 'never both added and dropped');
    const summary = page.slice(page.indexOf('The revised commitment'), page.indexOf('/revision/dismiss'));
    const shown = summary.slice(0, summary.indexOf('<details>'));
    assert.equal(shown.match(/<p>(Replaced|Added|Dropped): /g)?.length, 5, 'five rows show');
    assert.ok(summary.includes('<summary>Show 9 more changes</summary>'), 'the rest open under a count');
    assert.equal(summary.match(/<p>(Replaced|Added|Dropped): /g)?.length, 14);
  });
});

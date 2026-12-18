import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import { pdfText } from '../src/read/pdf.ts';
import { readPayoff } from '../src/read/payoff.ts';

const sample = (name: string) => new URL(`../data/samples/payoff/${name}`, import.meta.url);
const pdf = (name: string) => readFileSync(sample(`${name}.pdf`));
const expected = (name: string): { amount: number | null; goodThrough: string | null; perDiem: number | null } => JSON.parse(readFileSync(sample(`${name}.expected.json`), 'utf8'));
const decode = (text: string) => text.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
const payoffTitle = 'The seller&#39;s old mortgage must be paid off at closing';

type Answer = { status: number; location: string | null; body: string };

/** Runs the check against the app started the way a closer's server starts it. */
const withApp = async (check: (app: { get: (path: string) => Promise<Answer>; post: (path: string, fields?: Record<string, string | Uint8Array>) => Promise<Answer> }) => Promise<void>) => {
  const port = await new Promise<number>(resolve => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
  const served = spawn('npm start', { cwd: new URL('..', import.meta.url), shell: true, detached: true, stdio: 'ignore', env: { ...process.env, PORT: String(port) } });
  const origin = `http://127.0.0.1:${port}`;
  const answer = async (response: Response) => ({ status: response.status, location: response.headers.get('location'), body: await response.text() });
  const get = async (path: string) => answer(await fetch(origin + path));
  /** Posts a form; a bytes field is sent as an uploaded PDF. */
  const post = async (path: string, fields: Record<string, string | Uint8Array> = {}) => {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) typeof value === 'string' ? form.set(name, value) : form.set(name, new Blob([value as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), `${name}.pdf`);
    return answer(await fetch(origin + path, { method: 'POST', body: form, redirect: 'manual' }));
  };
  try {
    let home = null;
    for (let tries = 0; !home && tries < 100; tries++) home = await get('/').catch(() => new Promise<null>(resolve => setTimeout(resolve, 100, null)));
    assert.ok(home, 'the server answers');
    await check({ get, post });
  } finally {
    process.kill(-served.pid!);
  }
};

/** A new file closing on the given day, with the sample commitment's tasks: the file's address and its payoff task's address. */
const fileClosing = async (post: (path: string, fields?: Record<string, string | Uint8Array>) => Promise<Answer>, get: (path: string) => Promise<Answer>, closingDate: string) => {
  const created = await post('/files', { property: '1536 Linden Avenue, Dayton, OH 45419', buyer: 'Nora Castellano', seller: 'Walter and Irene Boyd', price: '289500', closingDate, contractAddedAt: new Date().toISOString() });
  assert.equal(created.status, 303);
  const file = created.location!;
  assert.equal((await post(`${file}/commitment`, { sample: '1' })).status, 303);
  const task = payoffTask((await get(file)).body);
  assert.match(task.address, /^\/files\/\d+\/tasks\/\d+$/);
  return { file, task: task.address };
};

/** The payoff task as a file page shows it. */
const payoffTask = (page: string) => {
  const item = [...page.matchAll(/<li class="task">([\s\S]*?)<\/li>/g)].map(match => match[1]!).find(item => item.includes(payoffTitle));
  assert.ok(item, 'the file has a payoff task');
  const input = (name: string) => item.match(new RegExp(`<input[^>]* name="${name}"[^>]*>`))?.[0];
  const field = (name: string) => {
    const block = item.match(new RegExp(`<div class="field">(?:(?!</div>)[\\s\\S])*name="${name}"[\\s\\S]*?</div>`))?.[0];
    return block && { value: block.match(/ value="(.*?)"/)![1]!, source: decode(block.match(/<p class="source">From the letter: “(.*?)”<\/p>/)?.[1] ?? '') };
  };
  return {
    item,
    address: item.match(/action="(\/files\/\d+\/tasks\/\d+)\/payoff"/)?.[1] ?? '',
    upload: input('letter'),
    fields: { amount: field('amount'), goodThrough: field('goodThrough'), perDiem: field('perDiem') },
    notice: decode(item.match(/<p class="notice">(.*?)<\/p>/)?.[1] ?? ''),
    /** Each confirmed value's line: what it says, whether a person corrected it, and the letter text beside it. */
    recorded: [...item.matchAll(/<div class="read"><b>(.*?)<\/b>(.*?)<\/div>/g)].map(match => ({ says: decode(match[1]!), corrected: match[2]!.includes('Corrected by a person'), source: decode(match[2]!.match(/“(.*?)”/)?.[1] ?? '') })),
    warning: decode(item.match(/<p class="problem">(.*?)<\/p>/)?.[1] ?? ''),
  };
};
const fact = (page: string, name: string) => decode(page.match(new RegExp(`<dt>${name}</dt><dd>(.*?)</dd>`))?.[1] ?? '');
/** Every warning on the file page: the expiry is said once, on the payoff task. */
const warnings = (page: string) => [...page.matchAll(/<p class="problem">(.*?)<\/p>/g)].map(match => decode(match[1]!));

test('unit:read-payoff — amount, good-through date and per diem of three differently-worded sample letters equal the checked-in values, each with the letter text it came from', async () => {
  const sources: Record<string, string[]> = {
    'first-federal': ['Total Payoff Amount: $187,436.52', 'Good Through Date: January 15, 2027', 'Per Diem Interest: $41.37'],
    suncoast: ['total amount required to pay this loan in full is $96,210.08', 'This figure is valid through 01/29/2027', 'After that date, interest accrues at $18.94 per day'],
    ridgeline: ['Amount due to satisfy the mortgage ................... $254,880.00', 'Funds must be received on or before February 3, 2027', 'Daily interest (add for each day after): $52.10'],
  };
  for (const name of Object.keys(sources)) {
    const text = await pdfText(pdf(name));
    const letter = readPayoff(text);
    const want = expected(name);
    assert.ok(want.amount !== null && want.goodThrough !== null && want.perDiem !== null, `${name} expects all three values`);
    assert.deepEqual({ amount: letter.amount.value, goodThrough: letter.goodThrough.value, perDiem: letter.perDiem.value }, want, name);
    assert.deepEqual([letter.amount.source, letter.goodThrough.source, letter.perDiem.source], sources[name], `${name}: each value quotes the letter`);
    const flat = text.replace(/\s+/g, ' ');
    for (const read of Object.values(letter)) assert.ok(flat.includes(read.source), `${name}: ${JSON.stringify(read.source)} is the letter's own text`);
  }
});

test('unit:read-payoff — a letter missing a value leaves that field empty instead of guessing', async () => {
  const letter = readPayoff(await pdfText(pdf('missing-per-diem')));
  assert.deepEqual({ amount: letter.amount.value, goodThrough: letter.goodThrough.value, perDiem: letter.perDiem.value }, expected('missing-per-diem'));
  assert.deepEqual(letter.perDiem, { value: null, source: '' });
  assert.equal(letter.amount.source, 'Payoff Amount: $62,044.90', 'the principal balance is not taken for the payoff amount');

  const empty = { value: null, source: '' };
  assert.deepEqual(readPayoff('Principal Balance: $61,480.25\nStatement Date: December 15, 2026\nLate charge: $58.20'), { amount: empty, goodThrough: empty, perDiem: empty }, 'other amounts and dates in a letter are not taken for the three values');
  assert.deepEqual(readPayoff(''), { amount: empty, goodThrough: empty, perDiem: empty });
  for (const other of ['contract/linden-avenue', 'contract/harbor-court', 'commitment/maple-street']) assert.deepEqual(readPayoff(await pdfText(readFileSync(new URL(`../data/samples/${other}.pdf`, import.meta.url)))), { amount: empty, goodThrough: empty, perDiem: empty }, `${other} is not a payoff letter: its prices and dates are not taken`);

  // The payoff statement checked in as a document with no Schedule B-I is a fourth wording, with its total and per-day amount on neighbouring lines.
  assert.deepEqual(readPayoff(await pdfText(readFileSync(new URL('../data/samples/commitment/no-requirements.pdf', import.meta.url)))), {
    amount: { value: 142267.12, source: 'Total amount to pay this loan in full, good through January 29, 2027: $142,267.12' },
    goodThrough: { value: '2027-01-29', source: 'good through January 29, 2027' },
    perDiem: { value: 18.07, source: 'Each day after that date adds $18.07 in interest' },
  });
});

test('unit:read-payoff — an uploaded letter shows the three values beside their letter text; confirming records them, marks the corrected one and warns once on the file page, on the payoff task, when the payoff expires before closing', async () => {
  await withApp(async ({ get, post }) => {
    const { file, task } = await fileClosing(post, get, '2027-01-22');
    const before = payoffTask((await get(file)).body);
    assert.match(before.upload ?? '', /type="file"/, 'the payoff task takes an uploaded letter');
    assert.equal(before.fields.amount, undefined);
    assert.equal(fact((await get(file)).body, 'Payoff'), '');

    const added = await post(`${task}/payoff`, { letter: pdf('first-federal') });
    assert.deepEqual([added.status, added.location], [303, file]);
    const read = payoffTask((await get(file)).body);
    assert.deepEqual(read.fields, {
      amount: { value: '187436.52', source: 'Total Payoff Amount: $187,436.52' },
      goodThrough: { value: '2027-01-15', source: 'Good Through Date: January 15, 2027' },
      perDiem: { value: '41.37', source: 'Per Diem Interest: $41.37' },
    });
    assert.equal(read.notice, '');
    assert.deepEqual(read.recorded, [], 'nothing is recorded until the closer confirms');
    assert.deepEqual(warnings((await get(file)).body), []);

    const confirmed = await post(`${task}/payoff/confirm`, { amount: '187436.52', goodThrough: '2027-01-15', perDiem: '42.50' });
    assert.deepEqual([confirmed.status, confirmed.location], [303, file]);
    const page = (await get(file)).body;
    const recorded = payoffTask(page);
    assert.deepEqual(recorded.recorded, [
      { says: 'Payoff amount: $187,436.52', corrected: false, source: 'Total Payoff Amount: $187,436.52' },
      { says: 'Good through: Jan 15, 2027', corrected: false, source: 'Good Through Date: January 15, 2027' },
      { says: 'Per diem: $42.50', corrected: true, source: 'Per Diem Interest: $41.37' },
    ]);
    assert.equal(recorded.fields.amount, undefined, 'the confirm form is gone once confirmed');
    assert.equal(fact(page, 'Payoff'), '$187,436.52 good through Jan 15, 2027, then $42.50 a day');
    const warning = 'This payoff expires 7 days before closing. Those 7 days add $297.50 at $42.50 a day. Ask the lender for a new payoff letter.';
    assert.equal(recorded.warning, warning);
    assert.deepEqual(warnings(page), [warning], 'the file page says it once, on the task');

    // A new letter replaces the recorded one: the closer checks it again.
    assert.equal((await post(`${task}/payoff`, { letter: pdf('suncoast') })).status, 303);
    const replaced = (await get(file)).body;
    assert.deepEqual(payoffTask(replaced).fields.amount, { value: '96210.08', source: 'total amount required to pay this loan in full is $96,210.08' });
    assert.deepEqual(payoffTask(replaced).recorded, []);
    assert.deepEqual(warnings(replaced), []);
    assert.equal(fact(replaced, 'Payoff'), '');
    assert.equal((await post(`${task}/payoff/confirm`, { amount: '96210.08', goodThrough: '2027-01-29', perDiem: '18.94' })).status, 303);
    const good = (await get(file)).body;
    assert.ok(payoffTask(good).recorded.every(value => !value.corrected), 'nothing is marked corrected when the closer changes nothing');
    assert.equal(payoffTask(good).warning, '', 'a payoff good past closing does not warn');
    assert.deepEqual(warnings(good), []);
    assert.equal(fact(good, 'Payoff'), '$96,210.08 good through Jan 29, 2027, then $18.94 a day');

    // Marking the task done and reopening it keeps the payoff.
    assert.equal((await post(`${task}/done`)).status, 303);
    assert.equal(payoffTask((await get(file)).body).recorded.length, 3);
    assert.equal((await post(`${task}/reopen`)).status, 303);
    assert.equal(payoffTask((await get(file)).body).recorded.length, 3);
  });
});

test('unit:read-payoff — the sample button reads the sample letter, a payoff good through closing day does not warn and one day short is said in the singular', async () => {
  await withApp(async ({ get, post }) => {
    const onTheDay = await fileClosing(post, get, '2027-01-15');
    assert.equal((await post(`${onTheDay.task}/payoff`, { sample: '1' })).status, 303);
    assert.deepEqual(payoffTask((await get(onTheDay.file)).body).fields.amount, { value: '187436.52', source: 'Total Payoff Amount: $187,436.52' }, 'the sample button reads the first sample letter');
    assert.equal((await post(`${onTheDay.task}/payoff/confirm`, { amount: '187436.52', goodThrough: '2027-01-15', perDiem: '41.37' })).status, 303);
    assert.equal(payoffTask((await get(onTheDay.file)).body).warning, '');
    assert.deepEqual(warnings((await get(onTheDay.file)).body), []);

    const dayAfter = await fileClosing(post, get, '2027-01-16');
    assert.equal((await post(`${dayAfter.task}/payoff`, { letter: pdf('first-federal') })).status, 303);
    assert.equal((await post(`${dayAfter.task}/payoff/confirm`, { amount: '187436.52', goodThrough: '2027-01-15', perDiem: '41.37' })).status, 303);
    assert.equal(payoffTask((await get(dayAfter.file)).body).warning, 'This payoff expires 1 day before closing. That 1 day adds $41.37 at $41.37 a day. Ask the lender for a new payoff letter.');
  });
});

test('unit:read-payoff — a letter missing a value shows that field empty with a plain-English note, and a file that is not a PDF says so and changes nothing', async () => {
  await withApp(async ({ get, post }) => {
    const { file, task } = await fileClosing(post, get, '2027-01-22');
    assert.equal((await post(`${task}/payoff`, { letter: pdf('missing-per-diem') })).status, 303);
    const missing = payoffTask((await get(file)).body);
    assert.deepEqual(missing.fields, {
      amount: { value: '62044.9', source: 'Payoff Amount: $62,044.90' },
      goodThrough: { value: '2027-01-08', source: 'Good Through: January 8, 2027' },
      perDiem: { value: '', source: '' },
    });
    assert.equal(missing.notice, 'We could not find the per diem in this letter. Type it below.');

    // A confirm that leaves a value out, or is not a number or a day, records nothing.
    for (const fields of [{ amount: '62044.90', goodThrough: '2027-01-08', perDiem: '' }, { amount: '0', goodThrough: '2027-01-08', perDiem: '9' }, { amount: '62044.90', goodThrough: 'soon', perDiem: '9' }, { amount: 'lots', goodThrough: '2027-01-08', perDiem: '9' }, { amount: '62044.90', goodThrough: '2027-01-08', perDiem: '-1' }]) {
      assert.equal((await post(`${task}/payoff/confirm`, fields)).status, 303);
      assert.deepEqual(payoffTask((await get(file)).body).recorded, [], `${JSON.stringify(fields)} is not recorded`);
    }
    assert.equal((await post(`${task}/payoff/confirm`, { amount: '62044.90', goodThrough: '2027-01-08', perDiem: '10.15' })).status, 303);
    const typed = payoffTask((await get(file)).body);
    assert.deepEqual(typed.recorded, [
      { says: 'Payoff amount: $62,044.90', corrected: false, source: 'Payoff Amount: $62,044.90' },
      { says: 'Good through: Jan 8, 2027', corrected: false, source: 'Good Through: January 8, 2027' },
      { says: 'Per diem: $10.15', corrected: true, source: '' },
    ], 'a value the closer typed because the letter had none is marked as a person\'s');
    assert.equal(typed.warning, 'This payoff expires 14 days before closing. Those 14 days add $142.10 at $10.15 a day. Ask the lender for a new payoff letter.');

    for (const [what, bytes] of [['a text file', new TextEncoder().encode('This is a letter, not a PDF.')], ['an empty file', new Uint8Array()]] as const) {
      const bad = await post(`${task}/payoff`, { letter: bytes });
      assert.equal(bad.status, 303);
      const shown = await get(bad.location!);
      assert.equal(shown.status, 200, `${what} does not fail the page`);
      assert.ok(shown.body.includes('We could not read this file as a PDF, so no payoff was read. Choose the payoff letter PDF.'), `${what}: the page says the file could not be read`);
      assert.deepEqual(payoffTask(shown.body).recorded, typed.recorded, `${what} leaves the recorded payoff alone`);
    }

    // A PDF that is not a payoff letter leaves all three empty and says so.
    assert.equal((await post(`${task}/payoff`, { letter: readFileSync(new URL('../data/samples/contract/linden-avenue.pdf', import.meta.url)) })).status, 303);
    const wrong = payoffTask((await get(file)).body);
    assert.deepEqual(wrong.fields, { amount: { value: '', source: '' }, goodThrough: { value: '', source: '' }, perDiem: { value: '', source: '' } });
    assert.equal(wrong.notice, 'We could not find the payoff amount, the good-through date and the per diem in this letter. Type them below.');

    // Only a payoff task on a known file takes a letter.
    const other = Number(task.split('/').at(-1)) === 0 ? 1 : 0;
    for (const path of [`${file}/tasks/${other}/payoff`, `${file}/tasks/${other}/payoff/confirm`, `${file}/tasks/99/payoff`, '/files/nope/tasks/0/payoff']) assert.equal((await post(path, { sample: '1' })).status, 404, `${path} is not found`);
    assert.equal((await post(`/files/1002/tasks/0/payoff/confirm`, { amount: '1', goodThrough: '2027-01-08', perDiem: '1' })).status, 404, 'a file with no tasks records no payoff');
  });
});

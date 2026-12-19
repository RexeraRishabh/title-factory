import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import { pdfText } from '../src/read/pdf.ts';
import { readEstoppel } from '../src/read/estoppel.ts';

const sample = (name: string) => new URL(`../data/samples/estoppel/${name}`, import.meta.url);
const pdf = (name: string) => readFileSync(sample(`${name}.pdf`));
const expected = (name: string) => JSON.parse(readFileSync(sample(`${name}.expected.json`), 'utf8'));
/** A sample estoppel as a PDF without the line that says how long it holds, laid out like the samples. */
const withoutDate = (name: string): Uint8Array => {
  const source = readFileSync(sample(`${name}.pdf`), 'latin1');
  const body = source.match(/stream\n([\s\S]*?)\nendstream/)![1]!.split('\n').filter(line => !/good through|valid until|effective through/.test(line)).join('\n');
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${body.length} >>\nstream\n${body}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'];
  let out = '%PDF-1.4\n';
  const offsets = objects.map((object, at) => { const offset = out.length; out += `${at + 1} 0 obj\n${object}\nendobj\n`; return offset; });
  out += `xref\n0 6\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${out.length}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, 'latin1'));
};
const decode = (text: string) => text.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));

/** Each estoppel record on a file page, in page order: its name, form fields or confirmed lines, and what it quotes. */
const records = (page: string) => [...page.matchAll(/<section class="estoppel">([\s\S]*?)<\/section>/g)].map(match => {
  const part = decode(match[1]!);
  const input = (name: string) => part.match(new RegExp(`<input[^>]* name="${name}"[^>]* value="([^"]*)"`))?.[1];
  return {
    name: part.match(/<h3>(.*?)<\/h3>/)?.[1],
    callout: part.match(/<p class="problem">(.*?)<\/p>/)?.[1],
    problems: [...part.matchAll(/<p class="problem">(.*?)<\/p>/g)].map(found => found[1]),
    note: part.match(/<p class="notice">(.*?)<\/p>/)?.[1],
    confirm: part.match(/<form method="post" action="([^"]*\/confirm)"/)?.[1],
    inputs: { association: input('association'), dues: input('dues'), specialAssessment: input('specialAssessment'), transferFee: input('transferFee'), goodThrough: input('goodThrough') },
    every: part.match(/<option value="(\w*)" selected>/)?.[1],
    sources: [...part.matchAll(/From the estoppel: “(.*?)”/g)].map(found => found[1]),
    lines: [...part.matchAll(/<b>(.*?)<\/b>( <em>Corrected by a person<\/em>)?/g)].map(found => `${found[1]}${found[2] ? ' (corrected)' : ''}`),
  };
});

/** Runs the check against the app started the way a closer's server starts it. */
const withApp = async (check: (app: { get: (path: string) => Promise<string>; post: (path: string, body?: FormData) => Promise<{ status: number; location: string | null }> }) => Promise<void>) => {
  const port = await new Promise<number>(resolve => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
  const served = spawn('npm start', { cwd: new URL('..', import.meta.url), shell: true, detached: true, stdio: 'ignore', env: { ...process.env, PORT: String(port) } });
  const origin = `http://127.0.0.1:${port}`;
  const get = async (path: string) => (await fetch(origin + path)).text();
  const post = async (path: string, body?: FormData) => {
    const response = await fetch(origin + path, { method: 'POST', body, redirect: 'manual' });
    return { status: response.status, location: response.headers.get('location') };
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

const form = (fields: Record<string, string>) => {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return body;
};
const upload = (bytes: Uint8Array) => {
  const body = new FormData();
  body.set('estoppel', new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), 'estoppel.pdf');
  return body;
};

test('unit:read-estoppel — each sample estoppel gives the checked-in association, dues, special assessment and transfer fee, each with the text it came from', async () => {
  const names = ['maple-commons', 'olentangy-master', 'harbor-view-condo'];
  for (const name of names) {
    const text = await pdfText(pdf(name));
    const read = readEstoppel(text);
    const want = expected(name);
    const got = Object.fromEntries(Object.entries(read).map(([field, value]) => [field, value.value]));
    assert.deepEqual(got, want, `${name}: the values read`);
    const flat = text.replace(/\s+/g, ' ');
    for (const [field, value] of Object.entries(read)) {
      if (value.value === null) assert.equal(value.source, '', `${name}: a value not found quotes nothing`);
      else assert.ok(value.source.length > 10 && flat.includes(value.source), `${name}: ${field} quotes the estoppel's own words, got ${JSON.stringify(value.source)}`);
    }
  }
  const wanted = names.map(expected);
  assert.ok(wanted.some(want => want.specialAssessment > 0) && wanted.some(want => want.specialAssessment === 0), 'one sample has a special assessment and one has none');
  assert.ok(wanted.some(want => /master/i.test(want.association)), 'one sample is for a master association');
  assert.ok(wanted.some(want => Object.values(want).includes(null)), 'one sample leaves a value out');
  assert.ok(wanted.every(want => /^\d{4}-\d\d-\d\d$/.test(want.goodThrough)), 'every sample states a good-through date');
  const closing = JSON.parse(readFileSync(new URL('../data/samples/contract/linden-avenue.expected.json', import.meta.url), 'utf8')).closingDate;
  assert.ok(wanted.some(want => want.goodThrough < closing) && wanted.some(want => want.goodThrough >= closing), 'one sample runs out before the sample closing date and one holds through it');

  const maple = readEstoppel(await pdfText(pdf('maple-commons')));
  assert.equal(maple.specialAssessment.source, 'Special assessment: $4,200.00 for roof replacement, levied November 3, 2026, due in full at transfer');
  assert.equal(maple.dues.source, 'Regular assessments: $285.00 per month');
  assert.equal(readEstoppel(await pdfText(pdf('olentangy-master'))).specialAssessment.source, 'There are no special assessments levied or pending against this lot.');
  assert.equal(maple.goodThrough.source, 'This certificate is good through January 13, 2027');
  assert.equal(readEstoppel(await pdfText(pdf('olentangy-master'))).goodThrough.source, 'This letter is valid until January 29, 2027');
  assert.equal(readEstoppel(await pdfText(pdf('harbor-view-condo'))).goodThrough.source, 'This certificate is effective through February 26, 2027');

  const undated = readEstoppel(await pdfText(withoutDate('maple-commons')));
  assert.deepEqual(undated.goodThrough, { value: null, source: '' }, 'an estoppel that states no good-through date leaves it empty');
  assert.equal(undated.dues.value, 285, 'and still reads the rest');

  const commitment = readEstoppel(await pdfText(readFileSync(new URL('../data/samples/commitment/maple-street.pdf', import.meta.url))));
  assert.deepEqual(Object.values(commitment).map(read => read.value), [null, null, null, null, null, null], 'a title commitment is not read as an estoppel');
});

test('unit:read-estoppel — on the HOA task each estoppel adds a record named by its association, a special assessment is called out at once, a missing value is empty with a note, and a record is corrected in place and confirmed', async () => {
  await withApp(async ({ get, post }) => {
    assert.equal((await post('/files/1004/commitment', form({ sample: '1' }))).status, 303);
    const page = await get('/files/1004');
    const hoa = page.match(/action="(\/files\/1004\/tasks\/\d+\/estoppel)"/)?.[1];
    assert.ok(hoa, 'the HOA task takes an estoppel');
    assert.equal(page.match(/\/estoppel"/g)?.length, 1, 'only the HOA task takes one');
    assert.deepEqual(records(page), []);
    assert.ok(!page.includes('special assessment on this home'));

    const added = await post(hoa, upload(pdf('maple-commons')));
    assert.deepEqual([added.status, added.location], [303, '/files/1004']);
    let shown = await get('/files/1004');
    let [sub] = records(shown);
    assert.equal(records(shown).length, 1);
    assert.equal(sub!.name, 'Maple Street Commons Homeowners Association, Inc.');
    assert.deepEqual(sub!.inputs, { association: 'Maple Street Commons Homeowners Association, Inc.', dues: '285', specialAssessment: '4200', transferFee: '350', goodThrough: '2027-01-13' });
    assert.equal(sub!.every, 'month');
    assert.deepEqual(sub!.sources, [
      'Association: Maple Street Commons Homeowners Association, Inc.',
      'Regular assessments: $285.00 per month',
      'Special assessment: $4,200.00 for roof replacement, levied November 3, 2026, due in full at transfer',
      'Transfer fee: $350.00 payable to the Association at closing',
      'This certificate is good through January 13, 2027',
    ]);
    assert.equal(sub!.note, undefined, 'nothing is missing');
    assert.equal(sub!.callout, 'Special assessment: $4,200.00', 'the task calls the special assessment out');
    const banner = 'Maple Street Commons Homeowners Association, Inc. has a $4,200.00 special assessment on this home. Agree who pays it before closing.';
    assert.ok(decode(shown).includes(`<p class="problem">${banner}</p>`), 'the file page calls it out before anything is confirmed');
    assert.ok(decode(shown).indexOf(banner) < shown.indexOf('things still block closing</h2>'), 'above the tasks, where the page loads');

    assert.equal((await post(hoa, upload(pdf('olentangy-master')))).status, 303);
    shown = await get('/files/1004');
    const [master, first] = records(shown);
    assert.equal(records(shown).length, 2, 'a second association adds a second record on the same task');
    assert.equal(first!.name, sub!.name, 'the master association is listed first');
    assert.equal(master!.name, 'Olentangy Ridge Master Association');
    assert.deepEqual(master!.inputs, { association: 'Olentangy Ridge Master Association', dues: '450', specialAssessment: '0', transferFee: '', goodThrough: '2027-01-29' });
    assert.equal(master!.every, 'quarter');
    assert.equal(master!.note, 'We could not find the transfer fee in this estoppel. Type it below.');
    assert.equal(master!.callout, undefined, 'no special assessment, no callout');
    assert.equal(decode(shown).match(/special assessment on this home/g)?.length, 1);

    assert.equal((await post(hoa, upload(pdf('maple-commons')))).status, 303);
    assert.deepEqual(records(await get('/files/1004')).map(record => record.name), [master!.name, sub!.name], 'reading the same association again replaces its record');

    const confirmed = await post(master!.confirm!, form({ association: 'Olentangy Ridge Master Association', dues: '450', duesEvery: 'quarter', specialAssessment: '0', transferFee: '200', goodThrough: '2027-01-29' }));
    assert.deepEqual([confirmed.status, confirmed.location], [303, '/files/1004']);
    shown = await get('/files/1004');
    const done = records(shown)[0]!;
    assert.equal(done.confirm, undefined, 'a confirmed record is no longer a form');
    assert.deepEqual(done.lines, ['Regular dues: $450.00 a quarter', 'Special assessment: None', 'Transfer fee: $200.00 (corrected)', 'Good through: Jan 29, 2027']);
    assert.deepEqual(done.sources, ['Master dues for this lot are $450.00 per quarter', 'There are no special assessments levied or pending against this lot.', 'This letter is valid until January 29, 2027']);
    assert.ok(records(shown)[1]!.confirm, 'the other record still waits to be confirmed');

    const corrected = await post(sub!.confirm!, form({ association: 'Maple Street Commons HOA', dues: '295', duesEvery: 'month', specialAssessment: '4200', transferFee: '350', goodThrough: '2027-01-13', role: 'sub' }));
    assert.equal(corrected.status, 303);
    shown = await get('/files/1004');
    assert.equal(records(shown)[1]!.name, 'Maple Street Commons HOA', 'the name is corrected in place');
    assert.deepEqual(records(shown)[1]!.lines, ['Regular dues: $295.00 a month (corrected)', 'Special assessment: $4,200.00', 'Transfer fee: $350.00', 'Good through: Jan 13, 2027']);
    assert.ok(decode(shown).includes('Maple Street Commons HOA has a $4,200.00 special assessment on this home.'));

    for (const [what, bytes, message] of [
      ['a text file', new TextEncoder().encode('Not a PDF.'), 'We could not read this file as a PDF, so no estoppel was read. Choose the estoppel PDF.'],
      ['a title commitment', readFileSync(new URL('../data/samples/commitment/maple-street.pdf', import.meta.url)), 'This document does not look like an HOA estoppel, so no record was added. Choose the estoppel.'],
      ['a payoff letter, whose good-through date alone does not make it an estoppel', readFileSync(new URL('../data/samples/payoff/first-federal.pdf', import.meta.url)), 'This document does not look like an HOA estoppel, so no record was added. Choose the estoppel.'],
    ] as const) {
      const sent = await post(hoa, upload(bytes));
      assert.equal(sent.status, 303, what);
      const said = decode(await get(sent.location!));
      assert.ok(said.includes(message), `${what}: ${message}`);
      assert.equal(records(said).length, 2, `${what} adds nothing`);
    }
    const viaSample = await post(hoa, form({ sample: 'master' }));
    assert.equal(viaSample.status, 303);
    assert.equal(records(await get('/files/1004'))[0]!.confirm !== undefined, true, 'the master sample button reads the master estoppel again, waiting to be confirmed');

    const payoff = page.match(/action="(\/files\/1004\/tasks\/\d+)\/done"/g)!.map(found => found.match(/tasks\/(\d+)/)![1]).find(number => `/files/1004/tasks/${number}/estoppel` !== hoa);
    assert.equal((await post(`/files/1004/tasks/${payoff}/estoppel`, form({ sample: '1' }))).status, 404, 'a task that is not the HOA task takes no estoppel');
    assert.equal((await post(`${hoa}s/9/confirm`, form({}))).status, 404, 'an unknown record is not found');
    assert.equal((await post('/files/1005/tasks/0/estoppel', form({ sample: '1' }))).status, 404, 'a file without tasks takes no estoppel');
    const bad = await post(records(await get('/files/1004'))[0]!.confirm!, form({ association: '', dues: 'x', duesEvery: 'week', specialAssessment: '', transferFee: '' }));
    assert.equal(bad.status, 303);
    assert.ok(records(await get('/files/1004'))[0]!.confirm, 'values that are not amounts confirm nothing');
  });
});

test('unit:read-estoppel — on a file closing Jan 22, 2027 each record shows its good-through date to check, a confirmed estoppel that runs out before closing says once how many days short it is, and one good through closing day or later says nothing', async () => {
  await withApp(async ({ get, post }) => {
    const created = await post('/files', new URLSearchParams({ property: '1536 Linden Avenue, Dayton, OH 45419', buyer: 'Nora Castellano', seller: 'Walter and Irene Boyd', price: '289500', closingDate: '2027-01-22', contractAddedAt: new Date().toISOString() }) as never);
    const file = created.location!;
    assert.match(file, /^\/files\/\d+$/);
    assert.equal((await post(`${file}/commitment`, form({ sample: '1' }))).status, 303);
    const hoa = (await get(file)).match(/action="(\/files\/\d+\/tasks\/\d+\/estoppel)"/)![1]!;
    assert.equal((await post(hoa, form({ sample: 'sub' }))).status, 303);
    assert.equal((await post(hoa, form({ sample: 'master' }))).status, 303);
    let [master, sub] = records(await get(file));
    assert.equal(sub!.inputs.goodThrough, '2027-01-13', 'the good-through date waits to be checked like the other values');
    assert.ok(sub!.sources.includes('This certificate is good through January 13, 2027'), 'beside the estoppel text it came from');
    assert.equal(master!.inputs.goodThrough, '2027-01-29');
    const expiry = /expires \d+ days? before closing/;
    assert.ok(!decode(await get(file)).match(expiry), 'nothing warns before an estoppel is confirmed');

    const values = { association: 'Maple Street Commons Homeowners Association, Inc.', dues: '285', duesEvery: 'month', specialAssessment: '4200', transferFee: '350', role: 'sub' };
    assert.equal((await post(sub!.confirm!, form({ ...values, goodThrough: '' }))).status, 303);
    assert.ok(records(await get(file))[1]!.confirm, 'an estoppel without a good-through date is not confirmed');
    assert.equal((await post(sub!.confirm!, form({ ...values, goodThrough: '2027-01-13' }))).status, 303);
    assert.equal((await post(master!.confirm!, form({ association: 'Olentangy Ridge Master Association', dues: '450', duesEvery: 'quarter', specialAssessment: '0', transferFee: '200', goodThrough: '2027-01-29' }))).status, 303);
    let page = decode(await get(file));
    [master, sub] = records(page);
    const warning = 'This estoppel expires 9 days before closing. Order a new estoppel from the association.';
    assert.ok(sub!.lines.includes('Good through: Jan 13, 2027'));
    assert.ok(sub!.problems.includes(warning), 'the record that runs out before closing says so');
    assert.equal(page.split(warning).length - 1, 1, 'said once on the page');
    assert.ok(!master!.problems.some(problem => expiry.test(problem!)), 'an estoppel good after closing says nothing');

    assert.equal((await post(hoa, form({ sample: 'sub' }))).status, 303);
    assert.equal((await post(records(await get(file))[1]!.confirm!, form({ ...values, goodThrough: '2027-01-22' }))).status, 303);
    page = decode(await get(file));
    assert.ok(records(page)[1]!.lines.includes('Good through: Jan 22, 2027 (corrected)'), 'a corrected date is marked');
    assert.ok(!expiry.test(page), 'an estoppel good through closing day says nothing');

    assert.equal((await post(hoa, form({ sample: 'sub' }))).status, 303);
    assert.equal((await post(records(await get(file))[1]!.confirm!, form({ ...values, goodThrough: '2027-01-21' }))).status, 303);
    assert.ok(decode(await get(file)).includes('This estoppel expires 1 day before closing. Order a new estoppel from the association.'), 'one day short says 1 day');

    assert.equal((await post(hoa, upload(withoutDate('maple-commons')))).status, 303);
    const undated = records(await get(file))[1]!;
    assert.equal(undated.inputs.goodThrough, '', 'an estoppel that states no date leaves the field empty');
    assert.equal(undated.note, 'We could not find the good-through date in this estoppel. Type it below.');
  });
});

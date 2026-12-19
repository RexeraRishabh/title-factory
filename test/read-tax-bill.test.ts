import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import { pdfText } from '../src/read/pdf.ts';
import { readTaxBill, taxBillNote } from '../src/read/tax-bill.ts';

const sample = (name: string) => new URL(`../data/samples/tax-bill/${name}`, import.meta.url);
const pdf = (name: string) => readFileSync(sample(`${name}.pdf`));
const expected = (name: string) => JSON.parse(readFileSync(sample(`${name}.expected.json`), 'utf8'));
const values = (bill: ReturnType<typeof readTaxBill>) => ({ amount: bill.amount.value, year: bill.year.value, paid: bill.paid.value });
const decode = (text: string) => text.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code))).replaceAll('&amp;', '&');
const taxTitle = 'Property taxes that are due must be paid';

test('unit:read-tax-bill — an unpaid and a paid sample bill, worded differently, read to their checked-in values, each with the bill text it came from', async () => {
  const sources: Record<string, string[]> = {
    'montgomery-county': ['Total Annual Tax: $4,380.00', 'Tax Year: 2027', 'Payment Status: Unpaid'],
    'bayshore-county': ['Gross annual tax amount $5,112.40', '2027 NOTICE OF AD VALOREM TAXES', 'PAID IN FULL on November 30, 2026. Receipt 2026-118842.'],
  };
  const paid = [];
  for (const name of Object.keys(sources)) {
    const text = await pdfText(pdf(name));
    const bill = readTaxBill(text);
    const want = expected(name);
    assert.ok(Object.values(want).every(value => value !== null), `${name} expects all three values`);
    assert.deepEqual(values(bill), want, name);
    assert.deepEqual([bill.amount.source, bill.year.source, bill.paid.source], sources[name], `${name}: each value quotes the bill`);
    for (const read of Object.values(bill)) assert.ok(text.replace(/\s+/g, ' ').includes(read.source), `${name}: ${JSON.stringify(read.source)} is the bill's own text`);
    assert.equal(taxBillNote(bill), '', `${name} says everything, so there is no note`);
    paid.push(bill.paid.value);
  }
  assert.deepEqual(paid, [false, true], 'one sample is unpaid and one is paid');
});

test('unit:read-tax-bill — a bill missing a value leaves it empty with a plain-English note, and other documents are not read as tax bills', async () => {
  const bill = readTaxBill(await pdfText(pdf('cedar-township')));
  assert.deepEqual(values(bill), expected('cedar-township'));
  assert.deepEqual(bill.paid, { value: null, source: '' });
  assert.equal(taxBillNote(bill), 'We could not find the paid status on this bill. Enter it below.');

  const empty = { value: null, source: '' };
  assert.deepEqual(readTaxBill(''), { amount: empty, year: empty, paid: empty });
  assert.equal(taxBillNote(readTaxBill('')), 'We could not find the annual tax, the tax year and the paid status on this bill. Enter them below.');
  // The assessed value and the half-year installments on a bill are not the annual tax.
  assert.deepEqual(readTaxBill('Assessed value: $96,250.00\nFirst half: $2,190.00 due February 15, 2027').amount, empty);
  for (const other of ['contract/linden-avenue', 'commitment/maple-street', 'payoff/first-federal', 'estoppel/maple-commons']) {
    const read = readTaxBill(await pdfText(readFileSync(new URL(`../data/samples/${other}.pdf`, import.meta.url))));
    assert.deepEqual([read.amount, read.paid], [empty, empty], `${other} is not a tax bill: no annual tax or paid status is taken from it`);
  }
});

type Answer = { status: number; location: string | null; body: string };

/** The property tax task as a file page shows it: its upload, the fields to check with the bill text beside each, its note, and once confirmed the recorded lines. */
const taxTask = (page: string) => {
  const item = decode([...page.matchAll(/<li class="task">([\s\S]*?)<\/li>/g)].map(match => match[1]!).find(item => item.includes(taxTitle)) ?? '');
  assert.ok(item, 'the file has a property tax task');
  const field = (name: string) => {
    const block = item.match(new RegExp(`<div class="field">(?:(?!</div>)[\\s\\S])*name="${name}"[\\s\\S]*?</div>`))?.[0];
    const value = name === 'paid' ? block?.match(/ value="(\w+)" checked/)?.[1] : block?.match(/ value="(.*?)"/)?.[1];
    return block && { value: value ?? '', source: block.match(/From the bill: “(.*?)”/)?.[1] ?? '' };
  };
  return {
    address: item.match(/action="(\/files\/\d+\/tasks\/\d+)\/tax-bill"/)?.[1] ?? '',
    fields: { amount: field('amount'), year: field('year'), paid: field('paid') },
    notices: [...item.matchAll(/<p class="notice">(.*?)<\/p>/g)].map(match => match[1]),
    recorded: [...item.matchAll(/<div class="read"><b>(.*?)<\/b>(.*?)<\/div>/g)].map(match => `${match[1]}${match[2]!.includes('Corrected by a person') ? ' (corrected)' : ''}`),
  };
};

test('unit:read-tax-bill — on a file started from the sample contract, an uploaded bill missing its paid status shows the note and an empty choice; the sample bill confirmed as paid credits the seller on the settlement draft', async () => {
  const port = await new Promise<number>(resolve => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
  const served = spawn('npm start', { cwd: new URL('..', import.meta.url), shell: true, detached: true, stdio: 'ignore', env: { ...process.env, PORT: String(port) } });
  const origin = `http://127.0.0.1:${port}`;
  const answer = async (response: Response): Promise<Answer> => ({ status: response.status, location: response.headers.get('location'), body: decode(await response.text()) });
  const get = async (path: string) => answer(await fetch(origin + path));
  const post = async (path: string, fields: Record<string, string | Uint8Array> = {}) => {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) typeof value === 'string' ? form.set(name, value) : form.set(name, new Blob([value as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), `${name}.pdf`);
    return answer(await fetch(origin + path, { method: 'POST', body: form, redirect: 'manual' }));
  };
  try {
    let home = null;
    for (let tries = 0; !home && tries < 100; tries++) home = await get('/').catch(() => new Promise<null>(resolve => setTimeout(resolve, 100, null)));
    assert.ok(home, 'the server answers');
    const created = await post('/files', { property: '1536 Linden Avenue, Dayton, OH 45419', buyer: 'Nora Castellano', seller: 'Walter and Irene Boyd', price: '289500', closingDate: '2027-01-22', contractAddedAt: new Date().toISOString() });
    const file = created.location!;
    assert.equal((await post(`${file}/commitment`, { sample: '1' })).status, 303);
    const { address } = taxTask((await get(file)).body);
    assert.match(address, /^\/files\/\d+\/tasks\/\d+$/);
    assert.match((await get(`${file}/settlement`)).body, /<td colspan="2" class="waiting">Waiting on the tax bill<\/td>/, 'before a bill the tax line waits on it');

    assert.deepEqual([(await post(`${address}/tax-bill`, { bill: pdf('cedar-township') })).location], [file]);
    const missing = taxTask((await get(file)).body);
    assert.deepEqual(missing.fields, { amount: { value: '3216.88', source: 'Total Annual Tax: $3,216.88' }, year: { value: '2027', source: 'Tax Year: 2027' }, paid: { value: '', source: '' } });
    assert.deepEqual(missing.notices, ['We could not find the paid status on this bill. Enter it below.']);
    assert.equal((await post(`${address}/tax-bill/confirm`, { amount: '3216.88', year: '2027', paid: '' })).status, 303);
    assert.deepEqual(taxTask((await get(file)).body).recorded, [], 'a bill with no paid status chosen is not confirmed');

    assert.equal((await post(`${address}/tax-bill`, { bill: new TextEncoder().encode('not a pdf') })).location, `${file}?problem=unreadable-tax-bill`);
    assert.match((await get(`${file}?problem=unreadable-tax-bill`)).body, /We could not read this file as a PDF, so no tax bill was read\. Choose the tax bill PDF\./);

    assert.equal((await post(`${address}/tax-bill`, { sample: '1' })).status, 303);
    assert.deepEqual(taxTask((await get(file)).body).fields, { amount: { value: '4380', source: 'Total Annual Tax: $4,380.00' }, year: { value: '2027', source: 'Tax Year: 2027' }, paid: { value: 'unpaid', source: 'Payment Status: Unpaid' } });
    assert.equal((await post(`${address}/tax-bill/confirm`, { amount: '4380', year: '2027', paid: 'paid' })).status, 303);
    assert.deepEqual(taxTask((await get(file)).body).recorded, ['Annual tax: $4,380.00', 'Tax year: 2027', 'Paid status: Paid (corrected)']);

    const draft = (await get(`${file}/settlement`)).body;
    assert.doesNotMatch(draft, /Waiting on the tax bill/);
    // Paid for all of 2027, the seller is owed Jan 22 – Dec 31: 344 of 365 days of $4,380.00 is $4,128.00.
    assert.match(draft, /<tr><td><span>Property tax, closing to Dec 31<\/span><span class="source">Tax bill: “Total Annual Tax: \$4,380.00”, “Payment Status: Unpaid” \(corrected by a person to paid\)<\/span><\/td><td>\$4,128.00<\/td><td>\$4,128.00<\/td><\/tr>/);
  } finally {
    process.kill(-served.pid!);
  }
});

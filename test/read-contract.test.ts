import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import { pdfText } from '../src/read/pdf.ts';
import { readContract } from '../src/read/contract.ts';

const sample = (name: string) => new URL(`../data/samples/contract/${name}`, import.meta.url);
const expected = (name: string) => JSON.parse(readFileSync(sample(`${name}.expected.json`), 'utf8'));
const decode = (text: string) => text.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));

/** The confirm form as a browser would post it: every named input and its value, in page order. */
const inputs = (page: string): [string, string][] => [...page.matchAll(/<input[^>]* name="([^"]+)"[^>]* value="([^"]*)"/g)].map(match => [match[1]!, decode(match[2]!)]);

/** What the confirm form shows, in the shape of an expected.json. */
const shown = (page: string) => {
  const fields = inputs(page);
  const one = (name: string) => fields.find(field => field[0] === name)![1] || null;
  const all = (name: string) => fields.filter(field => field[0] === name).map(field => field[1]);
  const deadlines = all('deadline');
  return {
    property: one('property'), buyer: one('buyer'), seller: one('seller'),
    price: one('price') === null ? null : Number(one('price')),
    closingDate: one('closingDate'),
    earnestMoney: one('earnestMoney') === null ? null : Number(one('earnestMoney')),
    contingencies: all('contingency').map((name, index) => ({ name, deadline: deadlines[index] || null })).filter(contingency => contingency.name),
  };
};

/** Runs the check against the app started the way a closer's server starts it. */
const withApp = async (check: (app: { get: (path: string) => Promise<{ status: number; body: string }>; post: (path: string, body: FormData | URLSearchParams) => Promise<Response>; upload: (bytes: Uint8Array, name: string) => Promise<{ status: number; body: string }> }) => Promise<void>) => {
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
  const post = (path: string, body: FormData | URLSearchParams) => fetch(origin + path, { method: 'POST', body, redirect: 'manual' });
  const upload = async (bytes: Uint8Array, name: string) => {
    const form = new FormData();
    form.set('contract', new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), name);
    const response = await post('/files/new', form);
    return { status: response.status, body: await response.text() };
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

test('unit:read-contract — every field read from each sample contract equals its expected.json value and quotes the contract, within 10 seconds', async () => {
  for (const name of ['linden-avenue', 'harbor-court', 'missing-fields']) {
    const started = performance.now();
    const text = await pdfText(readFileSync(sample(`${name}.pdf`)));
    const contract = await readContract(text);
    const seconds = (performance.now() - started) / 1000;
    console.log(`Reading ${name}.pdf took ${seconds.toFixed(2)} s`);
    assert.ok(seconds <= 10, `${name}: reading took ${seconds.toFixed(2)} s, over the 10 s limit`);
    const { contingencies, ...fields } = contract;
    assert.deepEqual({
      ...Object.fromEntries(Object.entries(fields).map(([field, read]) => [field, read.value])),
      contingencies: contingencies.map(read => read.value),
    }, expected(name), name);

    const flat = text.replace(/\s+/g, ' ');
    for (const [field, read] of [...Object.entries(fields), ...contingencies.map(read => [read.value!.name, read] as const)]) {
      if (read.value === null) assert.equal(read.source, '', `${name}: an unread ${field} quotes nothing`);
      else assert.ok(read.source.length > 0 && flat.includes(read.source), `${name}: ${field} quotes the contract verbatim, got ${JSON.stringify(read.source)}`);
    }
  }
  const wordings = ['linden-avenue', 'harbor-court'].map(name => expected(name));
  for (const field of Object.keys(wordings[0])) assert.ok(wordings.every(wording => wording[field] !== null), `both differently-worded samples state ${field}`);
});

test('unit:read-contract — an uploaded contract PDF fills the same confirm form as the sample button, and only confirming creates the file', async () => {
  await withApp(async ({ get, post, upload }) => {
    const start = await get('/files/new');
    assert.equal(start.status, 200);
    assert.match(start.body, /<form method="post" enctype="multipart\/form-data">/);
    assert.match(start.body, /<input[^>]* type="file"[^>]* name="contract"/);

    const useSample = new FormData();
    useSample.set('sample', '1');
    const fromSample = await post('/files/new', useSample);
    const fromUpload = await upload(readFileSync(sample('linden-avenue.pdf')), 'contract.pdf');
    assert.equal(fromUpload.status, 200);
    const unstamped = (page: string) => page.replace(/name="contractAddedAt" value="[^"]*"/, '');
    assert.equal(unstamped(fromUpload.body), unstamped(await fromSample.text()), 'uploading the sample PDF gives the page the sample button gives');
    assert.deepEqual(shown(fromUpload.body), expected('linden-avenue'));

    const beforeUpload = Date.now();
    const other = await upload(readFileSync(sample('harbor-court.pdf')), 'harbor.pdf');
    const addedAt = Date.parse(inputs(other.body).find(field => field[0] === 'contractAddedAt')![1]);
    assert.ok(addedAt >= beforeUpload && addedAt <= Date.now(), 'the form carries when the contract was added');
    assert.deepEqual(shown(other.body), expected('harbor-court'));
    for (const quote of ['“The total purchase price is $447,000”', '“Buyer will deposit $10,000 as earnest money”', '(b) Loan approval. Buyer has until 01/08/2027 to obtain written loan approval from a lender of Buyer&#39;s choice.']) assert.ok(other.body.includes(quote), `the form quotes ${quote}`);

    const listBefore = (await get('/')).body;
    assert.ok(!listBefore.includes('Harbor Court'), 'reading a contract creates no file');
    assert.equal(listBefore.match(/href="\/files\/\d+"/g)?.length, 10);

    const corrected = new URLSearchParams(inputs(other.body).map(([name, value]) => [name, name === 'buyer' ? 'Samuel Okafor & Grace Okafor-Bell' : name === 'price' ? '449500' : value]));
    await new Promise(resolve => setTimeout(resolve, 2100));
    const confirmed = await post('/files', corrected);
    const sinceAdded = Math.floor((Date.now() - addedAt) / 1000);
    assert.equal(confirmed.status, 303);
    const location = confirmed.headers.get('location')!;
    assert.match(location, /^\/files\/\d+$/);
    const page = await get(location);
    assert.equal(page.status, 200);
    for (const text of ['902 Harbor Court, Unit 12, Sarasota, FL 34236', 'Samuel Okafor &#38; Grace Okafor-Bell', 'Coastal Pines Development LLC', '$449,500', 'Feb 12, 2027', '$10,000', 'Inspection — due Dec 4, 2026', 'Loan approval — due Jan 8, 2027', 'Sale of Buyer&#39;s current home — due Jan 15, 2027', '<li class="current">Opened — now</li>']) assert.ok(page.body.includes(text), `the file page shows ${text}`);
    assert.ok(!page.body.includes('$447,000'), 'the corrected price replaced the read one');
    const took = /<p>Created from contract in (\d+) min (\d+) s<\/p>/.exec(page.body);
    assert.ok(took, 'the file page shows the time from contract to confirmed file');
    const shownSeconds = Number(took[1]) * 60 + Number(took[2]);
    assert.ok(shownSeconds >= 2 && shownSeconds <= sinceAdded, `the time shown runs from the upload to the confirm, got ${took[0]}`);
    assert.ok(!(await get('/files/1001')).body.includes('Created from contract'), 'a file not created from a contract shows no such time');

    const listAfter = (await get('/')).body;
    assert.equal(listAfter.match(/href="\/files\/\d+"/g)?.length, 11);
    assert.match(listAfter, new RegExp(`href="${location}">902 Harbor Court, Unit 12, Sarasota, FL 34236</a><span>Closes Feb 12, 2027 · Opened</span>`));

    const incomplete = new URLSearchParams(corrected);
    incomplete.set('closingDate', '');
    const refused = await post('/files', incomplete);
    assert.equal(refused.status, 303);
    assert.equal(refused.headers.get('location'), '/files/new', 'a confirm without a closing date goes back to the start');
    assert.equal((await get('/')).body.match(/href="\/files\/\d+"/g)?.length, 11, 'and creates nothing');

    const unstampedConfirm = new URLSearchParams(corrected);
    unstampedConfirm.delete('contractAddedAt');
    const unstampedRefused = await post('/files', unstampedConfirm);
    assert.equal(unstampedRefused.headers.get('location'), '/files/new', 'a confirm without the time the contract was added goes back to the start');
    assert.equal((await get('/')).body.match(/href="\/files\/\d+"/g)?.length, 11, 'and creates nothing');
  });
});

test('unit:read-contract — an unreadable file or a missing field leaves the form up, says what could not be read and leaves it empty', async () => {
  await withApp(async ({ get, upload }) => {
    for (const [what, bytes] of [['a text file', new TextEncoder().encode('This is a letter, not a PDF.')], ['an empty file', new Uint8Array()], ['a cut-off PDF', readFileSync(sample('linden-avenue.pdf')).subarray(0, 300)]] as const) {
      const page = await upload(bytes, 'contract.pdf');
      assert.equal(page.status, 200, `${what} does not fail the page`);
      assert.ok(page.body.includes('We could not read this file as a contract PDF. Type the details below'), `${what}: the form says the file could not be read`);
      const fields = inputs(page.body);
      assert.deepEqual(fields.map(field => field[0]), ['contractAddedAt', 'property', 'buyer', 'seller', 'price', 'closingDate', 'earnestMoney', 'contingency', 'deadline'], `${what}: every field is there to type`);
      assert.ok(fields.slice(1).every(field => field[1] === ''), `${what}: every field is empty`);
      assert.ok(!page.body.includes('From the contract'), `${what}: nothing is quoted`);
    }

    const partial = await upload(readFileSync(sample('missing-fields.pdf')), 'contract.pdf');
    assert.equal(partial.status, 200);
    assert.ok(partial.body.includes('We could not find the closing date, the earnest money and the Probate deadline in this contract. Type them below.'));
    assert.deepEqual(shown(partial.body), expected('missing-fields'));
    assert.deepEqual(inputs(partial.body).filter(field => field[1] === '').map(field => field[0]), ['closingDate', 'earnestMoney', 'deadline']);
    assert.equal(partial.body.match(/From the contract/g)?.length, 6, 'only the fields that were read are quoted');

    const complete = await upload(readFileSync(sample('linden-avenue.pdf')), 'contract.pdf');
    assert.ok(!complete.body.includes('We could not'), 'a fully read contract reports nothing missing');
    assert.equal((await get('/')).body.match(/href="\/files\/\d+"/g)?.length, 10, 'no upload created a file');
  });
});

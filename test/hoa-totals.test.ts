import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import { hoaTotals, type EstoppelRecord } from '../src/tasks.ts';

const decode = (text: string) => text.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
const pdf = (name: string) => readFileSync(new URL(`../data/samples/estoppel/${name}.pdf`, import.meta.url));

/** A record as the HOA task stores it once confirmed (or only read, when `confirmed` is false). */
const record = (association: string, dues: number, duesEvery: 'month' | 'quarter' | 'year', specialAssessment: number, transferFee: number, confirmed = true): EstoppelRecord => {
  const read = (value: unknown) => ({ value, source: '' }) as never;
  const values = { association, dues, duesEvery, specialAssessment, transferFee, goodThrough: '2027-02-26' };
  return { read: { association: read(association), dues: read(dues), duesEvery: read(duesEvery), specialAssessment: read(specialAssessment), transferFee: read(transferFee), goodThrough: read('2027-02-26') }, ...(confirmed && { confirmed: { ...values, corrected: [] } }) };
};

test('unit:hoa-totals — sums confirmed records across associations, converting quarterly and annual dues to a month, and leaves out records not yet confirmed', () => {
  const sub = record('Maple', 285, 'month', 4200, 350);
  const master = record('Olentangy', 450, 'quarter', 0, 200);
  const condo = record('Harbor', 1140, 'year', 0, 150);

  assert.equal(hoaTotals([sub]), undefined, 'one record has no total');
  assert.equal(hoaTotals([]), undefined);
  assert.equal(hoaTotals([sub, record('Harbor', 1140, 'year', 0, 150, false)]), undefined, 'one confirmed record has no total');

  assert.deepEqual(hoaTotals([sub, master]), {
    count: 2, dues: 435, specialAssessments: 4200, transferFees: 550,
    converted: [{ association: 'Olentangy', dues: 450, every: 'quarter', monthly: 150 }], unconfirmed: [],
  }, 'quarterly dues are a third a month');
  assert.deepEqual(hoaTotals([master, condo, sub]), {
    count: 3, dues: 530, specialAssessments: 4200, transferFees: 700,
    converted: [{ association: 'Olentangy', dues: 450, every: 'quarter', monthly: 150 }, { association: 'Harbor', dues: 1140, every: 'year', monthly: 95 }], unconfirmed: [],
  }, 'annual dues are a twelfth a month');
  assert.equal(hoaTotals([record('A', 100, 'quarter', 0, 0), record('B', 100, 'year', 0, 0)])!.dues, 41.67, 'converted dues are rounded to the cent');

  const waiting = record('Harbor', 1140, 'year', 0, 150, false);
  assert.deepEqual(hoaTotals([sub, waiting, master]), {
    count: 2, dues: 435, specialAssessments: 4200, transferFees: 550,
    converted: [{ association: 'Olentangy', dues: 450, every: 'quarter', monthly: 150 }], unconfirmed: ['Harbor'],
  }, 'a record not yet confirmed is left out and named');
});

/** Runs the check against the app started the way a closer's server starts it. */
const withApp = async (check: (app: { get: (path: string) => Promise<string>; post: (path: string, body: FormData) => Promise<number> }) => Promise<void>) => {
  const port = await new Promise<number>(resolve => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
  const served = spawn('npm start', { cwd: new URL('..', import.meta.url), shell: true, detached: true, stdio: 'ignore', env: { ...process.env, PORT: String(port) } });
  const origin = `http://127.0.0.1:${port}`;
  const get = async (path: string) => decode(await (await fetch(origin + path)).text());
  const post = async (path: string, body: FormData) => (await fetch(origin + path, { method: 'POST', body, redirect: 'manual' })).status;
  try {
    let home = null;
    for (let tries = 0; !home && tries < 100; tries++) home = await get('/').catch(() => new Promise<null>(resolve => setTimeout(resolve, 100, null)));
    assert.ok(home, 'the server answers');
    await check({ get, post });
  } finally {
    process.kill(-served.pid!);
  }
};
const form = (fields: Record<string, string | Uint8Array>) => {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    if (typeof value === 'string') body.set(name, value);
    else body.set(name, new Blob([value as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), 'estoppel.pdf');
  }
  return body;
};
/** Each estoppel record on the page, in page order: its name, its role line, and its confirm address. */
const records = (page: string) => [...page.matchAll(/<section class="estoppel">([\s\S]*?)<\/section>/g)].map(([, part]) => ({
  name: part!.match(/<h3>(.*?)<\/h3>/)?.[1], role: part!.match(/<p class="role">(.*?)<\/p>/)?.[1], confirm: part!.match(/action="([^"]*\/confirm)"/)?.[1],
  buttons: [...part!.matchAll(/<button[^>]*aria-label="([^"]*)"/g)].map(found => found[1]),
}));
const totals = (page: string) => page.match(/<p class="totals">(.*?)<\/p>/)?.[1];

test('unit:hoa-totals — on the HOA task each record is labelled master or sub-association, the master is listed first, and two confirmed records give one line of totals', async () => {
  await withApp(async ({ get, post }) => {
    assert.equal(await post('/files/1004/commitment', form({ sample: '1' })), 303);
    const hoa = (await get('/files/1004')).match(/action="(\/files\/1004\/tasks\/\d+\/estoppel)"/)![1]!;
    assert.equal(await post(hoa, form({ sample: 'sub' })), 303);
    assert.equal(await post(hoa, form({ sample: 'master' })), 303);
    let page = await get('/files/1004');
    let [master, sub] = records(page);
    assert.equal(master!.name, 'Olentangy Ridge Master Association', 'the master is listed first though added second');
    assert.equal(master!.role, 'Master association', 'the estoppel says it is the master association');
    assert.deepEqual(master!.buttons, ['Confirm estoppel: Olentangy Ridge Master Association']);
    assert.equal(sub!.name, 'Maple Street Commons Homeowners Association, Inc.');
    assert.equal(sub!.role, undefined, 'the estoppel does not say, so the closer chooses');
    assert.deepEqual(sub!.buttons, ['Confirm as sub-association: Maple Street Commons Homeowners Association, Inc.', 'Confirm as master association: Maple Street Commons Homeowners Association, Inc.']);
    assert.equal(totals(page), undefined, 'nothing confirmed, no totals');

    const values = { association: 'Maple Street Commons Homeowners Association, Inc.', dues: '285', duesEvery: 'month', specialAssessment: '4200', transferFee: '350', goodThrough: '2027-01-13' };
    assert.equal(await post(sub!.confirm!, form(values)), 303);
    assert.ok(records(await get('/files/1004'))[1]!.confirm, 'a record whose role is not known is not confirmed without one');
    assert.equal(await post(sub!.confirm!, form({ ...values, role: 'sub' })), 303);
    page = await get('/files/1004');
    [master, sub] = records(page);
    assert.equal(sub!.role, 'Sub-association', 'the role the closer chose');
    assert.equal(sub!.confirm, undefined);
    assert.equal(totals(page), undefined, 'one confirmed record, no totals');

    assert.equal(await post(hoa, form({ estoppel: pdf('harbor-view-condo') })), 303);
    assert.equal(await post(master!.confirm!, form({ association: 'Olentangy Ridge Master Association', dues: '450', duesEvery: 'quarter', specialAssessment: '0', transferFee: '200', goodThrough: '2027-01-29' })), 303);
    page = await get('/files/1004');
    assert.deepEqual(records(page).map(each => [each.name, each.role]), [['Olentangy Ridge Master Association', 'Master association'], ['Maple Street Commons Homeowners Association, Inc.', 'Sub-association'], ['Harbor View Condominium Association, Inc.', undefined]]);
    assert.equal(totals(page), 'Across 2 associations: $435.00 a month in regular dues, $4,200.00 in special assessments and $550.00 in transfer fees. $450.00 a quarter is counted as $150.00 a month. Harbor View Condominium Association, Inc. is not counted until it is confirmed.');
    assert.equal(page.match(/class="totals"/g)?.length, 1, 'one line');

    const harbor = records(page)[2]!;
    assert.equal(await post(harbor.confirm!, form({ association: 'Harbor View Condominium Association, Inc.', dues: '1140', duesEvery: 'year', specialAssessment: '0', transferFee: '150', goodThrough: '2027-02-26', role: 'master' })), 303);
    page = await get('/files/1004');
    assert.deepEqual(records(page).map(each => each.role), ['Master association', 'Master association', 'Sub-association'], 'masters first, in the order added');
    assert.equal(totals(page), 'Across 3 associations: $530.00 a month in regular dues, $4,200.00 in special assessments and $700.00 in transfer fees. $450.00 a quarter is counted as $150.00 a month and $1,140.00 a year as $95.00 a month.');
  });
});

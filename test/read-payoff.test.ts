import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import { pdfText } from '../src/read/pdf.ts';
import { payoffMatch, readPayoff } from '../src/read/payoff.ts';

const sample = (name: string) => new URL(`../data/samples/payoff/${name}`, import.meta.url);
const pdf = (name: string) => readFileSync(sample(`${name}.pdf`));
type Values = { amount: number | null; goodThrough: string | null; perDiem: number | null; loanNumber: string | null; borrower: string | null; lines: { label: string; amount: number }[] };
const expected = (name: string): Values => JSON.parse(readFileSync(sample(`${name}.expected.json`), 'utf8'));
const decode = (text: string) => text.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
const payoffTitle = 'The seller&#39;s old mortgage must be paid off at closing';
const matched = 'This letter matches the file: the borrower is the seller and it names First Federal Savings Bank of Ohio, the lender in the mortgage requirement.';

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

/** A new file closing on the given day, sold by the borrower on the first sample letter unless another seller is given, with the sample commitment's tasks: the file's address and its payoff task's address. */
const fileClosing = async (post: (path: string, fields?: Record<string, string | Uint8Array>) => Promise<Answer>, get: (path: string) => Promise<Answer>, closingDate: string, seller = 'Harold and June Pruitt') => {
  const created = await post('/files', { property: '418 Maple Street, Columbus, OH 43215', buyer: 'Dana Whitfield', seller, price: '425000', closingDate, contractAddedAt: new Date().toISOString() });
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
    notices: [...item.matchAll(/<p class="notice">(.*?)<\/p>/g)].map(match => decode(match[1]!)),
    /** Each confirmed value's line: what it says, whether a person corrected it, and the letter text beside it. */
    recorded: [...item.matchAll(/<div class="read"><b>(.*?)<\/b>(.*?)<\/div>/g)].map(match => ({ says: decode(match[1]!), corrected: match[2]!.includes('Corrected by a person'), source: decode(match[2]!.match(/“(.*?)”/)?.[1] ?? '') })),
    /** The expiry warning. */
    warning: decode(item.match(/<p class="problem">(This payoff expires.*?)<\/p>/)?.[1] ?? ''),
    /** The loan number and borrower lines, each with the letter text beside it. */
    identity: [...item.matchAll(/<div class="loan-line"><b>(.*?)<\/b><span>(.*?)<\/span><\/div>/g)].map(match => ({ says: decode(match[1]!), source: decode(match[2]!) })),
    /** The one line saying whether the letter matches the file, and whether it is a warning. */
    check: [...item.matchAll(/<p class="(problem|loan-match)">(This letter.*?)<\/p>/g)].map(match => ({ says: decode(match[2]!), warning: match[1] === 'problem' })),
  };
};
const fact = (page: string, name: string) => decode(page.match(new RegExp(`<dt>${name}</dt><dd>(.*?)</dd>`))?.[1] ?? '');
/** Every warning on the file page: the expiry is said once, on the payoff task. */
const warnings = (page: string) => [...page.matchAll(/<p class="problem">(.*?)<\/p>/g)].map(match => decode(match[1]!));

const values = (letter: ReturnType<typeof readPayoff>): Values => ({ amount: letter.amount.value, goodThrough: letter.goodThrough.value, perDiem: letter.perDiem.value, loanNumber: letter.loanNumber.value, borrower: letter.borrower.value, lines: letter.lines.map(({ label, amount }) => ({ label, amount })) });
const cents = (amount: number) => Math.round(amount * 100);
/** The itemized lines and the one sum line on a payoff task. */
const itemized = (item: string) => ({
  lines: [...item.matchAll(/<div class="payoff-line"><b>(.*?)<\/b><span>From the letter: “(.*?)”<\/span><\/div>/g)].map(match => ({ says: decode(match[1]!), source: decode(match[2]!) })),
  sum: [...item.matchAll(/<p class="(problem|loan-match)">(The lines add up.*?)<\/p>/g)].map(match => ({ says: decode(match[2]!), warning: match[1] === 'problem' })),
});

test('unit:read-payoff — amount, good-through date, per diem, loan number and borrower of three differently-worded sample letters equal the checked-in values, each with the letter text it came from', async () => {
  const sources: Record<string, string[]> = {
    'first-federal': ['Total Payoff Amount: $187,436.52', 'Good Through Date: January 15, 2027', 'Per Diem Interest: $41.37', 'Loan Number: 0048-221976', 'Borrower: Harold Pruitt and June Pruitt'],
    suncoast: ['total amount required to pay this loan in full is $96,210.08', 'This figure is valid through 01/29/2027', 'After that date, interest accrues at $18.94 per day', 'Loan 77-310045', 'Re: Loan 77-310045, Bayside Holdings LLC'],
    ridgeline: ['Amount due to satisfy the mortgage ................... $254,880.00', 'Funds must be received on or before February 3, 2027', 'Daily interest (add for each day after): $52.10', 'Account: 5500917342', 'Customer: Coastal Pines Development LLC'],
  };
  const lineSources: Record<string, string[]> = {
    'first-federal': ['Unpaid Principal Balance: $185,902.11', 'Interest Due: $1,241.10', 'Escrow Advance: $218.31', 'Recording Fee: $75.00'],
    suncoast: ['principal balance is $95,118.40', 'accrued interest is $1,016.68', 'includes a $75.00 release fee'],
    ridgeline: ['Principal ............................................ $251,300.00', 'Interest to February 3, 2027 ......................... $3,405.00', 'Fees and costs ....................................... $175.00'],
  };
  for (const name of Object.keys(sources)) {
    const text = await pdfText(pdf(name));
    const letter = readPayoff(text);
    const want = expected(name);
    assert.ok(Object.values(want).every(value => value !== null), `${name} expects all five values`);
    assert.deepEqual(values(letter), want, name);
    assert.deepEqual([letter.amount.source, letter.goodThrough.source, letter.perDiem.source, letter.loanNumber.source, letter.borrower.source], sources[name], `${name}: each value quotes the letter`);
    assert.deepEqual(letter.lines.map(line => line.source), lineSources[name], `${name}: each itemized line quotes the letter`);
    assert.equal(letter.lines.reduce((sum, line) => sum + cents(line.amount), 0), cents(letter.amount.value!), `${name}: the lines add up to the total, to the cent`);
    const flat = text.replace(/\s+/g, ' ');
    for (const read of [letter.amount, letter.goodThrough, letter.perDiem, letter.loanNumber, letter.borrower, ...letter.lines]) assert.ok(flat.includes(read.source), `${name}: ${JSON.stringify(read.source)} is the letter's own text`);
  }
});

test('unit:read-payoff — a letter missing a value leaves that field empty instead of guessing', async () => {
  const letter = readPayoff(await pdfText(pdf('missing-per-diem')));
  assert.deepEqual(values(letter), expected('missing-per-diem'));
  assert.deepEqual([letter.loanNumber.source, letter.borrower.source], ['Loan: 31-008821', 'Borrower: Estate of Lucille Tran']);
  assert.deepEqual(letter.perDiem, { value: null, source: '' });
  assert.equal(letter.amount.source, 'Payoff Amount: $62,044.90', 'the principal balance is not taken for the payoff amount');
  assert.deepEqual(letter.lines.map(line => line.source), ['Principal Balance: $61,480.25', 'Interest to January 8, 2027: $514.65']);
  assert.equal(cents(letter.amount.value!) - letter.lines.reduce((sum, line) => sum + cents(line.amount), 0), 5000, 'this sample\'s lines come to $50.00 less than its total');

  const empty = { value: null, source: '' };
  const none = { amount: empty, goodThrough: empty, perDiem: empty, loanNumber: empty, borrower: empty, lines: [] };
  assert.deepEqual(readPayoff('Principal Balance: $61,480.25\nStatement Date: December 15, 2026\nLate charge: $58.20\nPay this loan in full by wire.\nSeller: Walter Boyd'), { ...none, lines: [{ label: 'Principal Balance', amount: 61480.25, source: 'Principal Balance: $61,480.25' }] }, 'other amounts, dates and names in a letter are not taken for the five values; the principal is an itemized line');
  assert.deepEqual(readPayoff('Principal Balance: $61,480.25\nPer Diem Interest: $41.37\nDaily interest (add for each day after): $52.10\nTotal Payoff Amount: $61,480.25\nA late charge of $58.20 applies if the January payment is not received.').lines.map(line => line.source), ['Principal Balance: $61,480.25'], 'the per diem, the daily interest, the total and a conditional late charge are not itemized lines');
  assert.deepEqual(readPayoff(''), none);
  for (const other of ['contract/linden-avenue', 'contract/harbor-court', 'commitment/maple-street', 'commitment/harbor-view']) assert.deepEqual(readPayoff(await pdfText(readFileSync(new URL(`../data/samples/${other}.pdf`, import.meta.url)))), none, `${other} is not a payoff letter: its prices, dates, loans and names are not taken`);

  // A real letter with its loan and borrower lines gone leaves both empty and still reads the rest.
  const bare = readPayoff((await pdfText(pdf('first-federal'))).replace(/^(Loan Number|Borrower):.*$/gm, ''));
  assert.deepEqual([bare.loanNumber, bare.borrower], [empty, empty]);
  assert.equal(bare.amount.value, 187436.52);
  assert.equal(bare.lines.length, 4);

  // The payoff statement checked in as a document with no Schedule B-I is a fourth wording, with its total and per-day amount on neighbouring lines.
  assert.deepEqual(readPayoff(await pdfText(readFileSync(new URL('../data/samples/commitment/no-requirements.pdf', import.meta.url)))), {
    amount: { value: 142267.12, source: 'Total amount to pay this loan in full, good through January 29, 2027: $142,267.12' },
    goodThrough: { value: '2027-01-29', source: 'good through January 29, 2027' },
    perDiem: { value: 18.07, source: 'Each day after that date adds $18.07 in interest' },
    loanNumber: { value: '4400-118-2207', source: 'Loan Number: 4400-118-2207' },
    borrower: { value: 'Bayside Holdings LLC', source: 'Borrower: Bayside Holdings LLC' },
    lines: [
      { label: 'Unpaid principal balance', amount: 141206.18, source: '1. Unpaid principal balance: $141,206.18' },
      { label: 'Interest through January 29, 2027', amount: 1012.44, source: '2. Interest through January 29, 2027: $1,012.44' },
      { label: 'Recording and release fee', amount: 48.5, source: '3. Recording and release fee: $48.50' },
    ],
  });
});

test('unit:read-payoff — the match rule: the borrower is the seller when names differ only in case, punctuation, middle initials or order; the lender and any loan number must be the mortgage requirement\'s; a mismatch is said once', async () => {
  const text = await pdfText(pdf('first-federal'));
  const letter = readPayoff(text);
  const requirement = 'Payment in full and release of the Mortgage from Harold Pruitt and June Pruitt to First Federal Savings Bank of Ohio, dated June 14, 2015, in the original amount of $280,000.00.';
  for (const seller of ['Harold Pruitt and June Pruitt', 'HAROLD PRUITT and june pruitt', 'Harold and June Pruitt', 'June Pruitt and Harold Pruitt', 'Pruitt, Harold J. and June', 'Harold J. Pruitt & June M. Pruitt']) {
    assert.deepEqual(payoffMatch(letter, text, seller, requirement), { matches: true, says: matched }, `${seller} is the borrower`);
  }
  // The revised commitment words the lender without a comma before the date.
  assert.deepEqual(payoffMatch(letter, text, 'Harold and June Pruitt', 'Payment in full and release of the Mortgage from Harold Pruitt and June Pruitt to First Federal Savings Bank of Ohio dated June 14, 2015 in the original amount of $280,000.00;'), { matches: true, says: matched });

  const boyd = 'This letter is for borrower Harold Pruitt and June Pruitt, but the seller is Walter and Irene Boyd. Check it is the right loan.';
  assert.deepEqual(payoffMatch(letter, text, 'Walter and Irene Boyd', requirement), { matches: false, says: boyd });
  for (const seller of ['Harold Pruitt', 'Harold Pruit and June Pruitt', 'Harold and June Pruitt and Walter Boyd']) assert.equal(payoffMatch(letter, text, seller, requirement)?.matches, false, `${seller} is not the borrower`);
  assert.deepEqual(payoffMatch(letter, text, 'Harold and June Pruitt', requirement.replace('First Federal Savings Bank of Ohio', 'Buckeye Home Lending')), { matches: false, says: 'This letter does not name Buckeye Home Lending, the lender in the mortgage requirement. Check it is the right loan.' });

  // A loan number in the requirement is compared too, ignoring dashes and spaces.
  const numbered = (number: string) => requirement.replace(', dated', `, Loan No. ${number}, dated`);
  assert.deepEqual(payoffMatch(letter, text, 'Harold and June Pruitt', numbered('0048 221976')), { matches: true, says: 'This letter matches the file: the borrower is the seller, it names First Federal Savings Bank of Ohio, the lender in the mortgage requirement, and the loan number is the one in the mortgage requirement.' });
  assert.deepEqual(payoffMatch(letter, text, 'Walter and Irene Boyd', numbered('0048-999999')), { matches: false, says: 'This letter is for borrower Harold Pruitt and June Pruitt, but the seller is Walter and Irene Boyd. This letter is for loan 0048-221976, but the mortgage requirement names loan 0048-999999. Check it is the right loan.' });

  // The harbor-view commitment names its lender "in favor of", and the suncoast letter is for its seller.
  const suncoastText = await pdfText(pdf('suncoast'));
  assert.deepEqual(payoffMatch(readPayoff(suncoastText), suncoastText, 'Bayside Holdings, LLC', 'Obtain and record a satisfaction of the Mortgage executed by Bayside Holdings LLC in favor of Suncoast Commercial Bank, recorded in Official Records Book 24815, Page 1107, Public Records of Hillsborough County, Florida.'), { matches: true, says: 'This letter matches the file: the borrower is the seller and it names Suncoast Commercial Bank, the lender in the mortgage requirement.' });

  // A letter with no borrower is not compared with the seller; with no lender named either, nothing is said.
  const bareText = text.replace(/^Borrower:.*$/m, '');
  const bare = readPayoff(bareText);
  assert.deepEqual(payoffMatch(bare, bareText, 'Walter and Irene Boyd', requirement), { matches: true, says: 'This letter matches the file: it names First Federal Savings Bank of Ohio, the lender in the mortgage requirement.' });
  assert.equal(payoffMatch(bare, bareText, 'Walter and Irene Boyd', 'Payment in full and release of the Mortgage.'), undefined);
});

test('unit:read-payoff — a letter for another borrower than the file\'s seller is said once on the file page, beside the loan number and borrower it read', async () => {
  await withApp(async ({ get, post }) => {
    const { file, task } = await fileClosing(post, get, '2027-01-22', 'Walter and Irene Boyd');
    assert.equal((await post(`${task}/payoff`, { sample: '1' })).status, 303);
    const page = (await get(file)).body;
    const shown = payoffTask(page);
    assert.deepEqual(shown.identity.map(line => line.says), ['Loan number: 0048-221976', 'Borrower: Harold Pruitt and June Pruitt']);
    const mismatch = 'This letter is for borrower Harold Pruitt and June Pruitt, but the seller is Walter and Irene Boyd. Check it is the right loan.';
    assert.deepEqual(shown.check, [{ says: mismatch, warning: true }]);
    assert.deepEqual(warnings(page), [mismatch], 'the file page says it once, on the task');
    assert.ok(shown.fields.amount, 'the closer can still check and confirm the amount');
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
    assert.deepEqual(read.notices, []);
    const lines = [
      { says: 'Unpaid Principal Balance: $185,902.11', source: 'Unpaid Principal Balance: $185,902.11' },
      { says: 'Interest Due: $1,241.10', source: 'Interest Due: $1,241.10' },
      { says: 'Escrow Advance: $218.31', source: 'Escrow Advance: $218.31' },
      { says: 'Recording Fee: $75.00', source: 'Recording Fee: $75.00' },
    ];
    const addsUp = [{ says: 'The lines add up to the total.', warning: false }];
    assert.deepEqual(itemized(read.item), { lines, sum: addsUp }, 'the itemized lines sit beside their letter text with one line saying they add up');
    assert.ok(read.item.indexOf('name="amount"') < read.item.indexOf('payoff-line') && read.item.indexOf('payoff-line') < read.item.indexOf('name="goodThrough"'), 'the lines and their sum sit under the total');
    const identity = [
      { says: 'Loan number: 0048-221976', source: 'From the letter: “Loan Number: 0048-221976”' },
      { says: 'Borrower: Harold Pruitt and June Pruitt', source: 'From the letter: “Borrower: Harold Pruitt and June Pruitt”' },
    ];
    assert.deepEqual(read.identity, identity, 'the loan number and borrower sit beside the letter text');
    assert.deepEqual(read.check, [{ says: matched, warning: false }], 'one line says the letter matches the file');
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
    assert.deepEqual(itemized(recorded.item), { lines, sum: addsUp }, 'the lines and their sum stay once confirmed');
    assert.ok(recorded.item.indexOf('Payoff amount: ') < recorded.item.indexOf('payoff-line') && recorded.item.indexOf('payoff-line') < recorded.item.indexOf('Good through: '), 'under the recorded total');
    assert.deepEqual(recorded.identity, identity, 'the loan number and borrower stay once confirmed');
    assert.deepEqual(recorded.check, [{ says: matched, warning: false }]);
    assert.equal(fact(page, 'Payoff'), '$187,436.52 good through Jan 15, 2027, then $42.50 a day');
    const warning = 'This payoff expires 7 days before closing. Those 7 days add $297.50 at $42.50 a day. Ask the lender for a new payoff letter.';
    assert.equal(recorded.warning, warning);
    assert.deepEqual(warnings(page), [warning], 'the file page says it once, on the task');

    // A new letter replaces the recorded one: the closer checks it again.
    assert.equal((await post(`${task}/payoff`, { letter: pdf('suncoast') })).status, 303);
    const replaced = (await get(file)).body;
    assert.deepEqual(payoffTask(replaced).fields.amount, { value: '96210.08', source: 'total amount required to pay this loan in full is $96,210.08' });
    assert.deepEqual(payoffTask(replaced).recorded, []);
    const notThisLoan = 'This letter is for borrower Bayside Holdings LLC, but the seller is Harold and June Pruitt. This letter does not name First Federal Savings Bank of Ohio, the lender in the mortgage requirement. Check it is the right loan.';
    assert.deepEqual(payoffTask(replaced).check, [{ says: notThisLoan, warning: true }], 'a letter for another borrower and lender is said once, as a warning');
    assert.deepEqual(warnings(replaced), [notThisLoan]);
    assert.equal(fact(replaced, 'Payoff'), '');
    assert.equal((await post(`${task}/payoff/confirm`, { amount: '96210.08', goodThrough: '2027-01-29', perDiem: '18.94' })).status, 303);
    const good = (await get(file)).body;
    assert.ok(payoffTask(good).recorded.every(value => !value.corrected), 'nothing is marked corrected when the closer changes nothing');
    assert.equal(payoffTask(good).warning, '', 'a payoff good past closing does not warn');
    assert.deepEqual(warnings(good), [notThisLoan], 'confirming the amount does not hide that the letter is for another loan');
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
    assert.deepEqual(missing.notices, ['We could not find the per diem in this letter. Type it below.']);
    const off = 'The lines add up to $61,994.90, which is $50.00 off the stated total. Check the letter.';
    assert.deepEqual(itemized(missing.item), {
      lines: [{ says: 'Principal Balance: $61,480.25', source: 'Principal Balance: $61,480.25' }, { says: 'Interest to January 8, 2027: $514.65', source: 'Interest to January 8, 2027: $514.65' }],
      sum: [{ says: off, warning: true }],
    }, 'lines that do not add up say by how much, once, as a warning');
    assert.equal(warnings((await get(file)).body).filter(warning => warning === off).length, 1, 'said once on the file page');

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
    assert.deepEqual(wrong.notices, ['We could not find the loan number and the borrower in this letter. Check them against the file yourself.', 'We could not find the payoff amount, the good-through date and the per diem in this letter. Type them below.']);
    assert.deepEqual(wrong.identity, [], 'a letter with no loan number or borrower shows neither');
    assert.deepEqual(itemized(wrong.item), { lines: [], sum: [] }, 'no lines, no sum line');

    // A payoff letter with a total but no itemized lines shows no sum line rather than a claim either way.
    const lineless = Buffer.from(readFileSync(sample('first-federal.pdf'), 'latin1').replace(/^\((Unpaid Principal Balance|Interest Due|Escrow Advance|Recording Fee):.*\n/gm, ''), 'latin1');
    assert.equal((await post(`${task}/payoff`, { letter: lineless })).status, 303);
    const totalOnly = payoffTask((await get(file)).body);
    assert.equal(totalOnly.fields.amount && totalOnly.fields.amount.value, '187436.52');
    assert.deepEqual(itemized(totalOnly.item), { lines: [], sum: [] });
    assert.ok(!totalOnly.item.includes('add up'));
    assert.deepEqual(wrong.check, [{ says: 'This letter does not name First Federal Savings Bank of Ohio, the lender in the mortgage requirement. Check it is the right loan.', warning: true }], 'with no borrower, only the lender is checked');

    // Only a payoff task on a known file takes a letter.
    const other = Number(task.split('/').at(-1)) === 0 ? 1 : 0;
    for (const path of [`${file}/tasks/${other}/payoff`, `${file}/tasks/${other}/payoff/confirm`, `${file}/tasks/99/payoff`, '/files/nope/tasks/0/payoff']) assert.equal((await post(path, { sample: '1' })).status, 404, `${path} is not found`);
    assert.equal((await post(`/files/1002/tasks/0/payoff/confirm`, { amount: '1', goodThrough: '2027-01-08', perDiem: '1' })).status, 404, 'a file with no tasks records no payoff');
  });
});

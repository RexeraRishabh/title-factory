import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { File } from '../src/files.ts';
import { readCommitment } from '../src/read/commitment.ts';
import { readEstoppel } from '../src/read/estoppel.ts';
import { readPayoff } from '../src/read/payoff.ts';
import { readTaxBill } from '../src/read/tax-bill.ts';
import { pdfText } from '../src/read/pdf.ts';
import { draft } from '../src/settlement.ts';
import { type Task, tasksFor } from '../src/tasks.ts';

const sample = async (path: string) => pdfText(readFileSync(new URL(`../data/samples/${path}`, import.meta.url)));

/** A file with the sample commitment's tasks, and on them the sample payoff letter, estoppel and tax bill as read, not yet confirmed. */
const sampleFile = async (file: File): Promise<Task[]> => {
  const tasks = tasksFor(file, readCommitment(await sample('commitment/maple-street.pdf'))!);
  const letter = await sample('payoff/first-federal.pdf');
  tasks.find(task => task.kind === 'payoff')!.payoff = { letter: readPayoff(letter), text: letter };
  tasks.find(task => task.kind === 'hoa')!.estoppels = [{ read: readEstoppel(await sample('estoppel/maple-commons.pdf')) }];
  tasks.find(task => task.kind === 'taxes')!.taxBill = { bill: readTaxBill(await sample('tax-bill/montgomery-county.pdf')) };
  return tasks;
};

const linden: File = { id: '1011', property: '1536 Linden Avenue, Dayton, OH 45419', buyer: 'Nora Castellano', seller: 'Walter and Irene Boyd', price: 289500, earnestMoney: 5000, closingDate: '2027-01-22', status: 'curative' };

const line = (lines: ReturnType<typeof draft>['lines'], label: string) => {
  const found = lines.find(each => each.label === label);
  assert.ok(found, `the draft has a ${label} line`);
  return found;
};

test('unit:settlement — payoff with per diem to closing, tax and dues prorated by day, and both totals to the cent', async () => {
  const tasks = await sampleFile(linden);
  tasks.find(task => task.kind === 'payoff')!.payoff!.confirmed = { amount: 187436.52, goodThrough: '2027-01-15', perDiem: 41.37, corrected: [] };
  tasks.find(task => task.kind === 'hoa')!.estoppels![0]!.confirmed = { association: 'Maple Street Commons Homeowners Association, Inc.', dues: 285, duesEvery: 'month', specialAssessment: 4200, transferFee: 350, goodThrough: '2027-01-13', corrected: [] };
  tasks.find(task => task.kind === 'taxes')!.taxBill!.confirmed = { amount: 4380, year: 2027, paid: false, corrected: [] };
  const { lines, buyer, seller, waiting } = draft(linden, tasks);

  assert.deepEqual(waiting, []);
  // Jan 15 to Jan 22 is 7 days at $41.37: $289.59 on top of $187,436.52.
  assert.deepEqual([line(lines, 'Payoff').buyer, line(lines, 'Payoff').seller], [null, -187726.11]);
  assert.equal(line(lines, 'Payoff').snippet, '“Total Payoff Amount: $187,436.52” plus 7 days at “Per Diem Interest: $41.37”');
  assert.equal(line(lines, 'Payoff').document, 'Payoff letter');
  // The tax bill is unpaid, so the seller owes Jan 1–21, 2027: 21 of 365 days of $4,380.00 is $252.00.
  assert.deepEqual([line(lines, 'Property tax, Jan 1 to closing').buyer, line(lines, 'Property tax, Jan 1 to closing').seller], [-252, -252]);
  assert.equal(line(lines, 'Property tax, Jan 1 to closing').document, 'Tax bill');
  assert.equal(line(lines, 'Property tax, Jan 1 to closing').snippet, '“Total Annual Tax: $4,380.00”, “Payment Status: Unpaid”');
  // Seller owns Jan 1–21 of January's dues: 21 of 31 days of $285.00 is $193.06.
  const dues = line(lines, 'HOA dues, Jan 1 to closing');
  assert.deepEqual([dues.buyer, dues.seller], [-193.06, -193.06]);
  assert.equal(dues.document, 'Maple Street Commons Homeowners Association, Inc. estoppel');
  assert.equal(dues.snippet, '“Regular assessments: $285.00 per month”');
  assert.deepEqual([line(lines, 'HOA special assessment').seller], [-4200]);
  assert.deepEqual([line(lines, 'HOA transfer fee').buyer], [350]);
  assert.deepEqual([line(lines, 'Sale price').buyer, line(lines, 'Sale price').seller], [289500, 289500]);
  assert.deepEqual([line(lines, 'Earnest money').buyer], [-5000]);
  for (const each of lines) assert.ok(each.document && each.snippet, `${each.label} names its document and snippet`);

  // Buyer: 289,500 + 350 transfer + 350 settlement + 125 recording − 5,000 − 252.00 − 193.06.
  assert.equal(buyer, 284879.94);
  // Seller: 289,500 − 187,726.11 − 252.00 − 193.06 − 4,200 − 350 settlement − 1,150 policy − 150 deed.
  assert.equal(seller, 95478.83);
});

test('unit:settlement — a leap year, quarterly dues and a payoff that holds through closing', async () => {
  const file: File = { ...linden, price: 400000, earnestMoney: undefined, closingDate: '2028-03-10' };
  const tasks = await sampleFile(file);
  tasks.find(task => task.kind === 'payoff')!.payoff!.confirmed = { amount: 250000, goodThrough: '2028-03-15', perDiem: 30, corrected: ['amount', 'goodThrough', 'perDiem'] };
  tasks.find(task => task.kind === 'hoa')!.estoppels![0]!.confirmed = { association: 'Maple Street Commons Homeowners Association, Inc.', dues: 450, duesEvery: 'quarter', specialAssessment: 0, transferFee: 200, goodThrough: '2027-01-13', corrected: ['dues', 'duesEvery', 'specialAssessment', 'transferFee'] };
  tasks.find(task => task.kind === 'taxes')!.taxBill!.confirmed = { amount: 4380, year: 2028, paid: false, corrected: ['year'] };
  const { lines, buyer, seller, waiting } = draft(file, tasks);

  assert.deepEqual(waiting, []);
  assert.equal(line(lines, 'Payoff').seller, -250000);
  assert.equal(line(lines, 'Payoff').snippet, '“Total Payoff Amount: $187,436.52” (corrected by a person to $250,000.00)');
  // Jan 1 – Mar 9, 2028 is 69 of 366 days: $4,380.00 × 69 / 366 = $825.74.
  assert.equal(line(lines, 'Property tax, Jan 1 to closing').seller, -825.74);
  // Jan 1 – Mar 9 is 69 of the quarter's 91 days: $450.00 × 69 / 91 = $341.21.
  assert.equal(line(lines, 'HOA dues, Jan 1 to closing').seller, -341.21);
  assert.equal(lines.find(each => each.label.endsWith('special assessment')), undefined, 'no special assessment line when there is none');
  assert.equal(lines.find(each => each.label === 'Earnest money'), undefined);
  // Buyer: 400,000 + 200 + 350 + 125 − 825.74 − 341.21.
  assert.equal(buyer, 399508.05);
  // Seller: 400,000 − 250,000 − 825.74 − 341.21 − 350 − 1,150 − 150.
  assert.equal(seller, 147183.05);
});

test('unit:settlement — a payoff, estoppel or tax bill not yet confirmed is waited on, and the totals are incomplete', async () => {
  const tasks = await sampleFile(linden);
  const { lines, waiting } = draft(linden, tasks);
  assert.deepEqual(waiting, ['the payoff letter', 'the Maple Street Commons Homeowners Association, Inc. estoppel', 'the tax bill']);
  assert.deepEqual(lines.filter(each => each.waiting).map(each => [each.label, each.buyer, each.seller, each.waiting]), [
    ['Payoff', null, null, 'the payoff letter'],
    ['HOA charges', null, null, 'the Maple Street Commons Homeowners Association, Inc. estoppel'],
    ['Property tax', null, null, 'the tax bill'],
  ]);
  assert.equal(lines.find(each => each.label.startsWith('Property tax,')), undefined, 'no tax amount before the bill is confirmed');

  delete tasks.find(task => task.kind === 'payoff')!.payoff;
  delete tasks.find(task => task.kind === 'hoa')!.estoppels;
  delete tasks.find(task => task.kind === 'taxes')!.taxBill;
  assert.deepEqual(draft(linden, tasks).waiting, ['the payoff letter', 'the HOA estoppel', 'the tax bill']);
});

test('unit:settlement — a tax bill paid for the year credits the seller the days from closing to Dec 31, charged to the buyer', async () => {
  const tasks = await sampleFile(linden);
  tasks.find(task => task.kind === 'taxes')!.taxBill!.confirmed = { amount: 4380, year: 2027, paid: true, corrected: ['paid'] };
  const { lines } = draft(linden, tasks);
  // Jan 22 – Dec 31, 2027 is 344 of 365 days of $4,380.00: $4,128.00.
  const tax = line(lines, 'Property tax, closing to Dec 31');
  assert.deepEqual([tax.buyer, tax.seller, tax.document], [4128, 4128, 'Tax bill']);
  assert.equal(tax.snippet, '“Total Annual Tax: $4,380.00”, “Payment Status: Unpaid” (corrected by a person to paid)');
  assert.equal(lines.find(each => each.label === 'Property tax, Jan 1 to closing'), undefined);
});

test('unit:settlement — with no commitment read the totals are incomplete, waiting on the title commitment', async () => {
  const { lines, waiting } = draft(linden, []);
  assert.deepEqual(waiting, ['the title commitment']);
  assert.equal(lines.find(each => each.waiting), undefined, 'no line of its own: only the totals wait');
  const tasks = await sampleFile(linden);
  tasks.find(task => task.kind === 'payoff')!.payoff!.confirmed = { amount: 187436.52, goodThrough: '2027-01-15', perDiem: 41.37, corrected: [] };
  tasks.find(task => task.kind === 'hoa')!.estoppels![0]!.confirmed = { association: 'Maple Street Commons Homeowners Association, Inc.', dues: 285, duesEvery: 'month', specialAssessment: 4200, transferFee: 350, goodThrough: '2027-01-13', corrected: [] };
  tasks.find(task => task.kind === 'taxes')!.taxBill!.confirmed = { amount: 4380, year: 2027, paid: false, corrected: [] };
  assert.deepEqual(draft(linden, tasks).waiting, [], 'a read commitment with everything confirmed waits on nothing');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import type { File } from '../src/files.ts';
import { requirementFor } from '../src/read/commitment.ts';
import { type Task, tasksFor } from '../src/tasks.ts';
import { estoppelRequest, payoffRequest, returnContact } from '../src/requests.ts';

const complete: File = { id: '1', property: '418 Maple Street, Columbus, OH 43215', buyer: 'Dana Whitfield', seller: 'Harold and June Pruitt', price: 425000, closingDate: '2027-01-22', status: 'curative' };
const incomplete: File = { ...complete, buyer: '', seller: ' ', closingDate: '' };
const [payoff, hoa] = tasksFor(complete, [
  requirementFor('Payment in full and release of the Mortgage from Harold Pruitt and June Pruitt to First Federal Savings Bank of Ohio, dated June 14, 2015, in the original amount of $280,000.00.'),
  requirementFor('Obtain a written statement from Maple Grove Homeowners Association, Inc. showing that all assessments are paid through the date of closing.'),
]).sort((a, b) => a.kind.localeCompare(b.kind)).reverse();
const bare = (source: string): Task => ({ ...requirementFor(source), due: '2027-01-15', done: false });
const [bareMortgage, bareHoa] = [bare('Payment in full and release of the Mortgage.'), bare('Obtain an estoppel letter showing all assessments paid through closing.')];

/** Every line holds words: nothing reads "undefined" or "null", and no field is left as an empty gap. */
const filled = (draft: string) => {
  assert.doesNotMatch(draft, /undefined|null|NaN/);
  for (const line of draft.split('\n').filter(Boolean)) assert.doesNotMatch(line, /:\s*$|\s{2,}|\s[,.]|^\s/, `no gap in “${line}”`);
};

test('unit:requests — a payoff request from a complete file is addressed to the lender and filled from the file', () => {
  assert.equal(payoff!.kind, 'payoff');
  const draft = payoffRequest(complete, payoff!);
  filled(draft);
  assert.match(draft, /^To: First Federal Savings Bank of Ohio$/m);
  assert.match(draft, /418 Maple Street, Columbus, OH 43215/);
  assert.match(draft, /^Borrower: Harold and June Pruitt$/m);
  assert.match(draft, /good through Jan 22, 2027, the closing date/);
  assert.ok(draft.endsWith(returnContact('payoff').join('\n')));
  assert.doesNotMatch(draft, /\[fill in/);
});

test('unit:requests — an estoppel request from a complete file names the association, property, seller, buyer and closing date', () => {
  assert.equal(hoa!.kind, 'hoa');
  const draft = estoppelRequest(complete, hoa!);
  filled(draft);
  assert.match(draft, /^To: Maple Grove Homeowners Association, Inc\.$/m);
  assert.match(draft, /418 Maple Street, Columbus, OH 43215/);
  assert.match(draft, /^Seller: Harold and June Pruitt$/m);
  assert.match(draft, /^Buyer: Dana Whitfield$/m);
  assert.match(draft, /^Closing date: Jan 22, 2027$/m);
  assert.ok(draft.endsWith(returnContact('estoppel').join('\n')));
  assert.doesNotMatch(draft, /\[fill in/);
});

test('unit:requests — a confirmed estoppel names the association when the requirement does not', () => {
  const task = { ...bareHoa, estoppels: [{ read: {} as never, confirmed: { association: 'Wexford Lofts Condominium Association', dues: 1, duesEvery: 'month' as const, specialAssessment: 0, transferFee: 0, goodThrough: '2027-01-29', corrected: [] } }] };
  assert.match(estoppelRequest(complete, task), /^To: Wexford Lofts Condominium Association$/m);
});

test('unit:requests — what the file does not have is a marked blank, never undefined or a gap', () => {
  const payoffDraft = payoffRequest(incomplete, bareMortgage);
  filled(payoffDraft);
  assert.match(payoffDraft, /^To: \[fill in: lender name\]$/m);
  assert.match(payoffDraft, /^Borrower: \[fill in: seller name\]$/m);
  assert.match(payoffDraft, /good through \[fill in: closing date\], the closing date/);

  const estoppelDraft = estoppelRequest(incomplete, bareHoa);
  filled(estoppelDraft);
  assert.match(estoppelDraft, /^To: \[fill in: association name\]$/m);
  assert.match(estoppelDraft, /^Seller: \[fill in: seller name\]$/m);
  assert.match(estoppelDraft, /^Buyer: \[fill in: buyer name\]$/m);
  assert.match(estoppelDraft, /^Closing date: \[fill in: closing date\]$/m);
});

import { readFileSync } from 'node:fs';
import type { File } from './files.ts';
import { payoffShortfall, type Task } from './tasks.ts';

/** The fixed sample fees every draft uses until real fee schedules are on files. */
type Fees = { document: string; fees: { label: string; buyer?: number; seller?: number; snippet: string }[] };
const sample: Fees = JSON.parse(readFileSync(new URL('../data/settlement-fees.json', import.meta.url), 'utf8'));

/**
 * One settlement line. `buyer` is what the buyer pays (negative: a credit to the buyer); `seller` is what the seller gets
 * (negative: a charge to the seller); null where the line does not touch that side. A line still waiting on a document
 * has no amounts and names the document in `waiting`.
 */
export type Line = { label: string; buyer: number | null; seller: number | null; document: string; snippet: string; waiting?: string };

const cents = (dollars: number) => Math.round(dollars * 100);
const money = (amount: number) => amount.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const day = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86400000;
const iso = (days: number) => new Date(days * 86400000).toISOString().slice(0, 10);
const short = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });

/** The seller's share of a charge for the period holding closing, paid in arrears: the days from the period's start to the day before closing. */
const prorate = (amount: number, closing: string, months: 1 | 3 | 12) => {
  const [year, month] = closing.split('-').map(Number) as [number, number];
  const first = Math.floor((month - 1) / months) * months;
  const start = iso(Date.UTC(year, first, 1) / 86400000);
  const end = Date.UTC(year, first + months, 1) / 86400000;
  return { start, share: Math.round(amount * 100 * (day(closing) - day(start)) / (end - day(start))) / 100 };
};

/** A value's wording in its document, with what a person changed it to. */
const quote = (source: string, corrected: boolean, shown: string) => !source ? `typed by a person: ${shown}` : `“${source}”${corrected ? ` (corrected by a person to ${shown})` : ''}`;

/**
 * The settlement statement draft for a file: every line from a value a person confirmed on its tasks, plus the
 * sample fees; the cash due from the buyer and net proceeds to the seller to the cent; and the documents
 * still waited on, which leave the totals incomplete. Until the commitment is read (no tasks) nobody knows what
 * payoffs or HOA charges there are, so the totals wait on it.
 */
export const draft = (file: File, tasks: Task[]): { lines: Line[]; buyer: number; seller: number; waiting: string[] } => {
  const contract = (label: string, amount: number) => ({ label, document: 'File details', snippet: `${label}: $${amount.toLocaleString('en-US')}` });
  const lines: Line[] = [
    { ...contract('Sale price', file.price), buyer: file.price, seller: file.price },
    ...(file.earnestMoney ? [{ ...contract('Earnest money', file.earnestMoney), buyer: -file.earnestMoney, seller: null }] : []),
  ];
  const waiting = (label: string, document: string) => lines.push({ label, buyer: null, seller: null, document, snippet: '', waiting: document });

  for (const task of tasks.filter(task => task.kind === 'payoff')) {
    const confirmed = task.payoff?.confirmed;
    if (!confirmed) { waiting('Payoff', 'the payoff letter'); continue; }
    const { letter } = task.payoff!;
    const late = payoffShortfall(file, confirmed);
    const amount = quote(letter.amount.source, confirmed.corrected.includes('amount'), money(confirmed.amount));
    const perDiem = late ? ` plus ${late.days} ${late.days === 1 ? 'day' : 'days'} at ${quote(letter.perDiem.source, confirmed.corrected.includes('perDiem'), money(confirmed.perDiem))}` : '';
    lines.push({ label: 'Payoff', buyer: null, seller: -(cents(confirmed.amount) + cents(late?.cost ?? 0)) / 100, document: 'Payoff letter', snippet: amount + perDiem });
  }

  for (const task of tasks.filter(task => task.kind === 'hoa')) {
    const records = task.estoppels ?? [];
    if (!records.length) waiting('HOA charges', 'the HOA estoppel');
    for (const { read, confirmed } of records) {
      if (!confirmed) { waiting('HOA charges', `the ${read.association.value ?? 'HOA'} estoppel`); continue; }
      const { association, dues, duesEvery, specialAssessment, transferFee, corrected } = confirmed;
      const document = `${association} estoppel`;
      const { start, share } = prorate(dues, file.closingDate, ({ month: 1, quarter: 3, year: 12 } as const)[duesEvery]);
      lines.push({ label: `HOA dues, ${short(start)} to closing`, buyer: -share, seller: -share, document, snippet: quote(read.dues.source, corrected.includes('dues') || corrected.includes('duesEvery'), `${money(dues)} a ${duesEvery}`) });
      if (specialAssessment) lines.push({ label: 'HOA special assessment', buyer: null, seller: -specialAssessment, document, snippet: quote(read.specialAssessment.source, corrected.includes('specialAssessment'), money(specialAssessment)) });
      if (transferFee) lines.push({ label: 'HOA transfer fee', buyer: transferFee, seller: null, document, snippet: quote(read.transferFee.source, corrected.includes('transferFee'), money(transferFee)) });
    }
  }

  // Unpaid, the seller owes the days from Jan 1 to closing and the buyer pays the bill later; paid for the year, the buyer owes the seller the days from closing to Dec 31.
  for (const task of tasks.filter(task => task.kind === 'taxes')) {
    const confirmed = task.taxBill?.confirmed;
    if (!confirmed) { waiting('Property tax', 'the tax bill'); continue; }
    const { bill } = task.taxBill!;
    const { share } = prorate(confirmed.amount, file.closingDate, 12);
    const snippet = `${quote(bill.amount.source, confirmed.corrected.includes('amount'), money(confirmed.amount))}, ${quote(bill.paid.source, confirmed.corrected.includes('paid'), confirmed.paid ? 'paid' : 'not paid')}`;
    const owed = confirmed.paid ? (cents(confirmed.amount) - cents(share)) / 100 : -share;
    lines.push({ label: confirmed.paid ? 'Property tax, closing to Dec 31' : 'Property tax, Jan 1 to closing', buyer: owed, seller: owed, document: 'Tax bill', snippet });
  }
  for (const fee of sample.fees) lines.push({ label: fee.label, buyer: fee.buyer ?? null, seller: fee.seller === undefined ? null : -fee.seller, document: sample.document, snippet: `“${fee.snippet}”` });

  const total = (side: 'buyer' | 'seller') => lines.reduce((sum, line) => sum + cents(line[side] ?? 0), 0) / 100;
  return { lines, buyer: total('buyer'), seller: total('seller'), waiting: tasks.length ? lines.flatMap(line => line.waiting ?? []) : ['the title commitment'] };
};

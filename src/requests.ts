import type { File } from './files.ts';
import { estoppelValues, type Task } from './tasks.ts';
import { date } from './pages/layout.ts';

/** The title company's return contact that ends a request, for the desk that handles its reply. Made up: this app has no real company behind it. */
export const returnContact = (desk: 'payoff' | 'estoppel') => ['Thank you,', `${desk === 'payoff' ? 'Payoff' : 'Estoppel'} desk, Clear to Close Title Agency`, '200 Sample Plaza, Suite 400, Columbus, OH 43215', `(614) 555-0142 · ${desk}s@cleartoclose.example`];

/** The value, or a blank marked with what to type there. */
const fill = (value: string | null | undefined, what: string): string => value?.trim() || `[fill in: ${what}]`;

const closing = (file: File) => fill(file.closingDate && date(file.closingDate), 'closing date');

/** The lender a mortgage requirement names: "Mortgage from … to LENDER, dated …". */
const lenderOf = (task: Task) => task.source.match(/\bmortgage\b.*?\bto (.+?)(?:,|\.$|$)/i)?.[1];

/** The association a requirement names, else the first association an estoppel on the task gave. */
const associationOf = (task: Task) =>
  task.source.match(/\b(?:from|by) (?:the )?([A-Z][^,.]*?\b(?:Association|Owners Association)(?:, Inc\.)?)/)?.[1]
  ?? task.estoppels?.map(record => estoppelValues(record).association).find(Boolean);

/** A payoff request to the seller's lender, good through the closing date. */
export const payoffRequest = (file: File, task: Task): string => [
  `To: ${fill(lenderOf(task), 'lender name')}`,
  `Re: Payoff request for ${fill(file.property, 'property address')}`,
  `Borrower: ${fill(file.seller, 'seller name')}`,
  '',
  `Please send a payoff statement for the loan secured by ${fill(file.property, 'property address')}, good through ${closing(file)}, the closing date. Include the total payoff amount, the per diem interest after that date and wiring instructions.`,
  '',
  ...returnContact('payoff'),
].join('\n');

/** An estoppel request to the homeowners association, for the sale closing on the closing date. */
export const estoppelRequest = (file: File, task: Task): string => [
  `To: ${fill(associationOf(task), 'association name')}`,
  `Re: Estoppel request for ${fill(file.property, 'property address')}`,
  `Seller: ${fill(file.seller, 'seller name')}`,
  `Buyer: ${fill(file.buyer, 'buyer name')}`,
  `Closing date: ${closing(file)}`,
  '',
  'Please send an estoppel certificate for this home showing the regular dues and how often they are paid, any special assessment, the transfer fee and anything unpaid through the closing date.',
  '',
  ...returnContact('estoppel'),
].join('\n');

/** The request a task can send, if it is one that asks someone for a document. */
export const requestFor = (file: File, task: Task): string | undefined =>
  task.kind === 'payoff' ? payoffRequest(file, task) : task.kind === 'hoa' ? estoppelRequest(file, task) : undefined;

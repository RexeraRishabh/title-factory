import type { File, StatusId } from './files.ts';
import { type Requirement, sameRequirement } from './read/commitment.ts';
import type { PayoffLetter } from './read/payoff.ts';
import type { Estoppel, Every } from './read/estoppel.ts';
import type { TaxBill } from './read/tax-bill.ts';

export const owners = { seller: 'Seller', buyer: 'Buyer', lender: 'Lender', title: 'Title company' } as const;
export type Owner = keyof typeof owners;

/** The three values a closer confirmed from a payoff letter, and which of them differ from what the letter was read to say. */
export type ConfirmedPayoff = { amount: number; goodThrough: string; perDiem: number; corrected: ('amount' | 'goodThrough' | 'perDiem')[] };

/** A payoff task's letter as read, with its text, and the values once the closer confirms them. */
export type Payoff = { letter: PayoffLetter; text: string; confirmed?: ConfirmedPayoff };

/** A property tax task's bill as read, and once the closer confirms it the annual tax, tax year and whether it is paid, naming those the closer changed. */
export type TaxBillRecord = { bill: TaxBill; confirmed?: { amount: number; year: number; paid: boolean; corrected: ('amount' | 'year' | 'paid')[] } };


/** The days between a good-through date (YYYY-MM-DD) and the file's closing; 0 or less when it holds through closing. */
export const daysShort = (file: File, goodThrough: string): number => Math.round((Date.parse(`${file.closingDate}T00:00:00Z`) - Date.parse(`${goodThrough}T00:00:00Z`)) / (24 * 60 * 60 * 1000));

/** How far a confirmed payoff falls short of closing: the days between its good-through date and closing, and what they add at the per diem. Nothing when it holds through closing. */
export const payoffShortfall = (file: File, payoff: ConfirmedPayoff): { days: number; cost: number } | undefined => {
  const days = daysShort(file, payoff.goodThrough);
  return days > 0 ? { days, cost: Math.round(days * payoff.perDiem * 100) / 100 } : undefined;
};
/** The values a person confirmed from one estoppel: amounts in dollars and cents, and the last day they hold (YYYY-MM-DD). */
export type EstoppelValues = { association: string; dues: number; duesEvery: Every; specialAssessment: number; transferFee: number; goodThrough: string };

/** Whether an association is the master association or a sub-association under it. */
export const roles = { master: 'Master association', sub: 'Sub-association' } as const;
export type Role = keyof typeof roles;

/** One association's estoppel on an HOA task: what it says, its role (from the estoppel where it says so, else chosen on confirming), and once confirmed the checked values, naming those the person changed. */
export type EstoppelRecord = { read: Estoppel; role?: Role; confirmed?: EstoppelValues & { corrected: (keyof EstoppelValues)[] } };

/** A requirement on a file: due on a day (YYYY-MM-DD) before closing, open until marked done. Only a payoff task carries a payoff, and only a property tax task a tax bill; an HOA task holds one estoppel record per association, in the order added. `requestedOn` is the day (YYYY-MM-DD) a person marked its request as sent; `sentOn` the day its owner said on their status page that they sent it. */
export type Task = Requirement & { due: string; done: boolean; payoff?: Payoff; taxBill?: TaxBillRecord; estoppels?: EstoppelRecord[]; requestedOn?: string; sentOn?: string };

/** A record's values as they stand: the confirmed ones, else what the estoppel says. */
export const estoppelValues = (record: EstoppelRecord): { [K in keyof EstoppelValues]: EstoppelValues[K] | null } =>
  record.confirmed ?? { association: record.read.association.value, dues: record.read.dues.value, duesEvery: record.read.duesEvery.value, specialAssessment: record.read.specialAssessment.value, transferFee: record.read.transferFee.value, goodThrough: record.read.goodThrough.value };

const months = { month: 1, quarter: 3, year: 12 } as const;
const cents = (amount: number) => Math.round(amount * 100) / 100;

/**
 * What the buyer owes across an HOA task's associations, from its confirmed records only: regular dues a month (each quarterly or annual amount converted),
 * special assessments and transfer fees, with the converted dues and the associations not yet confirmed. Nothing with fewer than two confirmed records.
 */
export const hoaTotals = (records: EstoppelRecord[]) => {
  const confirmed = records.flatMap(record => record.confirmed ?? []);
  if (confirmed.length < 2) return undefined;
  const sum = (amounts: number[]) => cents(amounts.reduce((total, amount) => total + amount, 0));
  const converted = confirmed.filter(each => each.duesEvery !== 'month').map(each => ({ association: each.association, dues: each.dues, every: each.duesEvery, monthly: cents(each.dues / months[each.duesEvery]) }));
  return {
    count: confirmed.length,
    dues: sum(confirmed.map(each => each.dues / months[each.duesEvery])),
    specialAssessments: sum(confirmed.map(each => each.specialAssessment)),
    transferFees: sum(confirmed.map(each => each.transferFee)),
    converted,
    unconfirmed: records.filter(record => !record.confirmed).map(record => record.read.association.value ?? 'An association not named'),
  };
};

/** The tasks a commitment's requirements become on a file, soonest due first. */
export const tasksFor = (file: File, requirements: Requirement[]): Task[] => requirements
  .map(requirement => ({ ...requirement, done: false, due: new Date(Date.parse(`${file.closingDate}T00:00:00Z`) - requirement.daysBeforeClosing * 24 * 60 * 60 * 1000).toISOString().slice(0, 10) }))
  .sort((a, b) => b.daysBeforeClosing - a.daysBeforeClosing);

/**
 * A revised commitment's tasks on a file: each requirement still listed keeps its task, with its done state and what was recorded on it, under the revision's wording;
 * a new requirement is an open task. Also how many were kept, and the tasks added and dropped.
 */
export const reviseTasks = (file: File, before: Task[], requirements: Requirement[]): { tasks: Task[]; kept: number; added: Task[]; dropped: Task[] } => {
  const left = [...before];
  const added: Task[] = [];
  const tasks = tasksFor(file, requirements).map(task => {
    const at = left.findIndex(old => sameRequirement(old.source, task.source));
    if (at >= 0) return { ...left.splice(at, 1)[0]!, source: task.source };
    added.push(task);
    return task;
  });
  return { tasks, kept: tasks.length - added.length, added, dropped: left };
};

/** Where a file stands given its tasks: with none open it is clear to close, with any open it is back in curative. Every other status, and a file with no tasks, stays as set. */
export const statusWith = (status: StatusId, tasks: Task[] = []): StatusId =>
  !tasks.length || (status !== 'curative' && status !== 'clear-to-close') ? status : tasks.some(task => !task.done) ? 'curative' : 'clear-to-close';

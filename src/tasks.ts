import type { File, StatusId } from './files.ts';
import type { Requirement } from './read/commitment.ts';
import type { PayoffLetter } from './read/payoff.ts';

export const owners = { seller: 'Seller', buyer: 'Buyer', lender: 'Lender', title: 'Title company' } as const;
export type Owner = keyof typeof owners;

/** The three values a closer confirmed from a payoff letter, and which of them differ from what the letter was read to say. */
export type ConfirmedPayoff = { amount: number; goodThrough: string; perDiem: number; corrected: (keyof PayoffLetter)[] };

/** A payoff task's letter as read, and the values once the closer confirms them. */
export type Payoff = { letter: PayoffLetter; confirmed?: ConfirmedPayoff };

/** A requirement on a file: due on a day (YYYY-MM-DD) before closing, open until marked done. Only a payoff task carries a payoff. */
export type Task = Requirement & { due: string; done: boolean; payoff?: Payoff };

/** How far a confirmed payoff falls short of closing: the days between its good-through date and closing, and what they add at the per diem. Nothing when it holds through closing. */
export const payoffShortfall = (file: File, payoff: ConfirmedPayoff): { days: number; cost: number } | undefined => {
  const days = Math.round((Date.parse(`${file.closingDate}T00:00:00Z`) - Date.parse(`${payoff.goodThrough}T00:00:00Z`)) / (24 * 60 * 60 * 1000));
  return days > 0 ? { days, cost: Math.round(days * payoff.perDiem * 100) / 100 } : undefined;
};

/** The tasks a commitment's requirements become on a file, soonest due first. */
export const tasksFor = (file: File, requirements: Requirement[]): Task[] => requirements
  .map(requirement => ({ ...requirement, done: false, due: new Date(Date.parse(`${file.closingDate}T00:00:00Z`) - requirement.daysBeforeClosing * 24 * 60 * 60 * 1000).toISOString().slice(0, 10) }))
  .sort((a, b) => b.daysBeforeClosing - a.daysBeforeClosing);

/** Where a file stands given its tasks: with none open it is clear to close, with any open it is back in curative. Every other status, and a file with no tasks, stays as set. */
export const statusWith = (status: StatusId, tasks: Task[] = []): StatusId =>
  !tasks.length || (status !== 'curative' && status !== 'clear-to-close') ? status : tasks.some(task => !task.done) ? 'curative' : 'clear-to-close';

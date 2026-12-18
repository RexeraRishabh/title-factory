import type { File, StatusId } from './files.ts';
import type { Requirement } from './read/commitment.ts';

export const owners = { seller: 'Seller', buyer: 'Buyer', lender: 'Lender', title: 'Title company' } as const;
export type Owner = keyof typeof owners;

/** A requirement on a file: due on a day (YYYY-MM-DD) before closing, open until marked done. */
export type Task = Requirement & { due: string; done: boolean };

/** The tasks a commitment's requirements become on a file, soonest due first. */
export const tasksFor = (file: File, requirements: Requirement[]): Task[] => requirements
  .map(requirement => ({ ...requirement, done: false, due: new Date(Date.parse(`${file.closingDate}T00:00:00Z`) - requirement.daysBeforeClosing * 24 * 60 * 60 * 1000).toISOString().slice(0, 10) }))
  .sort((a, b) => b.daysBeforeClosing - a.daysBeforeClosing);

/** Where a file stands given its tasks: with none open it is clear to close, with any open it is back in curative. Every other status, and a file with no tasks, stays as set. */
export const statusWith = (status: StatusId, tasks: Task[] = []): StatusId =>
  !tasks.length || (status !== 'curative' && status !== 'clear-to-close') ? status : tasks.some(task => !task.done) ? 'curative' : 'clear-to-close';

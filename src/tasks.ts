import type { File, StatusId } from './files.ts';
import type { Requirement } from './read/commitment.ts';
import type { Estoppel, Every } from './read/estoppel.ts';

export const owners = { seller: 'Seller', buyer: 'Buyer', lender: 'Lender', title: 'Title company' } as const;
export type Owner = keyof typeof owners;

/** The amounts a person confirmed from one estoppel, in dollars and cents. */
export type EstoppelValues = { association: string; dues: number; duesEvery: Every; specialAssessment: number; transferFee: number };

/** One association's estoppel on an HOA task: what it says, and once confirmed the checked values, naming those the person changed. */
export type EstoppelRecord = { read: Estoppel; confirmed?: EstoppelValues & { corrected: (keyof EstoppelValues)[] } };

/** A requirement on a file: due on a day (YYYY-MM-DD) before closing, open until marked done. An HOA task holds one estoppel record per association, in the order added. */
export type Task = Requirement & { due: string; done: boolean; estoppels?: EstoppelRecord[] };

/** A record's values as they stand: the confirmed ones, else what the estoppel says. */
export const estoppelValues = (record: EstoppelRecord): { [K in keyof EstoppelValues]: EstoppelValues[K] | null } =>
  record.confirmed ?? { association: record.read.association.value, dues: record.read.dues.value, duesEvery: record.read.duesEvery.value, specialAssessment: record.read.specialAssessment.value, transferFee: record.read.transferFee.value };

/** The tasks a commitment's requirements become on a file, soonest due first. */
export const tasksFor = (file: File, requirements: Requirement[]): Task[] => requirements
  .map(requirement => ({ ...requirement, done: false, due: new Date(Date.parse(`${file.closingDate}T00:00:00Z`) - requirement.daysBeforeClosing * 24 * 60 * 60 * 1000).toISOString().slice(0, 10) }))
  .sort((a, b) => b.daysBeforeClosing - a.daysBeforeClosing);

/** Where a file stands given its tasks: with none open it is clear to close, with any open it is back in curative. Every other status, and a file with no tasks, stays as set. */
export const statusWith = (status: StatusId, tasks: Task[] = []): StatusId =>
  !tasks.length || (status !== 'curative' && status !== 'clear-to-close') ? status : tasks.some(task => !task.done) ? 'curative' : 'clear-to-close';

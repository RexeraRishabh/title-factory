/** The seven statuses a title file moves through, in order. Every page reads labels from here. */
export const statuses = [
  { id: 'opened', label: 'Opened', meaning: 'The contract is in and the file is set up.' },
  { id: 'search', label: 'Title search', meaning: 'We are searching the property records.' },
  { id: 'commitment', label: 'Commitment issued', meaning: 'The title commitment is out and lists what must be cleared.' },
  { id: 'curative', label: 'Clearing issues', meaning: 'We are clearing payoffs, liens and other requirements.' },
  { id: 'clear-to-close', label: 'Clear to close', meaning: 'Everything is cleared and the closing can go ahead.' },
  { id: 'closed', label: 'Closed', meaning: 'The papers are signed and the money has moved.' },
  { id: 'recorded', label: 'Recorded', meaning: 'The county has recorded the deed. The file is finished.' },
] as const;

export type StatusId = (typeof statuses)[number]['id'];

export type File = {
  id: string;
  property: string;
  buyer: string;
  seller: string;
  /** Absent until a lender is known: a contract does not always name one. */
  lender?: string;
  /** Whole dollars. */
  price: number;
  /** YYYY-MM-DD. */
  closingDate: string;
  /** Whole dollars. */
  earnestMoney?: number;
  /** What the contract makes the sale depend on; deadline is YYYY-MM-DD, or null when the contract states none. */
  contingencies?: { name: string; deadline: string | null }[];
  /** ISO time the contract was added; only on a file created from a contract. */
  contractAddedAt?: string;
  /** ISO time the closer confirmed the contract details and the file was created. */
  confirmedAt?: string;
  status: StatusId;
  /** The closer who owns the file, one of `closers`; absent while unassigned. */
  closer?: string;
};

/** The closers a file can be assigned to. */
export const closers = ['Priya Natarajan', 'Owen Brandt', 'Lucia Ferreira'];

export const statusLabel = (id: StatusId): string => statuses.find(status => status.id === id)!.label;

/** Every step of the flow, marked done, current or upcoming for a file at the given status. */
export const stepStates = (id: StatusId): { label: string; state: 'done' | 'current' | 'upcoming' }[] => {
  const at = statuses.findIndex(status => status.id === id);
  return statuses.map((status, index) => ({ label: status.label, state: index < at ? 'done' : index === at ? 'current' : 'upcoming' }));
};

/** Today as YYYY-MM-DD, the same UTC day the sample dates are counted from. */
export const today = (): string => new Date().toISOString().slice(0, 10);

/** How close a deadline is, in the words the file page shows, and whether it has passed. */
export const daysLeft = (deadline: string | null, today: string): { words: string; missed: boolean } => {
  if (!deadline) return { words: 'no deadline', missed: false };
  const days = Math.round((Date.parse(deadline) - Date.parse(today)) / 86400000);
  const count = `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'}`;
  return { words: days < 0 ? `missed ${count} ago` : days ? `${count} left` : 'due today', missed: days < 0 };
};

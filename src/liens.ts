/** A kind of lien or judgment: its task's title, what it is in plain English and the one step that clears it. */
export type LienKind = { name: string; title: string; explanation: string; step: string };

/** Checked in order; the first kind whose pattern appears in the requirement's wording names it. */
const kinds: (LienKind & { when: RegExp })[] = [
  { name: 'money judgment', when: /\bjudgment\b/i, title: 'A court judgment against the seller must be paid off',
    explanation: 'A court has ordered the seller to pay a debt, and that debt attaches to the home. It must be paid, usually from the sale money, so the buyer does not inherit it.',
    step: 'Ask the creditor for a payoff and a satisfaction of judgment to record at closing.' },
  { name: 'HOA assessment lien', when: /association|assessments?\b/i, title: 'An HOA lien for unpaid assessments must be paid and released',
    explanation: 'The homeowners association says dues or assessments went unpaid and filed a claim against the home. The claim stays with the home until it is paid and released.',
    step: 'Ask the association for a payoff of the past-due assessments and a release of lien to record at closing.' },
  { name: 'tax lien', when: /\btax lien|internal revenue|department of (revenue|taxation)/i, title: 'A tax lien must be paid and released',
    explanation: 'A government agency says the owner owes unpaid taxes and filed a claim against everything the owner holds, this home included. It must be paid and released before the buyer takes the home.',
    step: 'Ask the tax agency for a payoff, pay it at closing and record its certificate of release.' },
  { name: "mechanic's lien", when: /claim of lien|mechanic|materialm[ae]n|contractor/i, title: 'A contractor\'s lien must be paid and released',
    explanation: 'A contractor or supplier says they were not paid for work or materials on the home and filed a claim against it. The claim stays with the home until it is paid and released.',
    step: 'Ask the contractor for a payoff and a lien release, pay it at closing and record the release.' },
];

/** What a lien or judgment requirement says: who is owed, how much, where it is recorded, and its kind when the lookup knows it. */
export type Lien = { creditor?: string; amount?: string; reference?: string; kind?: LienKind };

export const lienOf = (source: string): Lien => {
  const found = kinds.find(kind => kind.when.test(source));
  return {
    creditor: source.match(/(?:in favor of|filed by)\s+(?:the\s+)?(.+?)(?=,?\s+(?:against|in the amount|recorded|entered|docketed|in Case)\b|\.?$)/i)?.[1],
    amount: (source.match(/amount of (\$[\d,]+(?:\.\d{2})?)/i) ?? source.match(/(\$[\d,]+(?:\.\d{2})?)/))?.[1],
    reference: source.match(/(?:[A-Z][a-z]+ )*Book \d+,? Page \d+|(?:Instrument|Case|File) No\.? [\w-]+/)?.[0],
    kind: found && { name: found.name, title: found.title, explanation: found.explanation, step: found.step },
  };
};

/** The kind the lookup knows for a lien or judgment task; nothing for any other task or an unknown kind. */
export const knownLien = (task: { kind: string; source: string }): LienKind | undefined =>
  task.kind === 'judgment' || task.kind === 'lien' ? lienOf(task.source).kind : undefined;

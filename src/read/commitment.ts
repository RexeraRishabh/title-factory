import { knownLien } from '../liens.ts';
import type { Owner } from '../tasks.ts';

/** The lender a mortgage requirement names: "Mortgage from … to LENDER, dated …" or "… in favor of LENDER, recorded …". */
export const lenderOf = (source: string): string | undefined => source.match(/\bmortgage\b.*?\b(?:to|in favor of) (.+?)(?:,| dated\b| recorded\b|;|\.$|$)/i)?.[1];

/** The loan number a requirement gives, if any: "Loan No. 0048-221976". */
export const loanNumberOf = (source: string): string | undefined => source.match(/\bloan (?:number|no\.?|#) ?:? ?(\d[\d -]*\d)/i)?.[1];

/** One Schedule B-I requirement in plain English. `source` is the commitment's own wording. */
export type Requirement = { kind: string; title: string; explanation: string; owner: Owner; daysBeforeClosing: number; source: string };

type Rule = Omit<Requirement, 'source'> & { when: RegExp[] };

/** Checked in order; the first rule whose patterns all appear in the wording names the requirement. */
const rules: Rule[] = [
  { kind: 'judgment', when: [/\bjudgment\b/i, /satisf|release|pay|discharge/i], owner: 'seller', daysBeforeClosing: 10,
    title: 'A court judgment against the seller must be paid off',
    explanation: 'A court has ordered the seller to pay a debt, and that debt attaches to the home. It must be paid, usually from the sale money, so the buyer does not inherit it.' },
  { kind: 'lien', when: [/\blien\b/i], owner: 'seller', daysBeforeClosing: 10,
    title: 'A lien on the home must be paid and released',
    explanation: 'Someone has filed a claim against the home for money they say they are owed. It must be paid or settled and a release recorded, so the buyer does not inherit it.' },
  { kind: 'hoa', when: [/homeowners|condominium association|owners'? association|estoppel|\bassessments\b/i], owner: 'title', daysBeforeClosing: 10,
    title: 'The homeowners association must confirm what is owed',
    explanation: 'The association can claim unpaid dues against the home. We order a letter from the association showing what is owed so it is paid at closing.' },
  { kind: 'name', when: [/one and the same/i], owner: 'seller', daysBeforeClosing: 7,
    title: 'The seller must confirm a name that differs in the records',
    explanation: 'The public records show the seller\'s name in more than one way. The seller signs a sworn statement saying whether the names are the same person, so we know which records apply to this sale.' },
  { kind: 'authority', when: [/operating agreement|articles of (organization|incorporation)|resolution|good standing|power of attorney|certification of trust|trust agreement/i], owner: 'seller', daysBeforeClosing: 10,
    title: 'The seller\'s company must show who can sign',
    explanation: 'The seller is a company or trust, not a person. We need its papers showing it can sell the home and who is allowed to sign for it.' },
  { kind: 'payoff', when: [/\bmortgage\b|deed of trust/i, /payment in full|pay ?off|release|satisf|cancel|discharge/i], owner: 'seller', daysBeforeClosing: 7,
    title: 'The seller\'s old mortgage must be paid off at closing',
    explanation: 'The seller still owes money on a loan secured by the home. We get the payoff amount from their lender and pay it from the sale money, so the buyer takes the home free of that loan.' },
  { kind: 'new-mortgage', when: [/\bmortgage\b|deed of trust/i, /to be insured|securing/i], owner: 'lender', daysBeforeClosing: 3,
    title: 'The buyer\'s new loan papers must be signed and recorded',
    explanation: 'The buyer\'s lender takes the home as security for the new loan. The lender sends the loan papers, the buyer signs them at closing, and we record them.' },
  { kind: 'deed', when: [/\bdeed\b/i], owner: 'seller', daysBeforeClosing: 1,
    title: 'The seller must sign the deed that transfers the home',
    explanation: 'The deed is the paper that moves ownership from the seller to the buyer. The seller signs it at closing and we record it with the county.' },
  { kind: 'taxes', when: [/(real estate|real property|property|ad valorem) taxes/i], owner: 'seller', daysBeforeClosing: 5,
    title: 'Property taxes that are due must be paid',
    explanation: 'Unpaid property taxes stay with the home, not the owner. Taxes due now are paid at or before closing so the buyer starts with none owing.' },
  { kind: 'price', when: [/agreed amount|full consideration|purchase price/i], owner: 'buyer', daysBeforeClosing: 1,
    title: 'The buyer must pay the purchase price',
    explanation: 'The policy can only be issued once the home is paid for. The buyer\'s money and loan funds must reach us before closing.' },
  { kind: 'premium', when: [/premiums?\b/i], owner: 'title', daysBeforeClosing: 1,
    title: 'The title insurance fees must be paid',
    explanation: 'The title insurance policies are issued once their fees are paid. We collect them at closing on the settlement statement.' },
  { kind: 'affidavit', when: [/affidavit/i], owner: 'seller', daysBeforeClosing: 3,
    title: 'The seller must sign a sworn statement about the home',
    explanation: 'The seller confirms in writing that no one else lives in or claims the home and that no work on it is unpaid. This protects the buyer from claims that are not yet in the records.' },
];

/** What an unrecognised requirement becomes: kept, with its wording, for a person to read. */
const needsReview = { kind: 'needs-review', owner: 'title', daysBeforeClosing: 7,
  title: 'A requirement we could not put in plain English',
  explanation: 'We did not recognise this requirement. Read the original wording and decide who handles it.' } as const;

/** One requirement's wording in plain English; wording no rule recognises becomes needs-review. A lien or judgment of a kind the lien lookup knows takes that kind's title and explanation. */
export const requirementFor = (source: string): Requirement => {
  const { when, ...rule } = rules.find(rule => rule.when.every(pattern => pattern.test(source))) ?? { ...needsReview, when: [] };
  const lien = knownLien({ kind: rule.kind, source });
  return { ...rule, ...(lien && { title: lien.title, explanation: lien.explanation }), source };
};

const schedule = (part: string) => new RegExp(`schedule\\s+b\\s*[-,–—]?\\s*(?:part|section)?\\s*(?:${part})\\b`, 'i');
/** "1." or "(a)" at the start of a line opens a requirement. */
const marker = /^\s*(?:\d{1,2}[.)]|\([a-z]\))\s+/;

/**
 * The Schedule B-I requirements of a title commitment's text, one per numbered or lettered item,
 * or null when the text has no Schedule B-I. A requirement no rule recognises is kept as needs-review.
 */
export const readCommitment = (text: string): Requirement[] | null => {
  const start = text.match(schedule('I|1|one'));
  if (!start) return null;
  const rest = text.slice(start.index! + start[0].length);
  const lines = rest.slice(0, rest.match(schedule('II|2|two'))?.index).split('\n');
  const numbered = lines.findIndex(line => marker.test(line));
  const items: string[] = [];
  for (const line of numbered < 0 ? lines.filter(line => !/^\W*requirements\W*$/i.test(line)) : lines.slice(numbered)) {
    if (marker.test(line) || !items.length) items.push(line.replace(marker, ''));
    else items[items.length - 1] += ` ${line}`;
  }
  return items.map(item => item.replace(/\s+/g, ' ').trim()).filter(Boolean).map(requirementFor);
};

/** Whether two wordings are the same requirement: equal once case, spacing and punctuation are set aside. */
export const sameRequirement = (a: string, b: string): boolean => {
  const words = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
  return words(a) === words(b);
};

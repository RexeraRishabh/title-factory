import { lenderOf, loanNumberOf } from './commitment.ts';
import { type Read, day, flat, isoDate } from './contract.ts';

/** What a payoff letter says is owed: dollars and cents, the last day the amount holds (YYYY-MM-DD), and the dollars each later day adds; and the loan and borrower it is for. */
export type PayoffLetter = { amount: Read<number>; goodThrough: Read<string>; perDiem: Read<number>; loanNumber: Read<string>; borrower: Read<string> };

const money = String.raw`\$([\d,]+(?:\.\d\d)?)`;
const dollars = (text: string): number => Number(text.replaceAll(',', ''));

/**
 * Reads a payoff letter's text. Each value is found by the words lenders put beside it, so a
 * principal balance, a fee or the letter's own date is never taken for one; a value with none of
 * those words is left empty.
 */
export const readPayoff = (text: string): PayoffLetter => {
  /** The first pattern that matches gives the value from its one group and the whole match as the source. */
  const read = <T>(patterns: string[], value: (found: string) => T): Read<T> => {
    for (const pattern of patterns) {
      const match = new RegExp(pattern.replaceAll(' ', String.raw`\s+`), 'i').exec(text);
      if (match) return { value: value(flat(match[1]!)), source: flat(match[0]) };
    }
    return { value: null, source: '' };
  };
  return {
    amount: read([String.raw`(?:total )?pay-?off amount(?: due)?\s*:?\s*${money}`, String.raw`(?:total )?amount (?:(?:required|needed|due) )?to (?:pay|satisfy)[^$]{0,80}?${money}`], dollars),
    goodThrough: read([String.raw`good (?:through|until)(?: date)?\s*:?\s*(${day})`, String.raw`[^.\n]*valid (?:through|until) (${day})`, String.raw`[^.\n]*\b(?:received|paid)[^.\n]*on or before (${day})`], isoDate),
    perDiem: read([String.raw`per diem(?: interest)?\s*:?\s*${money}`, String.raw`daily interest[^$\n]*${money}`, String.raw`[^.\n]*${money} (?:per|a) day`, String.raw`each (?:additional )?day[^$.\n]{0,60}${money}[^.\n]*`], dollars),
    loanNumber: read([String.raw`\b(?:loan|account)(?: number| no\.?| #)?:? (\d[\d-]*\d)\b`], found => found),
    borrower: read([String.raw`\b(?:borrowers?|customer):[^\S\n]*([^\n]*\w)`, String.raw`\bre: loan [\d-]+,[^\S\n]*([^\n]*\w)`], found => found),
  };
};

/** A name's words, lower case, without punctuation, "and" or single-letter initials, so case, punctuation, middle initials and order do not count. */
const nameWords = (name: string): string => [...new Set(name.toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length > 1 && word !== 'and'))].sort().join(' ');
const phrase = (text: string): string => ` ${text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).join(' ')} `;
const digits = (text: string): string => text.replace(/\D/g, '');

/**
 * Whether a payoff letter is for this file's loan: its borrower against the seller, the lender the mortgage requirement names
 * against the letter's text, and its loan number against the requirement's when it gives one. Nothing when none of these can be compared.
 */
export const payoffMatch = (letter: PayoffLetter, text: string, seller: string, requirement: string): { matches: boolean; says: string } | undefined => {
  const lender = lenderOf(requirement);
  const loan = loanNumberOf(requirement);
  const borrower = letter.borrower.value;
  const number = letter.loanNumber.value;
  const wrong: string[] = [];
  const right: string[] = [];
  if (borrower !== null) nameWords(borrower) === nameWords(seller) ? right.push('the borrower is the seller') : wrong.push(`This letter is for borrower ${borrower}, but the seller is ${seller}.`);
  if (lender) phrase(text).includes(phrase(lender)) ? right.push(`it names ${lender}, the lender in the mortgage requirement`) : wrong.push(`This letter does not name ${lender}, the lender in the mortgage requirement.`);
  if (loan && number !== null) digits(loan) === digits(number) ? right.push('the loan number is the one in the mortgage requirement') : wrong.push(`This letter is for loan ${number}, but the mortgage requirement names loan ${loan}.`);
  if (wrong.length) return { matches: false, says: `${wrong.join(' ')} Check it is the right loan.` };
  if (!right.length) return undefined;
  return { matches: true, says: `This letter matches the file: ${right.length > 2 ? `${right.slice(0, -1).join(', ')}, and ${right.at(-1)}` : right.join(' and ')}.` };
};

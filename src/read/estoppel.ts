import { type Read, day, isoDate } from './contract.ts';

export const everies = ['month', 'quarter', 'year'] as const;
export type Every = (typeof everies)[number];

/** What one association's estoppel says: its name, regular dues (dollars and cents) and how often, any special assessment (0 when it says none), the transfer fee and the last day its figures hold (YYYY-MM-DD). */
export type Estoppel = { association: Read<string>; dues: Read<number>; duesEvery: Read<Every>; specialAssessment: Read<number>; transferFee: Read<number>; goodThrough: Read<string> };

const money = String.raw`\$([\d,]+(?:\.\d\d)?)`;
const dollars = (text: string): number => Number(text.replaceAll(',', ''));
const flat = (text: string): string => text.replace(/\s+/g, ' ').trim();
const often: Record<string, Every> = { month: 'month', monthly: 'month', quarter: 'quarter', quarterly: 'quarter', year: 'year', annually: 'year', yearly: 'year' };

/**
 * Reads an HOA estoppel's text. Each value is found by the words associations put beside it, so
 * unpaid balances, capital contributions and preparation fees are never taken for dues or the
 * transfer fee, nor a paid-through date for the good-through date; a value with none of those words is left empty.
 */
export const readEstoppel = (text: string): Estoppel => {
  /** The first pattern that matches gives the whole match as the source and its groups to `value`. */
  const read = <T>(patterns: string[], value: (groups: string[]) => T): Read<T> => {
    for (const pattern of patterns) {
      const match = new RegExp(pattern, 'im').exec(text);
      if (match) return { value: value(match.slice(1)), source: flat(match[0]) };
    }
    return { value: null, source: '' };
  };
  const dues = [String.raw`[^.\n$]*?\b(?:regular (?:periodic )?assessments?|dues)\b[^$\n]{0,40}${money},? (?:(?:per|a|each|every) (month|quarter|year)|payable (monthly|quarterly|annually|yearly))`];
  return {
    association: read([String.raw`^(?:association(?: name)?: )?([A-Z][\w'&,. -]*\bAssociation\b(?:, Inc\.)?)$`], ([name]) => name!),
    dues: read(dues, ([amount]) => dollars(amount!)),
    duesEvery: read(dues, ([, per, payable]) => often[(per ?? payable)!.toLowerCase()]!),
    specialAssessment: read([String.raw`[^.\n]*\bno special assessments?\b[^.\n]*\.?`, String.raw`special assessments?\b[^:\n$]*: none\b`, String.raw`special assessments?\b[^$\n]{0,40}${money}[^\n]*`], ([amount]) => amount ? dollars(amount) : 0),
    transferFee: read([String.raw`transfer fee\b[^$\n]{0,30}${money}[^\n]*`], ([amount]) => dollars(amount!)),
    goodThrough: read([String.raw`[^.\n]*\b(?:good|valid|effective) (?:through|until)(?: date)?:? (${day})`], ([found]) => isoDate(found!)),
  };
};

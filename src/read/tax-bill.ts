import { type Read, flat } from './contract.ts';

/** What a property tax bill says: the tax for the whole year in dollars and cents, the tax year, and whether the year's tax is paid. */
export type TaxBill = { amount: Read<number>; year: Read<number>; paid: Read<boolean> };

const money = String.raw`\$([\d,]+(?:\.\d\d)?)`;

/**
 * Reads a property tax bill's text. Each value is found by the words tax offices put beside it, so an assessed
 * value, an installment or a receipt year is never taken for one; a value with none of those words is left empty.
 */
export const readTaxBill = (text: string): TaxBill => {
  /** The first pattern that matches gives the value from its one group and the whole match as the source. */
  const read = <T>(patterns: string[], value: (found: string) => T): Read<T> => {
    for (const pattern of patterns) {
      const match = new RegExp(pattern.replaceAll(' ', String.raw`\s+`), 'i').exec(text);
      if (match) return { value: value(flat(match[1]!)), source: flat(match[0]) };
    }
    return { value: null, source: '' };
  };
  return {
    amount: read([String.raw`(?:total |gross )?annual (?:property |real estate )?tax(?: amount)?\s*:?\s*${money}`, String.raw`total (?:property |real estate )?tax(?:es)? for the year\s*:?\s*${money}`], found => Number(found.replaceAll(',', ''))),
    year: read([String.raw`tax year\s*:?\s*(\d{4})`, String.raw`\b(\d{4}) (?:notice of )?(?:ad valorem |real estate |property )?tax(?:es)?\b`], Number),
    paid: read([String.raw`(?:payment )?status\s*:?[^\S\n]*(paid|unpaid|not paid|delinquent)\b[^\n]*`, String.raw`\b(paid in full)\b[^\n]*`], found => /^paid/i.test(found)),
  };
};

/** One plain sentence naming what a bill did not say, or nothing when it said everything. */
export const taxBillNote = (bill: TaxBill): string => {
  const missing = ([['amount', 'the annual tax'], ['year', 'the tax year'], ['paid', 'the paid status']] as const).filter(([name]) => bill[name].value === null).map(([, words]) => words);
  if (!missing.length) return '';
  const named = missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)}` : missing[0];
  return `We could not find ${named} on this bill. Enter ${missing.length > 1 ? 'them' : 'it'} below.`;
};

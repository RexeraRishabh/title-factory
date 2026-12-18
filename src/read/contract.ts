/** One value read from a document, with the verbatim text it came from. A value that was not found is null and quotes nothing. */
export type Read<T> = { value: T | null; source: string };

export type Contingency = { name: string; /** YYYY-MM-DD, or null when the contract states none. */ deadline: string | null };

export type Contract = {
  property: Read<string>;
  buyer: Read<string>;
  seller: Read<string>;
  /** Whole dollars. */
  price: Read<number>;
  /** YYYY-MM-DD. */
  closingDate: Read<string>;
  /** Whole dollars. */
  earnestMoney: Read<number>;
  contingencies: Read<Contingency>[];
};

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const day = String.raw`(?:${months.join('|')})\s+\d{1,2},\s+\d{4}|\d{1,2}/\d{1,2}/\d{4}`;
const money = String.raw`\$(\d[\d,]*\d)(?:\.\d\d)?`;

export const flat = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** 'January 4, 2027' or '01/04/2027' as 2027-01-04. */
export const isoDate = (text: string): string => {
  const [first, second, year] = flat(text).split(/[ ,/]+/) as [string, string, string];
  const month = months.findIndex(name => name.toLowerCase() === first.toLowerCase()) + 1 || Number(first);
  return `${year}-${String(month).padStart(2, '0')}-${second.padStart(2, '0')}`;
};
const dollars = (text: string): number => Number(text.replaceAll(',', ''));

/**
 * Reads a purchase contract's text. Rules for the two sample layouts for now: labelled lines
 * ('Purchase Price: $289,500.00') and numbered prose ('The total purchase price is $447,000').
 */
export const readContract = async (text: string): Promise<Contract> => {
  /** The first pattern that matches gives the value from its one group and the whole match as the source. */
  const read = <T>(patterns: string[], value: (found: string) => T): Read<T> => {
    for (const pattern of patterns) {
      const match = new RegExp(pattern, 'm').exec(text);
      if (match) return { value: value(flat(match[1]!)), source: flat(match[0]) };
    }
    return { value: null, source: '' };
  };
  const same = (found: string) => found;
  const clauses = [String.raw`^([A-Z][\w' ]*) Contingency: [^.]*\.`, String.raw`^\([a-z]\) ([^.]+)\. [^.]*\.`].flatMap(pattern => [...text.matchAll(new RegExp(pattern, 'gm'))]);
  return {
    property: read([String.raw`^Property Address: (.+)$`, String.raw`real\s+property\s+located\s+at\s+([^(]+?)\s+\(the\s+"Property"\)`], same),
    buyer: read([String.raw`^Buyer: (.+)$`, String.raw`\("Seller"\)\s+and\s+([^(]+?)\s+\("Buyer"\)`], same),
    seller: read([String.raw`^Seller: (.+)$`, String.raw`between\s+([^(]+?)\s+\("Seller"\)`], same),
    price: read([String.raw`^Purchase Price: ${money}`, String.raw`The\s+total\s+purchase\s+price\s+is\s+${money}`], dollars),
    closingDate: read([String.raw`^Closing Date: (${day})`, String.raw`Closing\s+will\s+take\s+place\s+on\s+or\s+before\s+(${day})`], isoDate),
    earnestMoney: read([String.raw`^Earnest Money Deposit: ${money}`, String.raw`Buyer\s+will\s+deposit\s+${money}\s+as\s+earnest\s+money`], dollars),
    contingencies: clauses.map(clause => {
      const deadline = new RegExp(day).exec(clause[0]);
      return { value: { name: flat(clause[1]!), deadline: deadline && isoDate(deadline[0]) }, source: flat(clause[0]) };
    }),
  };
};

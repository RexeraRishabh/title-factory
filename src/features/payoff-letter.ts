import { type Feature, formOf, redirect, uploaded } from '../feature.ts';
import { pdfText } from '../read/pdf.ts';
import { type PayoffLetter, payoffMatch, readPayoff } from '../read/payoff.ts';
import { fileAt, tasks } from '../store.ts';
import { type ConfirmedPayoff, type Payoff, payoffShortfall, type Task } from '../tasks.ts';
import type { File } from '../files.ts';
import { date, escape, list as words, money } from '../pages/layout.ts';

const samplePayoff = new URL('../../data/samples/payoff/first-federal.pdf', import.meta.url);

/** Said once, on the payoff task, when a payoff runs out before closing. */
const expiry = (file: File, payoff: ConfirmedPayoff): string => {
  const short = payoffShortfall(file, payoff);
  return short ? `<p class="problem">This payoff expires ${short.days} ${short.days === 1 ? 'day' : 'days'} before closing. ${short.days === 1 ? 'That 1 day adds' : `Those ${short.days} days add`} ${money(short.cost)} at ${money(payoff.perDiem)} a day. Ask the lender for a new payoff letter.</p>\n` : '';
};

/** The loan number and borrower beside the letter text they came from, a note for any not found, and one line saying whether the letter is for this file's loan. */
const letterFor = (file: File, task: Task, { letter, text }: Payoff): string => {
  const parts = [['loanNumber', 'Loan number', 'the loan number'], ['borrower', 'Borrower', 'the borrower']] as const;
  const missing = parts.filter(([name]) => letter[name].value === null).map(([, , name]) => name);
  const check = payoffMatch(letter, text, file.seller, task.source);
  return [
    ...parts.filter(([name]) => letter[name].value !== null).map(([name, label]) => `<div class="loan-line"><b>${label}: ${escape(letter[name].value!)}</b><span>From the letter: “${escape(letter[name].source)}”</span></div>`),
    missing.length ? `<p class="notice">We could not find ${words(missing)} in this letter. Check ${missing.length > 1 ? 'them' : 'it'} against the file yourself.</p>` : '',
    check ? `<p class="${check.matches ? 'loan-match' : 'problem'}">${escape(check.says)}</p>` : '',
  ].filter(Boolean).map(line => `${line}\n`).join('');
};

/** The letter's itemized lines beside the letter text they came from, then one line saying whether they add up to the stated total, to the cent. Nothing when the letter itemizes nothing; no sum line when it states no total. */
const itemized = ({ lines, amount }: PayoffLetter): string => {
  if (!lines.length) return '';
  const sum = lines.reduce((cents, line) => cents + Math.round(line.amount * 100), 0);
  const off = amount.value === null ? null : Math.abs(sum - Math.round(amount.value * 100));
  return [
    ...lines.map(line => `<div class="payoff-line"><b>${escape(line.label)}: ${money(line.amount)}</b><span>From the letter: “${escape(line.source)}”</span></div>`),
    off === null ? '' : off === 0 ? '<p class="loan-match">The lines add up to the total.</p>' : `<p class="problem">The lines add up to ${money(sum / 100)}, which is ${money(off / 100)} off the stated total. Check the letter.</p>`,
  ].filter(Boolean).map(line => `${line}\n`).join('');
};

/** The payoff task a request's address names, with the file's address. */
const payoffTask = (match: RegExpMatchArray): { task?: Task; address: string } => {
  const file = fileAt(match[1]!);
  return { task: file && tasks.get(file.id)?.[Number(match[2])], address: `/files/${match[1]}` };
};

export const payoffLetter: Feature = {
  name: 'Payoff letter',
  routes: [
    {
      method: 'POST', pattern: /^\/files\/([^/]+)\/tasks\/(\d+)\/payoff$/, example: '/files/1004/tasks/2/payoff', handle: async (request, response, match) => {
        const { task, address } = payoffTask(match);
        if (task?.kind !== 'payoff') return;
        const text = await pdfText(await uploaded(await formOf(request), 'letter', samplePayoff)).catch(() => null);
        if (text === null) return redirect(response, `${address}?problem=unreadable-letter`);
        task.payoff = { letter: readPayoff(text), text };
        redirect(response, address);
      },
    },
    {
      method: 'POST', pattern: /^\/files\/([^/]+)\/tasks\/(\d+)\/payoff\/confirm$/, example: '/files/1004/tasks/2/payoff/confirm', handle: async (request, response, match) => {
        const { task, address } = payoffTask(match);
        if (!task?.payoff) return;
        const form = await formOf(request);
        const text = (name: string) => String(form.get(name) ?? '').trim();
        const cents = (name: string) => text(name) ? Math.round(Number(text(name)) * 100) / 100 : NaN;
        const values = { amount: cents('amount'), goodThrough: text('goodThrough'), perDiem: cents('perDiem') };
        const { letter } = task.payoff;
        if (values.amount > 0 && /^\d{4}-\d\d-\d\d$/.test(values.goodThrough) && values.perDiem >= 0) task.payoff.confirmed = { ...values, corrected: (['amount', 'goodThrough', 'perDiem'] as const).filter(name => values[name] !== letter[name].value) };
        redirect(response, address);
      },
    },
  ],
  problems: { 'unreadable-letter': 'We could not read this file as a PDF, so no payoff was read. Choose the payoff letter PDF.' },
  /** Each confirmed payoff, among the facts at the top. */
  facts: ({ tasks }) => tasks.flatMap(task => task.payoff?.confirmed ?? []).map(payoff => ['Payoff', `${money(payoff.amount)} good through ${date(payoff.goodThrough)}, then ${money(payoff.perDiem)} a day`]),
  styles: `
  .loan-line, .payoff-line { margin: 8px 0 0; }
  .loan-line span, .payoff-line span { display: block; color: var(--quiet); font-size: 14px; overflow-wrap: anywhere; }
  .loan-match { margin: 16px 0 0; }`,
  /** A payoff task's letter: its loan number, borrower and whether they match the file, then the values to check beside the letter's text, or the confirmed values, then the upload. */
  taskPart: ({ file, tasks, address }, task) => {
    if (task.kind !== 'payoff') return '';
    const at = `${address}/tasks/${tasks.indexOf(task)}/payoff`;
    const number = tasks.indexOf(task);
    const { letter, confirmed } = task.payoff ?? {};
    const parts = [['amount', 'Payoff amount', 'the payoff amount'], ['goodThrough', 'Good through', 'the good-through date'], ['perDiem', 'Per diem', 'the per diem']] as const;
    const quote = (lead: string, source: string) => source && `${lead}: “${escape(source)}”`;
    const missing = letter ? parts.filter(([name]) => letter[name].value === null).map(([, , name]) => name) : [];
    const field = (name: 'amount' | 'goodThrough' | 'perDiem', label: string, attributes: string) => `<div class="field"><label for="${name}-${number}">${label}</label><input id="${name}-${number}" name="${name}" ${attributes} required value="${letter![name].value ?? ''}">${letter![name].source && `<p class="source">${quote('From the letter', letter![name].source)}</p>`}</div>`;
    const shown = { amount: confirmed && money(confirmed.amount), goodThrough: confirmed && date(confirmed.goodThrough), perDiem: confirmed && money(confirmed.perDiem) };
    return `${task.payoff ? letterFor(file, task, task.payoff) : ''}${confirmed ? `${parts.map(([name, label]) => {
      const corrected = confirmed.corrected.includes(name);
      const source = quote(corrected ? 'The letter says' : 'From the letter', letter![name].source);
      return `<div class="read"><b>${label}: ${shown[name]}</b>${corrected ? ' <em>Corrected by a person</em>' : ''}${source && `<span>${source}</span>`}</div>${name === 'amount' ? `\n${itemized(letter!).trimEnd()}` : ''}`;
    }).join('\n')}
${expiry(file, confirmed)}` : letter ? `<form method="post" action="${at}/confirm">${missing.length ? `
<p class="notice">We could not find ${words(missing)} in this letter. Type ${missing.length > 1 ? 'them' : 'it'} below.</p>` : ''}
${field('amount', 'Payoff amount ($)', 'type="number" min="0.01" step="0.01"')}
${itemized(letter)}${field('goodThrough', 'Good through', 'type="date"')}
${field('perDiem', 'Per diem ($ a day)', 'type="number" min="0" step="0.01"')}
<p class="actions"><button>Confirm payoff</button></p>
</form>
` : ''}<form method="post" action="${at}" enctype="multipart/form-data">
<label for="letter-${number}">${letter ? 'New payoff letter PDF' : 'Payoff letter PDF'}</label><input id="letter-${number}" type="file" name="letter" accept="application/pdf" required>
<p class="actions"><button>Read payoff letter</button><button name="sample" value="1" formnovalidate class="quiet">Use the sample payoff letter</button></p>
</form>
`;
  },
};

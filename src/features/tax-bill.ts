import { type Feature, formOf, redirect, uploaded } from '../feature.ts';
import { pdfText } from '../read/pdf.ts';
import { readTaxBill, taxBillNote } from '../read/tax-bill.ts';
import { fileAt, tasks } from '../store.ts';
import type { Task } from '../tasks.ts';
import { escape, money } from '../pages/layout.ts';

const sampleBill = new URL('../../data/samples/tax-bill/montgomery-county.pdf', import.meta.url);

const paidWords = (paid: boolean) => paid ? 'Paid' : 'Not paid';

/** The property tax task a request's address names, with the file's address. */
const taxTask = (match: RegExpMatchArray): { task?: Task; address: string } => {
  const file = fileAt(match[1]!);
  return { task: file && tasks.get(file.id)?.[Number(match[2])], address: `/files/${match[1]}` };
};

export const taxBill: Feature = {
  name: 'Tax bill',
  routes: [
    {
      method: 'POST', pattern: /^\/files\/([^/]+)\/tasks\/(\d+)\/tax-bill$/, example: '/files/1004/tasks/4/tax-bill', handle: async (request, response, match) => {
        const { task, address } = taxTask(match);
        if (task?.kind !== 'taxes') return;
        const text = await pdfText(await uploaded(await formOf(request), 'bill', sampleBill)).catch(() => null);
        if (text === null) return redirect(response, `${address}?problem=unreadable-tax-bill`);
        task.taxBill = { bill: readTaxBill(text) };
        redirect(response, address);
      },
    },
    {
      method: 'POST', pattern: /^\/files\/([^/]+)\/tasks\/(\d+)\/tax-bill\/confirm$/, example: '/files/1004/tasks/4/tax-bill/confirm', handle: async (request, response, match) => {
        const { task, address } = taxTask(match);
        if (!task?.taxBill) return;
        const form = await formOf(request);
        const text = (name: string) => String(form.get(name) ?? '').trim();
        const values = { amount: text('amount') ? Math.round(Number(text('amount')) * 100) / 100 : NaN, year: Number(text('year')), paid: text('paid') === 'paid' };
        const { bill } = task.taxBill;
        if (values.amount > 0 && /^\d{4}$/.test(text('year')) && ['paid', 'unpaid'].includes(text('paid'))) task.taxBill.confirmed = { ...values, corrected: (['amount', 'year', 'paid'] as const).filter(name => values[name] !== bill[name].value) };
        redirect(response, address);
      },
    },
  ],
  problems: { 'unreadable-tax-bill': 'We could not read this file as a PDF, so no tax bill was read. Choose the tax bill PDF.' },
  /** Each confirmed tax bill, among the facts at the top. */
  facts: ({ tasks }) => tasks.flatMap(task => task.taxBill?.confirmed ?? []).map(({ amount, year, paid }) => ['Property tax', `${money(amount)} for ${year}, ${paidWords(paid).toLowerCase()}`]),
  styles: `
  .paid-choice { margin: 0; padding: 0; border: 0; }
  .paid-choice legend { padding: 0; font-weight: 600; }
  .paid-choice label { display: inline-flex; align-items: center; gap: 6px; margin: 8px 24px 0 0; font-weight: 400; }
  .paid-choice input { width: auto; }`,
  /** A property tax task's bill: the values to check beside the bill's text, or the confirmed values, then the upload. */
  taskPart: ({ tasks, address }, task) => {
    if (task.kind !== 'taxes') return '';
    const number = tasks.indexOf(task);
    const at = `${address}/tasks/${number}/tax-bill`;
    const { bill, confirmed } = task.taxBill ?? {};
    const from = (lead: string, source: string) => source && `${lead}: “${escape(source)}”`;
    const field = (name: 'amount' | 'year', label: string, attributes: string) => `<div class="field"><label for="tax-${name}-${number}">${label}</label><input id="tax-${name}-${number}" name="${name}" ${attributes} required value="${bill![name].value ?? ''}">${bill![name].source && `<p class="source">${from('From the bill', bill![name].source)}</p>`}</div>`;
    const choice = (value: 'paid' | 'unpaid', paid: boolean) => `<label><input type="radio" name="paid" value="${value}"${bill!.paid.value === paid ? ' checked' : ''} required>${paidWords(paid)}</label>`;
    const note = bill && taxBillNote(bill);
    const parts = [['amount', 'Annual tax'], ['year', 'Tax year'], ['paid', 'Paid status']] as const;
    const shown = confirmed && { amount: money(confirmed.amount), year: String(confirmed.year), paid: paidWords(confirmed.paid) };
    return `${confirmed && shown ? `${parts.map(([name, label]) => {
      const corrected = confirmed.corrected.includes(name);
      const source = from(corrected ? 'The bill says' : 'From the bill', bill![name].source);
      return `<div class="read"><b>${label}: ${shown[name]}</b>${corrected ? ' <em>Corrected by a person</em>' : ''}${source && `<span class="source">${source}</span>`}</div>`;
    }).join('\n')}
` : bill ? `<form method="post" action="${at}/confirm">${note ? `
<p class="notice">${note}</p>` : ''}
${field('amount', 'Annual tax ($)', 'type="number" min="0.01" step="0.01"')}
${field('year', 'Tax year', 'type="number" min="1900" max="2999" step="1"')}
<div class="field"><fieldset class="paid-choice"><legend>Paid status</legend>${choice('paid', true)}${choice('unpaid', false)}</fieldset>${bill.paid.source && `<p class="source">${from('From the bill', bill.paid.source)}</p>`}</div>
<p class="actions"><button>Confirm tax bill</button></p>
</form>
` : ''}<form method="post" action="${at}" enctype="multipart/form-data">
<label for="tax-bill-${number}">${bill ? 'New tax bill PDF' : 'Tax bill PDF'}</label><input id="tax-bill-${number}" type="file" name="bill" accept="application/pdf" required>
<p class="actions"><button>Read tax bill</button><button name="sample" value="1" formnovalidate class="quiet">Use the sample tax bill</button></p>
</form>
`;
  },
};

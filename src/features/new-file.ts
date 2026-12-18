import { type Feature, formOf, html, redirect, uploaded } from '../feature.ts';
import { pdfText } from '../read/pdf.ts';
import { type Contract, type Read, readContract } from '../read/contract.ts';
import { openFile } from '../store.ts';
import { escape, layout, list } from '../pages/layout.ts';

const sampleContract = new URL('../../data/samples/contract/linden-avenue.pdf', import.meta.url);

const newFilePage = (): string => layout('New file from contract — Clear to Close', `<p><a href="/">All files</a></p>
<h1>New file from contract</h1>
<p>Choose the purchase contract. You check what we read before the file is created.</p>
<form method="post" enctype="multipart/form-data">
<div class="field"><label for="contract">Contract PDF</label><input id="contract" type="file" name="contract" accept="application/pdf" required></div>
<p class="actions"><button>Read contract</button><button name="sample" value="1" formnovalidate class="quiet">Use the sample contract</button></p>
</form>`);

/** The read contract as an editable form: each value beside the contract text it came from, and one line naming what was not read. It carries the ISO time the contract was added through to the confirm. */
const confirmPage = (contract: Contract, contractAddedAt: string): string => {
  const { contingencies, ...fields } = contract;
  const missing = [
    ...([['property', 'the property address'], ['buyer', 'the buyer'], ['seller', 'the seller'], ['price', 'the price'], ['closingDate', 'the closing date'], ['earnestMoney', 'the earnest money']] as const).filter(([field]) => fields[field].value === null).map(([, words]) => words),
    ...(contingencies.length ? contingencies.filter(read => !read.value!.deadline).map(read => `the ${escape(read.value!.name)} deadline`) : ['the contingencies']),
  ];
  const nothingRead = !contingencies.length && Object.values(fields).every(read => read.value === null);
  const notice = nothingRead ? 'We could not read this file as a contract PDF. Type the details below, or <a href="/files/new">choose another file</a>.'
    : missing.length ? `We could not find ${list(missing)} in this contract. Type ${missing.length > 1 ? 'them' : 'it'} below.` : '';
  const quote = (source: string) => source && `<p class="source">From the contract: “${escape(source)}”</p>`;
  const input = (id: string, name: string, label: string, value: string | number | null, attributes: string) => `<label for="${id}">${label}</label><input id="${id}" name="${name}" ${attributes} value="${escape(String(value ?? ''))}">`;
  const field = (name: keyof typeof fields, label: string, attributes: string) => `<div class="field">${input(name, name, label, (fields[name] as Read<string | number>).value, attributes)}${quote(fields[name].source)}</div>`;
  const rows = contingencies.length ? contingencies : [{ value: { name: '', deadline: null }, source: '' }];
  return layout('Check the contract details — Clear to Close', `<p><a href="/">All files</a></p>
<h1>Check the contract details</h1>
${notice && `<p class="notice">${notice}</p>`}
<form method="post" action="/files">
<input type="hidden" name="contractAddedAt" value="${escape(contractAddedAt)}">
${field('property', 'Property address', 'required')}
${field('buyer', 'Buyer', 'required')}
${field('seller', 'Seller', 'required')}
${field('price', 'Price ($)', 'type="number" min="1" step="1" required')}
${field('closingDate', 'Closing date', 'type="date" required')}
${field('earnestMoney', 'Earnest money ($)', 'type="number" min="0" step="1"')}
${rows.map((read, index) => `<div class="field pair">
<div>${input(`contingency${index + 1}`, 'contingency', `Contingency ${index + 1}`, read.value!.name, '')}</div>
<div>${input(`deadline${index + 1}`, 'deadline', `Deadline ${index + 1}`, read.value!.deadline, 'type="date"')}</div>
${quote(read.source)}</div>`).join('\n')}
<p class="actions"><button>Create file</button></p>
</form>`);
};

export const newFile: Feature = {
  name: 'New file from contract',
  routes: [
    { method: 'GET', pattern: /^\/files\/new$/, example: '/files/new', handle: (request, response) => html(response, 200, newFilePage()) },
    {
      method: 'POST', pattern: /^\/files\/new$/, example: '/files/new', handle: async (request, response) => {
        const contractAddedAt = new Date().toISOString();
        const bytes = await uploaded(await formOf(request), 'contract', sampleContract);
        html(response, 200, confirmPage(await readContract(await pdfText(bytes).catch(() => '')), contractAddedAt));
      },
    },
    {
      method: 'POST', pattern: /^\/files$/, example: '/files', handle: async (request, response) => {
        const form = await formOf(request);
        const text = (name: string) => String(form.get(name) ?? '').trim();
        const details = { property: text('property'), buyer: text('buyer'), seller: text('seller'), price: Math.round(Number(text('price'))), closingDate: text('closingDate'), contractAddedAt: text('contractAddedAt') };
        if (!details.property || !details.buyer || !details.seller || !(details.price > 0) || !/^\d{4}-\d\d-\d\d$/.test(details.closingDate) || !(Date.parse(details.contractAddedAt) <= Date.now())) return redirect(response, '/files/new');
        const deadlines = form.getAll('deadline').map(String);
        redirect(response, `/files/${openFile({
          ...details,
          ...(text('earnestMoney') && { earnestMoney: Math.round(Number(text('earnestMoney'))) }),
          contingencies: form.getAll('contingency').map((name, index) => ({ name: String(name).trim(), deadline: deadlines[index] || null })).filter(contingency => contingency.name),
        }).id}`);
      },
    },
  ],
  /** How long the file took to create from its contract, when it was. */
  fileSection: ({ file }) => {
    const seconds = file.contractAddedAt && file.confirmedAt ? Math.floor((Date.parse(file.confirmedAt) - Date.parse(file.contractAddedAt)) / 1000) : undefined;
    return seconds === undefined ? '' : `
<p>Created from contract in ${Math.floor(seconds / 60)} min ${seconds % 60} s</p>`;
  },
};

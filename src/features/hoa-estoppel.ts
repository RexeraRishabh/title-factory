import { readFileSync } from 'node:fs';
import { type Feature, formOf, redirect } from '../feature.ts';
import { pdfText } from '../read/pdf.ts';
import { everies, readEstoppel } from '../read/estoppel.ts';
import { fileAt, tasks } from '../store.ts';
import { daysShort, type EstoppelRecord, estoppelValues, hoaTotals, type Role, roles, type Task } from '../tasks.ts';
import type { File } from '../files.ts';
import { date, escape, list as words, money } from '../pages/layout.ts';

/** The sample estoppels a closer can try: the neighbourhood association's, and its master association's. */
const sampleEstoppels = { sub: new URL('../../data/samples/estoppel/maple-commons.pdf', import.meta.url), master: new URL('../../data/samples/estoppel/olentangy-master.pdf', import.meta.url) };

const named = (record: EstoppelRecord) => estoppelValues(record).association ?? 'Association not named';

/** Said once, on a confirmed estoppel's record, when its figures run out before closing. */
const expiry = (file: File, goodThrough: string): string => {
  const days = daysShort(file, goodThrough);
  return days > 0 ? `<p class="problem">This estoppel expires ${days} ${days === 1 ? 'day' : 'days'} before closing. Order a new estoppel from the association.</p>\n` : '';
};

/** The HOA task a request's address names, with the file's address. */
const hoaTask = (match: RegExpMatchArray): { task?: Task; address: string } => {
  const file = fileAt(match[1]!);
  return { task: file && tasks.get(file.id)?.[Number(match[2])], address: `/files/${match[1]}` };
};

export const hoaEstoppel: Feature = {
  name: 'HOA estoppel',
  routes: [
    {
      method: 'POST', pattern: /^\/files\/([^/]+)\/tasks\/(\d+)\/estoppel$/, example: '/files/1004/tasks/1/estoppel', handle: async (request, response, match) => {
        const { task, address } = hoaTask(match);
        if (task?.kind !== 'hoa') return;
        const form = await formOf(request);
        const upload = form.get('estoppel');
        const bytes = form.has('sample') ? readFileSync(sampleEstoppels[form.get('sample') === 'master' ? 'master' : 'sub']) : upload instanceof Blob ? new Uint8Array(await upload.arrayBuffer()) : new Uint8Array();
        const text = await pdfText(bytes).catch(() => null);
        if (text === null) return redirect(response, `${address}?problem=unreadable-estoppel`);
        const read = readEstoppel(text);
        // A good-through date alone is not an estoppel: payoff letters state one too.
        if (Object.entries(read).every(([field, value]) => field === 'goodThrough' || value.value === null)) return redirect(response, `${address}?problem=not-estoppel`);
        // One record per association: reading an association's estoppel again replaces its record in place.
        const records = task.estoppels ??= [];
        const same = records.findIndex(record => read.association.value !== null && record.read.association.value === read.association.value);
        // An estoppel says its role when the association's name does: a master association, or a sub-association.
        const role: Role | undefined = /\bmaster\b/i.test(read.association.value ?? '') ? 'master' : /\bsub-?association\b/i.test(read.association.value ?? '') ? 'sub' : undefined;
        records.splice(same < 0 ? records.length : same, same < 0 ? 0 : 1, { read, ...(role && { role }) });
        redirect(response, address);
      },
    },
    {
      method: 'POST', pattern: /^\/files\/([^/]+)\/tasks\/(\d+)\/estoppels\/(\d+)\/confirm$/, example: '/files/1004/tasks/1/estoppels/0/confirm', handle: async (request, response, match) => {
        const { task, address } = hoaTask(match);
        const record = task?.estoppels?.[Number(match[3])];
        if (!record) return;
        const form = await formOf(request);
        const text = (name: string) => String(form.get(name) ?? '').trim();
        const amount = (name: string) => text(name) !== '' && Number(text(name)) >= 0 ? Math.round(Number(text(name)) * 100) / 100 : null;
        const [association, duesEvery, dues, specialAssessment, transferFee, goodThrough] = [text('association'), everies.find(every => every === text('duesEvery')), amount('dues'), amount('specialAssessment'), amount('transferFee'), text('goodThrough')];
        const role = text('role') in roles ? text('role') as Role : record.role;
        if (association && duesEvery && dues !== null && specialAssessment !== null && transferFee !== null && /^\d{4}-\d\d-\d\d$/.test(goodThrough) && role) {
          record.role = role;
          const checked = { association, dues, duesEvery, specialAssessment, transferFee, goodThrough };
          record.confirmed = { ...checked, corrected: (Object.keys(checked) as (keyof typeof checked)[]).filter(name => checked[name] !== record.read[name].value) };
        }
        redirect(response, address);
      },
    },
  ],
  problems: {
    'unreadable-estoppel': 'We could not read this file as a PDF, so no estoppel was read. Choose the estoppel PDF.',
    'not-estoppel': 'This document does not look like an HOA estoppel, so no record was added. Choose the estoppel.',
  },
  /** Each association with a special assessment, said once above the tasks so it is seen as soon as the estoppel is read. */
  fileSection: ({ tasks }) => tasks.flatMap(task => task.estoppels ?? []).filter(record => estoppelValues(record).specialAssessment)
    .map(record => `<p class="problem">${escape(named(record))} has a ${money(estoppelValues(record).specialAssessment!)} special assessment on this home. Agree who pays it before closing.</p>\n`).join(''),
  /** An HOA task's estoppels: one record per association, a form to check until confirmed, then the upload for the next one. */
  taskPart: ({ file, tasks, address }, task) => {
    if (task.kind !== 'hoa') return '';
    const at = `${address}/tasks/${tasks.indexOf(task)}`;
    const records = task.estoppels ?? [];
    const fields = [['association', 'Association', 'the association name'], ['dues', 'Regular dues', 'the regular dues'], ['duesEvery', 'How often', 'how often dues are paid'], ['specialAssessment', 'Special assessment', 'the special assessment'], ['transferFee', 'Transfer fee', 'the transfer fee'], ['goodThrough', 'Good through', 'the good-through date']] as const;
    const record = ({ record, number }: { record: EstoppelRecord; number: number }): string => {
      const name = named(record);
      const values = estoppelValues(record);
      const id = (field: string) => `${field}-${tasks.indexOf(task)}-${number}`;
      const quote = (field: keyof typeof record.read) => record.read[field].source && `<p class="source">From the estoppel: “${escape(record.read[field].source)}”</p>`;
      const callout = values.specialAssessment ? `<p class="problem">Special assessment: ${money(values.specialAssessment)}</p>\n` : '';
      if (record.confirmed) {
        const { confirmed } = record;
        const shown = { dues: `${money(confirmed.dues)} a ${confirmed.duesEvery}`, specialAssessment: confirmed.specialAssessment ? money(confirmed.specialAssessment) : 'None', transferFee: money(confirmed.transferFee), goodThrough: date(confirmed.goodThrough) };
        return `<section class="estoppel">
<h3>${escape(name)}</h3>
<p class="role">${roles[record.role!]}</p>
${callout}${(['dues', 'specialAssessment', 'transferFee', 'goodThrough'] as const).map(field => {
          const corrected = confirmed.corrected.includes(field) || (field === 'dues' && confirmed.corrected.includes('duesEvery'));
          return `<div class="read"><b>${fields.find(([each]) => each === field)![1]}: ${shown[field]}</b>${corrected ? ' <em>Corrected by a person</em>' : ''}${quote(field)}</div>`;
        }).join('\n')}
${expiry(file, confirmed.goodThrough)}</section>`;
      }
      const missing = fields.filter(([field]) => record.read[field].value === null).map(([, , words]) => words);
      const input = (field: 'association' | 'dues' | 'specialAssessment' | 'transferFee' | 'goodThrough', label: string, attributes: string) =>
        `<label for="${id(field)}">${label}</label><input id="${id(field)}" name="${field}" aria-label="${label.replace(' ($)', '')} for ${escape(name)}" ${attributes} required value="${escape(String(values[field] ?? ''))}">`;
      const amount = 'type="number" min="0" step="0.01"';
      // A role the estoppel gave is shown and kept; otherwise the closer confirms the record as one or the other.
      const confirm = record.role
        ? `<button aria-label="Confirm estoppel: ${escape(name)}">Confirm estoppel</button>`
        : (['sub', 'master'] as const).map(role => `<button name="role" value="${role}" aria-label="Confirm as ${roles[role].toLowerCase()}: ${escape(name)}"${role === 'master' ? ' class="quiet"' : ''}>Confirm as ${roles[role].toLowerCase()}</button>`).join('');
      return `<section class="estoppel">
<h3>${escape(name)}</h3>
${record.role ? `<p class="role">${roles[record.role]}</p>\n` : ''}${callout}<form method="post" action="${at}/estoppels/${number}/confirm">${missing.length ? `
<p class="notice">We could not find ${words(missing)} in this estoppel. Type ${missing.length > 1 ? 'them' : 'it'} below.</p>` : ''}
<div class="field">${input('association', 'Association', '')}${quote('association')}</div>
<div class="field pair"><div>${input('dues', 'Regular dues ($)', amount)}</div><div><label for="${id('duesEvery')}">How often</label><select id="${id('duesEvery')}" name="duesEvery" required>
${values.duesEvery ? '' : '<option value="" selected>Choose</option>\n'}${everies.map(every => `<option value="${every}"${every === values.duesEvery ? ' selected' : ''}>Every ${every}</option>`).join('\n')}
</select></div>${quote('dues')}</div>
<div class="field">${input('specialAssessment', 'Special assessment ($)', amount)}${quote('specialAssessment')}</div>
<div class="field">${input('transferFee', 'Transfer fee ($)', amount)}${quote('transferFee')}</div>
<div class="field">${input('goodThrough', 'Good through', 'type="date"')}${quote('goodThrough')}</div>
<p class="actions">${confirm}</p>
</form>
</section>`;
    };
    // The master association first, then the rest, each in the order added; a record keeps its number in its address.
    const listed = records.map((record, number) => ({ record, number })).sort((a, b) => Number(b.record.role === 'master') - Number(a.record.role === 'master'));
    const totals = hoaTotals(records);
    const totalLine = totals ? `<p class="totals">${[
      `Across ${totals.count} associations: ${money(totals.dues)} a month in regular dues, ${money(totals.specialAssessments)} in special assessments and ${money(totals.transferFees)} in transfer fees.`,
      totals.converted.length ? `${words(totals.converted.map((each, at) => `${money(each.dues)} a ${each.every}${at ? ' as' : ' is counted as'} ${money(each.monthly)} a month`))}.` : '',
      totals.unconfirmed.length ? `${escape(words(totals.unconfirmed))} ${totals.unconfirmed.length > 1 ? 'are' : 'is'} not counted until ${totals.unconfirmed.length > 1 ? 'they are' : 'it is'} confirmed.` : '',
    ].filter(Boolean).join(' ')}</p>\n` : '';
    return `${totalLine}${listed.map(record).join('\n')}
<form method="post" action="${at}/estoppel" enctype="multipart/form-data">
<label for="estoppel-${tasks.indexOf(task)}">${records.length ? 'Another association\'s estoppel PDF' : 'Estoppel PDF, one per association'}</label><input id="estoppel-${tasks.indexOf(task)}" type="file" name="estoppel" accept="application/pdf" required>
<p class="actions"><button>Read estoppel</button><button name="sample" value="sub" formnovalidate class="quiet">Use the sample estoppel</button><button name="sample" value="master" formnovalidate class="quiet">Use the sample master association estoppel</button></p>
</form>
`;
  },
  styles: `
  .estoppel { margin: 12px 0 0; padding: 12px; border: 1px solid var(--line); border-radius: 6px; }
  .estoppel h3 { margin: 0; font-size: 16px; overflow-wrap: anywhere; }
  .estoppel .role { margin: 2px 0 0; color: var(--quiet); }
  .totals { margin: 12px 0 0; font-weight: 600; overflow-wrap: anywhere; }`,
};

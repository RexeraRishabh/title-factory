import { statuses } from '../files.ts';
import { type Feature, type FilePage, formOf, redirect, uploaded } from '../feature.ts';
import { pdfText } from '../read/pdf.ts';
import { readCommitment } from '../read/commitment.ts';
import { fileAt, revisions, tasks } from '../store.ts';
import { owners, payoffShortfall, reviseTasks, type Task } from '../tasks.ts';
import { date, escape } from '../pages/layout.ts';
import { features } from './index.ts';

const sampleCommitment = new URL('../../data/samples/commitment/maple-street.pdf', import.meta.url);
const revisedSample = new URL('../../data/samples/commitment/maple-street-revised.pdf', import.meta.url);

/** What the last revised commitment changed, said once until dismissed. */
const revisionSummary = ({ file, address }: FilePage): string => {
  const revision = revisions.get(file.id);
  if (!revision) return '';
  const { kept, added, dropped } = revision;
  const line = (lead: string, titles: string[]) => titles.map(title => `\n<p>${lead}: ${escape(title)}</p>`).join('');
  return `<div class="notice revision">
<p><strong>The revised commitment keeps ${kept} ${kept === 1 ? 'requirement' : 'requirements'}, adds ${added.length} and drops ${dropped.length}.</strong></p>${line('Added', added)}${line('Dropped', dropped)}
<form method="post" action="${address}/revision/dismiss"><button class="quiet">Dismiss</button></form>
</div>
`;
};

/** The tasks still blocking closing, then those done, each with its owner, due date, source and every feature's part. */
const taskList = (page: FilePage): string => {
  const { file, tasks, address } = page;
  const open = tasks.filter(task => !task.done);
  const done = tasks.filter(task => task.done);
  const next = open[0];
  const item = (task: Task): string => {
    const days = task.daysBeforeClosing;
    const [change, word] = task.done ? ['reopen', 'Reopen'] : ['done', 'Mark done'];
    return `<li class="task">
<strong>${task === next ? '<em class="next">Next step:</em> ' : ''}${escape(task.title)}</strong>${task.kind === 'needs-review' ? ' <em>Needs review</em>' : ''}
<span>Due ${date(task.due)} · ${days} ${days === 1 ? 'day' : 'days'} before closing · ${owners[task.owner]}</span>
<p>${escape(task.explanation)}</p>
<span>From the commitment: <q>${escape(task.source)}</q></span>
${features.map(feature => feature.taskPart?.(page, task) ?? '').join('')}<form method="post" action="${address}/tasks/${tasks.indexOf(task)}/${change}"><button class="quiet" aria-label="${word}: ${escape(task.title)}">${word}</button></form>
</li>`;
  };
  /** The first five rows, with the rest behind a count that expands, open when it hides a payoff to check or one that expires before closing. */
  const list = (rows: Task[]): string => `<ul>
${rows.slice(0, 5).map(item).join('\n')}
</ul>${rows.length > 5 ? `
<details${rows.slice(5).some(task => task.payoff && (!task.payoff.confirmed || payoffShortfall(file, task.payoff.confirmed))) ? ' open' : ''}><summary>Show ${rows.length - 5} more</summary>
<ul>
${rows.slice(5).map(item).join('\n')}
</ul>
</details>` : ''}`;
  return tasks.length ? `${next ? `<h2>${open.length} ${open.length === 1 ? 'thing still blocks' : 'things still block'} closing</h2>
${list(open)}` : `<p class="notice clear">Nothing is blocking this file.${file.status === 'clear-to-close' ? ' Clear to close.' : ''}</p>`}${done.length ? `
<h2>Done (${done.length})</h2>
<div class="finished">
${list(done)}
</div>` : ''}
` : '';
};

export const commitmentTasks: Feature = {
  name: 'Commitment tasks',
  routes: [
    {
      method: 'POST', pattern: /^\/files\/([^/]+)\/commitment$/, example: '/files/1001/commitment', handle: async (request, response, match) => {
        const file = fileAt(match[1]!);
        if (!file) return;
        const address = `/files/${match[1]}`;
        const form = await formOf(request);
        const text = await pdfText(await uploaded(form, 'commitment', form.get('sample') === 'revised' ? revisedSample : sampleCommitment)).catch(() => null);
        const requirements = text === null ? null : readCommitment(text);
        if (!requirements) return redirect(response, `${address}?problem=${text === null ? 'unreadable' : 'no-requirements'}`);
        const before = tasks.get(file.id) ?? [];
        const revised = reviseTasks(file, before, requirements);
        tasks.set(file.id, revised.tasks);
        if (before.length) revisions.set(file.id, { kept: revised.kept, added: revised.added.map(task => task.title), dropped: revised.dropped.map(task => task.title) });
        else revisions.delete(file.id);
        if (statuses.findIndex(status => status.id === file.status) < statuses.findIndex(status => status.id === 'curative')) file.status = 'curative';
        redirect(response, address);
      },
    },
    {
      method: 'POST', pattern: /^\/files\/([^/]+)\/revision\/dismiss$/, example: '/files/1001/revision/dismiss', handle: (request, response, match) => {
        const file = fileAt(match[1]!);
        if (!file) return;
        revisions.delete(file.id);
        redirect(response, `/files/${match[1]}`);
      },
    },
    {
      method: 'POST', pattern: /^\/files\/([^/]+)\/tasks\/(\d+)\/(done|reopen)$/, example: '/files/1001/tasks/0/done', handle: (request, response, match) => {
        const file = fileAt(match[1]!);
        const task = file && tasks.get(file.id)?.[Number(match[2])];
        if (!task) return;
        task.done = match[3] === 'done';
        redirect(response, `/files/${match[1]}`);
      },
    },
  ],
  problems: {
    unreadable: 'We could not read this file as a PDF, so no tasks were added. Choose the title commitment PDF.',
    'no-requirements': 'This document has no Schedule B-I requirements, so no tasks were added. Choose the title commitment.',
  },
  /** The task list, then the commitment upload that makes it. */
  fileSection: page => `${revisionSummary(page)}${taskList(page)}<h2>Add title commitment</h2>
<p>${page.tasks.length ? 'A revised commitment keeps the tasks it still lists, done or not, and adds its new requirements.' : 'Each Schedule B-I requirement becomes a task with an owner and a due date.'}</p>
<form method="post" action="${page.address}/commitment" enctype="multipart/form-data">
<div class="field"><label for="commitment">Commitment PDF</label><input id="commitment" type="file" name="commitment" accept="application/pdf" required></div>
<p class="actions"><button>Add title commitment</button><button name="sample" value="1" formnovalidate class="quiet">Use the sample commitment</button>${page.tasks.length ? '<button name="sample" value="revised" formnovalidate class="quiet">Use the revised sample commitment</button>' : ''}</p>
</form>
`,
  styles: `
  .task span { display: block; color: var(--quiet); overflow-wrap: anywhere; }
  .task p { margin: 4px 0; }
  .task em { font-style: normal; font-size: 13px; padding: 1px 8px; border: 1px solid var(--warn); border-radius: 999px; color: var(--warn); white-space: nowrap; }
  .finished strong { font-weight: 400; text-decoration: line-through; }
  .task .next { border: 0; padding: 0; font-size: inherit; color: var(--accent); }
  .task form { margin: 8px 0 0; }
  .task .problem { margin: 8px 0 0; }
  .revision p { margin: 4px 0; overflow-wrap: anywhere; }
  .revision form { margin: 8px 0 0; }
  .clear { margin: 24px 0 0; border-left-color: var(--done); font-weight: 600; }`,
};

import { type File, stepStates } from '../files.ts';
import { owners, type Task } from '../tasks.ts';
import { date, escape, layout } from './layout.ts';

const stateWords = { done: 'done', current: 'now', upcoming: 'upcoming' };

/** A file's page. `tasks` is in list order, which is also each task's number in its done and reopen addresses; `problem` says why a document just added gave no tasks. */
export const filePage = (file: File, tasks: Task[] = [], problem?: string): string => {
  const facts: [string, string][] = [
    ['Buyer', file.buyer],
    ['Seller', file.seller],
    ['Lender', file.lender],
    ['Price', `$${file.price.toLocaleString('en-US')}`],
    ['Closing', date(file.closingDate)],
  ];
  const address = `/files/${encodeURIComponent(file.id)}`;
  const item = (task: Task): string => {
    const days = task.daysBeforeClosing;
    const [change, word] = task.done ? ['reopen', 'Reopen'] : ['done', 'Mark done'];
    return `<li class="task">
<strong>${escape(task.title)}</strong>${task.kind === 'needs-review' ? ' <em>Needs review</em>' : ''}
<span>Due ${date(task.due)} · ${days} ${days === 1 ? 'day' : 'days'} before closing · ${owners[task.owner]}</span>
<p>${escape(task.explanation)}</p>
<span>From the commitment: <q>${escape(task.source)}</q></span>
<form method="post" action="${address}/tasks/${tasks.indexOf(task)}/${change}"><button aria-label="${word}: ${escape(task.title)}">${word}</button></form>
</li>`;
  };
  const open = tasks.filter(task => !task.done);
  const done = tasks.filter(task => task.done);
  const next = open[0];
  const taskList = tasks.length ? `<h2>What is blocking (${open.length})</h2>
<p class="next">${next ? `Next step: ${owners[next.owner]} — ${escape(next.title)}, due ${date(next.due)}.` : `Nothing is blocking. All ${done.length} requirements are done.`}</p>
<ul>
${open.map(item).join('\n')}
</ul>${done.length ? `
<h2>Done (${done.length})</h2>
<ul class="finished">
${done.map(item).join('\n')}
</ul>` : ''}
` : '';
  return layout(`${file.property} — Clear to Close`, `<p><a href="/">All files</a></p>
<h1>${escape(file.property)}</h1>
<dl class="facts">
${facts.map(([name, value]) => `<div class="row"><dt>${name}</dt><dd>${escape(value)}</dd></div>`).join('\n')}
</dl>
${taskList}<h2>Add title commitment</h2>
${problem ? `<p class="problem">${problem}</p>\n` : ''}<p>${tasks.length ? 'Adding another commitment replaces the tasks above.' : 'Each Schedule B-I requirement becomes a task with an owner and a due date.'}</p>
<form method="post" action="${address}/commitment" enctype="multipart/form-data">
<label>Commitment PDF <input type="file" name="commitment" accept="application/pdf" required></label>
<button>Add title commitment</button>
<button name="sample" value="1" formnovalidate>Use the sample commitment</button>
</form>
<h2>Progress</h2>
<ol>
${stepStates(file.status).map(step => `<li class="${step.state}">${step.label} — ${stateWords[step.state]}</li>`).join('\n')}
</ol>`);
};

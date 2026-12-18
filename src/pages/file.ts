import { type File, daysLeft, statuses, stepStates, today } from '../files.ts';
import { owners, type Task } from '../tasks.ts';
import { date, escape, layout } from './layout.ts';

const stateWords = { done: 'done', current: 'now', upcoming: 'upcoming' };

/** A file's page. `tasks` is in list order, which is also each task's number in its done and reopen addresses; `problem` says why a document just added gave no tasks. */
export const filePage = (file: File, tasks: Task[] = [], problem?: string): string => {
  const finished = file.status === 'closed' || file.status === 'recorded';
  const dollars = (amount: number) => `$${amount.toLocaleString('en-US')}`;
  const facts: [string, string][] = [
    ['Buyer', file.buyer],
    ['Seller', file.seller],
    ...(file.lender ? [['Lender', file.lender] as [string, string]] : []),
    ['Price', dollars(file.price)],
    ...(file.earnestMoney === undefined ? [] : [['Earnest money', dollars(file.earnestMoney)] as [string, string]]),
    ['Closing', date(file.closingDate)],
  ];
  const address = `/files/${encodeURIComponent(file.id)}`;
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
<form method="post" action="${address}/tasks/${tasks.indexOf(task)}/${change}"><button class="quiet" aria-label="${word}: ${escape(task.title)}">${word}</button></form>
</li>`;
  };
  /** The first five rows, with the rest behind a count that expands. */
  const list = (rows: Task[]): string => `<ul>
${rows.slice(0, 5).map(item).join('\n')}
</ul>${rows.length > 5 ? `
<details><summary>Show ${rows.length - 5} more</summary>
<ul>
${rows.slice(5).map(item).join('\n')}
</ul>
</details>` : ''}`;
  const taskList = tasks.length ? `${next ? `<h2>${open.length} ${open.length === 1 ? 'thing still blocks' : 'things still block'} closing</h2>
${list(open)}` : `<p class="notice clear">Nothing is blocking this file.${file.status === 'clear-to-close' ? ' Clear to close.' : ''}</p>`}${done.length ? `
<h2>Done (${done.length})</h2>
<div class="finished">
${list(done)}
</div>` : ''}
` : '';
  const seconds = file.contractAddedAt && file.confirmedAt ? Math.floor((Date.parse(file.confirmedAt) - Date.parse(file.contractAddedAt)) / 1000) : undefined;
  return layout(`${file.property} — Clear to Close`, `<p><a href="/">All files</a></p>
<h1>${escape(file.property)}</h1>
<dl class="facts">
${facts.map(([name, value]) => `<div class="row"><dt>${name}</dt><dd>${escape(value)}</dd></div>`).join('\n')}
</dl>${file.contingencies?.length ? `
<h2>Contingencies</h2>
<ul>
${[...file.contingencies].sort((a, b) => (a.deadline ?? '9').localeCompare(b.deadline ?? '9')).map(contingency => {
  const { words, missed } = daysLeft(contingency.deadline, today());
  return `<li class="deadline"><span>${escape(contingency.name)} — ${contingency.deadline ? `due ${date(contingency.deadline)}` : words}</span>${contingency.deadline && !finished ? `<span class="${missed ? 'missed' : 'left'}">${words}</span>` : ''}</li>`;
}).join('\n')}
</ul>` : ''}${seconds === undefined ? '' : `
<p>Created from contract in ${Math.floor(seconds / 60)} min ${seconds % 60} s</p>`}
${problem ? `<p class="problem">${problem}</p>\n` : ''}${taskList}<h2>Add title commitment</h2>
<p>${tasks.length ? 'Adding another commitment replaces the tasks above.' : 'Each Schedule B-I requirement becomes a task with an owner and a due date.'}</p>
<form method="post" action="${address}/commitment" enctype="multipart/form-data">
<div class="field"><label for="commitment">Commitment PDF</label><input id="commitment" type="file" name="commitment" accept="application/pdf" required></div>
<p class="actions"><button>Add title commitment</button><button name="sample" value="1" formnovalidate class="quiet">Use the sample commitment</button></p>
</form>
<h2>Progress</h2>
<ol>
${stepStates(file.status).map(step => `<li class="${step.state}">${step.label} — ${stateWords[step.state]}</li>`).join('\n')}
</ol>
<form method="post" action="${address}/status">
<div class="field"><label for="status">Set status by hand</label><select id="status" name="status">
${statuses.map(status => `<option value="${status.id}"${status.id === file.status ? ' selected' : ''}>${status.label}</option>`).join('\n')}
</select></div>${tasks.length ? `
<p class="source">Between Clearing issues and Clear to close the file follows its requirements. Closed and Recorded stay as set.</p>` : ''}
<p class="actions"><button class="quiet">Set status</button></p>
</form>`);
};

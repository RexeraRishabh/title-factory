import { type File, statuses, stepStates } from '../files.ts';
import { type ConfirmedPayoff, owners, payoffShortfall, type Task } from '../tasks.ts';
import { date, escape, layout, list as words } from './layout.ts';

const stateWords = { done: 'done', current: 'now', upcoming: 'upcoming' };

/** A file's page. `tasks` is in list order, which is also each task's number in its done and reopen addresses; `problem` says why a document just added gave no tasks. */
export const filePage = (file: File, tasks: Task[] = [], problem?: string): string => {
  const dollars = (amount: number) => `$${amount.toLocaleString('en-US')}`;
  const facts: [string, string][] = [
    ['Buyer', file.buyer],
    ['Seller', file.seller],
    ...(file.lender ? [['Lender', file.lender] as [string, string]] : []),
    ['Price', dollars(file.price)],
    ...(file.earnestMoney === undefined ? [] : [['Earnest money', dollars(file.earnestMoney)] as [string, string]]),
    ['Closing', date(file.closingDate)],
  ];
  const money = (amount: number) => amount.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  const payoffs = tasks.flatMap(task => task.payoff?.confirmed ?? []);
  for (const payoff of payoffs) facts.push(['Payoff', `${money(payoff.amount)} good through ${date(payoff.goodThrough)}, then ${money(payoff.perDiem)} a day`]);
  /** Said once, on the payoff task, when a payoff runs out before closing. */
  const expiry = (payoff: ConfirmedPayoff): string => {
    const short = payoffShortfall(file, payoff);
    return short ? `<p class="problem">This payoff expires ${short.days} ${short.days === 1 ? 'day' : 'days'} before closing. ${short.days === 1 ? 'That 1 day adds' : `Those ${short.days} days add`} ${money(short.cost)} at ${money(payoff.perDiem)} a day. Ask the lender for a new payoff letter.</p>\n` : '';
  };
  const address = `/files/${encodeURIComponent(file.id)}`;
  /** A payoff task's letter: the values to check beside the letter's text, or the confirmed values, then the upload. */
  const payoffPart = (task: Task): string => {
    if (task.kind !== 'payoff') return '';
    const at = `${address}/tasks/${tasks.indexOf(task)}/payoff`;
    const number = tasks.indexOf(task);
    const { letter, confirmed } = task.payoff ?? {};
    const parts = [['amount', 'Payoff amount', 'the payoff amount'], ['goodThrough', 'Good through', 'the good-through date'], ['perDiem', 'Per diem', 'the per diem']] as const;
    const quote = (lead: string, source: string) => source && `${lead}: “${escape(source)}”`;
    const missing = letter ? parts.filter(([name]) => letter[name].value === null).map(([, , name]) => name) : [];
    const field = (name: 'amount' | 'goodThrough' | 'perDiem', label: string, attributes: string) => `<div class="field"><label for="${name}-${number}">${label}</label><input id="${name}-${number}" name="${name}" ${attributes} required value="${letter![name].value ?? ''}">${letter![name].source && `<p class="source">${quote('From the letter', letter![name].source)}</p>`}</div>`;
    const shown = { amount: confirmed && money(confirmed.amount), goodThrough: confirmed && date(confirmed.goodThrough), perDiem: confirmed && money(confirmed.perDiem) };
    return `${confirmed ? `${parts.map(([name, label]) => {
      const corrected = confirmed.corrected.includes(name);
      const source = quote(corrected ? 'The letter says' : 'From the letter', letter![name].source);
      return `<div class="read"><b>${label}: ${shown[name]}</b>${corrected ? ' <em>Corrected by a person</em>' : ''}${source && `<span>${source}</span>`}</div>`;
    }).join('\n')}
${expiry(confirmed)}` : letter ? `<form method="post" action="${at}/confirm">${missing.length ? `
<p class="notice">We could not find ${words(missing)} in this letter. Type ${missing.length > 1 ? 'them' : 'it'} below.</p>` : ''}
${field('amount', 'Payoff amount ($)', 'type="number" min="0.01" step="0.01"')}
${field('goodThrough', 'Good through', 'type="date"')}
${field('perDiem', 'Per diem ($ a day)', 'type="number" min="0" step="0.01"')}
<p class="actions"><button>Confirm payoff</button></p>
</form>
` : ''}<form method="post" action="${at}" enctype="multipart/form-data">
<label for="letter-${number}">${letter ? 'New payoff letter PDF' : 'Payoff letter PDF'}</label><input id="letter-${number}" type="file" name="letter" accept="application/pdf" required>
<p class="actions"><button>Read payoff letter</button><button name="sample" value="1" formnovalidate class="quiet">Use the sample payoff letter</button></p>
</form>
`;
  };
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
${payoffPart(task)}<form method="post" action="${address}/tasks/${tasks.indexOf(task)}/${change}"><button class="quiet" aria-label="${word}: ${escape(task.title)}">${word}</button></form>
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
${file.contingencies.map(contingency => `<li>${escape(contingency.name)} — ${contingency.deadline ? `due ${date(contingency.deadline)}` : 'no deadline'}</li>`).join('\n')}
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

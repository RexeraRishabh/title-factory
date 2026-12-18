import { daysLeft, today } from '../files.ts';
import type { Feature } from '../feature.ts';
import { date, escape } from '../pages/layout.ts';

export const contingencyDeadlines: Feature = {
  name: 'Contingency deadlines',
  /** Each contingency, soonest deadline first, with the days left until the file is closed. */
  fileSection: ({ file }) => {
    const finished = file.status === 'closed' || file.status === 'recorded';
    return file.contingencies?.length ? `
<h2>Contingencies</h2>
<ul>
${[...file.contingencies].sort((a, b) => (a.deadline ?? '9').localeCompare(b.deadline ?? '9')).map(contingency => {
  const { words: left, missed } = daysLeft(contingency.deadline, today());
  return `<li class="deadline"><span>${escape(contingency.name)} — ${contingency.deadline ? `due ${date(contingency.deadline)}` : left}</span>${contingency.deadline && !finished ? `<span class="${missed ? 'missed' : 'left'}">${left}</span>` : ''}</li>`;
}).join('\n')}
</ul>` : '';
  },
  styles: `
  .deadline { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 16px; }
  .left { color: var(--quiet); }
  .missed { color: var(--late); font-weight: 600; }`,
};

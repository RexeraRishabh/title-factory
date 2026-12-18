import type { Feature } from '../feature.ts';
import { lienOf } from '../liens.ts';
import { escape } from '../pages/layout.ts';

export const lienExplanations: Feature = {
  name: 'Lien explanations',
  /** On a lien or judgment task: who is owed, how much and where it is recorded, then the step that clears it. A kind the lookup does not know is marked Needs review alone, since its wording stays in view and already names those facts. */
  taskPart: (_page, task) => {
    if (task.kind !== 'judgment' && task.kind !== 'lien') return '';
    const lien = lienOf(task.source);
    if (!lien.kind) return '<p class="lien-step"><em>Needs review</em> Read the wording above and decide how to clear this lien.</p>\n';
    const facts = ([['Creditor', lien.creditor], ['Amount', lien.amount], ['Recorded', lien.reference]] as const).filter(([, value]) => value).map(([label, value]) => `${label}: ${escape(value!)}`);
    return `${facts.length ? `<span class="lien">${facts.join(' · ')}</span>\n` : ''}<p class="lien-step">To clear it: ${escape(lien.kind.step)}</p>\n`;
  },
  styles: `
  .task .lien { color: var(--ink); }
  .task .lien-step { font-weight: 600; }`,
};

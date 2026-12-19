import test from 'node:test';
import assert from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const read = path => JSON.parse(readFileSync(join(root, path), 'utf8'));

/** The seeded sample files: their pages by path, and the links to them by property address. */
const samples = read('data/files.json');
const samplePath = new RegExp(`^/files/(${samples.map(file => file.id).join('|')})(/|$)`);
const sampleLinks = new Set(samples.map(file => file.property));

/** Every button in the app submits a form that changes data: adds a document, marks or reopens a task, confirms a value, dismisses a notice or sets a status. */
const changing = step => step.action === 'click' && (step.role === 'button' || /^(Use the |Mark done|Reopen|Confirm|Dismiss|Set status|Create file|Read |Add title commitment)/.test(step.text));

/** The steps of a case that click a changing control while the browser is on a seeded sample file. */
const changesASample = steps => {
  let onSample = false;
  return steps.flatMap((step, index) => {
    if (step.kind !== 'browser') return [];
    if (step.action === 'open') onSample = samplePath.test(step.path);
    else if (step.action === 'click' && step.role === 'link' && sampleLinks.has(step.text)) onSample = true;
    else if (changing(step)) {
      const hit = onSample ? [`step ${index + 1} "${step.name ?? step.text}" clicks "${step.text}"`] : [];
      if (step.text === 'Create file') onSample = false;
      return hit;
    }
    return [];
  });
};

test('unit:e2e-clear-to-close-pinned — no e2e case changes a seeded sample file; a case that changes data works on a file it creates', () => {
  const cases = readdirSync(join(root, 'e2e/cases')).filter(name => name.endsWith('.json'));
  assert.ok(cases.length, 'e2e/cases has cases');
  const offenders = cases.flatMap(name => changesASample(read(`e2e/cases/${name}`).steps).map(hit => `${name}: ${hit}`));
  assert.deepEqual(offenders, [], `these cases change a seeded sample file (1001 to 1010); create a file from the sample contract first:\n${offenders.join('\n')}`);
});

test('the check catches a seeded file opened by path or by its link, and lets a created file change', () => {
  const open = path => ({ kind: 'browser', action: 'open', path });
  const click = (text, role) => ({ kind: 'browser', action: 'click', text, ...(role && { role }) });
  assert.equal(changesASample([open('/files/1007'), click('Use the sample commitment', 'button')]).length, 1);
  assert.equal(changesASample([open('/files/1010'), click('Mark done: Anything')]).length, 1);
  assert.equal(changesASample([open('/'), click(samples[0].property, 'link'), click('Dismiss', 'button')]).length, 1);
  assert.equal(changesASample([open('/files/1001'), click('Show 5 more'), click('Agent\'s page', 'link')]).length, 0);
  assert.equal(changesASample([open('/files/new'), click('Use the sample contract', 'button'), click('Create file', 'button'), click('Use the sample commitment', 'button')]).length, 0);
  assert.equal(changesASample([open('/files/10010'), click('Use the sample commitment', 'button')]).length, 0);
});

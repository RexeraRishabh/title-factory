import test from 'node:test';
import assert from 'node:assert/strict';
import type { File } from '../src/files.ts';
import { rank, riskOf } from '../src/risk.ts';
import { loadFiles, loadTasks } from '../src/store.ts';
import { tasksFor } from '../src/tasks.ts';
import { requirementFor } from '../src/read/commitment.ts';

const today = new Date('2026-12-18T15:00:00Z');
const file = (id: string, closesInDays: number, status: File['status'] = 'curative'): File => ({
  id, property: `${id} Elm Street, Dayton, OH 45419`, buyer: 'Ida Renn', seller: 'Paul Oster', price: 250000, status,
  closingDate: new Date(today.getTime() + closesInDays * 864e5).toISOString().slice(0, 10),
});
const hoa = 'Obtain an estoppel letter from the Harbor View Condominium Association showing all assessments paid.';
const payoff = 'Payment in full and release of the Mortgage from Paul Oster to First Bank.';
const tasksOf = (on: File, sources: string[], done: string[] = []) => tasksFor(on, sources.map(requirementFor)).map(task => ({ ...task, done: done.includes(task.source) }));

test('unit:risk — a file with an open requirement is flagged while at least 5 days remain before closing', () => {
  for (const days of [5, 6, 9, 14]) {
    const at = file('2001', days);
    const risk = riskOf(at, tasksOf(at, [hoa]), today);
    assert.equal(risk.label, 'at risk', `${days} days out`);
    assert.equal(risk.reason, `HOA estoppel still outstanding, closing in ${days} days`);
    assert.equal(risk.action, 'Call the association for the estoppel letter');
  }
  const later = file('2002', 30);
  const watch = riskOf(later, tasksOf(later, [payoff, hoa]), today);
  assert.equal(watch.label, 'watch', 'a far-off file with open requirements is watched');
  assert.equal(watch.reason, 'HOA estoppel and 1 more still outstanding, closing in 30 days', 'the requirement due first is named');
});

test('unit:risk — a file with no open requirements is on track, however close the closing', () => {
  for (const days of [1, 5, 30]) {
    const at = file('2003', days);
    assert.equal(riskOf(at, [], today).label, 'on track', `no requirements, ${days} days out`);
    const cleared = riskOf(at, tasksOf(at, [hoa, payoff], [hoa, payoff]), today);
    assert.equal(cleared.label, 'on track', `every requirement done, ${days} days out`);
    assert.equal(cleared.reason, undefined);
    assert.equal(cleared.action, undefined);
  }
  const at = file('2004', 6);
  assert.equal(riskOf(at, tasksOf(at, [hoa, payoff], [hoa]), today).reason, 'Mortgage payoff letter still outstanding, closing in 6 days', 'a done requirement is not blocking');
});

test('unit:risk — files rank most at risk first, closed files drop out, and equal scores keep their order', () => {
  const files = [file('a', 30), file('b', 12), file('c', 6), file('d', 12), file('e', 3), file('f', -2, 'closed'), file('g', -9, 'recorded'), file('h', 20), file('i', 12)];
  const open: Record<string, string[]> = { a: [hoa], b: [payoff], c: [hoa], d: [payoff], h: [hoa], i: [payoff, hoa] };
  const ranked = rank(files, on => tasksOf(on, open[on.id] ?? []), today);
  assert.deepEqual(ranked.map(risk => [risk.file.id, risk.label]), [
    ['c', 'at risk'], ['i', 'at risk'], ['b', 'at risk'], ['d', 'at risk'], ['h', 'watch'], ['a', 'watch'], ['e', 'on track'],
  ]);
  const swapped = rank([files[3]!, files[1]!], on => tasksOf(on, open[on.id]!), today);
  assert.deepEqual(swapped.map(risk => risk.file.id), ['d', 'b'], 'equal scores keep the order they came in');
});

test('unit:risk — the sample files give three at-risk files with different reasons and on-track files', () => {
  const files = loadFiles(today);
  const tasks = loadTasks(files);
  const ranked = rank(files, on => tasks.get(on.id), today);
  assert.deepEqual(ranked.map(risk => [risk.file.id, risk.label, risk.reason ?? null]), [
    ['1006', 'at risk', 'HOA estoppel still outstanding, closing in 8 days'],
    ['1007', 'at risk', 'Judgment payoff and 1 more still outstanding, closing in 11 days'],
    ['1008', 'at risk', 'Mortgage payoff letter still outstanding, closing in 13 days'],
    ['1001', 'watch', 'Property tax payment still outstanding, closing in 27 days'],
    ['1003', 'on track', null],
    ['1002', 'on track', null],
    ['1005', 'on track', null],
    ['1004', 'on track', null],
  ]);
  assert.ok(ranked.every(risk => risk.label === 'on track' || risk.action), 'every flagged file has a next action');
});

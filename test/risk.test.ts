import test from 'node:test';
import assert from 'node:assert/strict';
import type { File } from '../src/files.ts';
import { byCloser, rank, riskOf } from '../src/risk.ts';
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
    const none = riskOf(at, [], today);
    assert.equal(none.label, 'on track', `a commitment with no requirements, ${days} days out`);
    assert.equal(none.reason, `No requirements to clear, closing in ${days} ${days === 1 ? 'day' : 'days'}`);
    const cleared = riskOf(at, tasksOf(at, [hoa, payoff], [hoa, payoff]), today);
    assert.equal(cleared.label, 'on track', `every requirement done, ${days} days out`);
    assert.equal(cleared.reason, `All 2 requirements done, closing in ${days} ${days === 1 ? 'day' : 'days'}`);
    assert.equal(cleared.action, undefined);
  }
  const at = file('2004', 6);
  assert.equal(riskOf(at, tasksOf(at, [hoa, payoff], [hoa]), today).reason, 'Mortgage payoff letter still outstanding, closing in 6 days', 'a done requirement is not blocking');
});

test('unit:risk — a file whose commitment is not read yet is neither on track nor at risk for requirements: it is watched', () => {
  for (const [days, label] of [[2, 'watch'], [5, 'watch'], [14, 'watch'], [38, 'watch']] as const) {
    const unread = riskOf(file('2005', days), undefined, today);
    assert.equal(unread.label, label, `no commitment read, ${days} days out`);
    assert.equal(unread.reason, `Commitment not read yet, closing in ${days} days`);
    assert.equal(unread.action, 'Add the title commitment');
  }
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

test('unit:risk — the sample files give three at-risk files with different reasons and two files that are truly on track', () => {
  const files = loadFiles(today);
  const tasks = loadTasks(files);
  const ranked = rank(files, on => tasks.get(on.id), today);
  assert.deepEqual(ranked.map(risk => [risk.file.id, risk.label, risk.reason ?? null]), [
    ['1006', 'at risk', 'HOA estoppel still outstanding, closing in 8 days'],
    ['1007', 'at risk', 'Judgment payoff and 1 more still outstanding, closing in 11 days'],
    ['1008', 'at risk', 'Lien release and 5 more still outstanding, closing in 13 days'],
    ['1001', 'watch', 'Property tax payment still outstanding, closing in 27 days'],
    ['1005', 'watch', 'Commitment not read yet, closing in 34 days'],
    ['1004', 'watch', 'Commitment not read yet, closing in 38 days'],
    ['1003', 'on track', 'All 3 requirements done, closing in 6 days'],
    ['1002', 'on track', 'All 3 requirements done, closing in 31 days'],
  ]);
  assert.ok(ranked.every(risk => (risk.label === 'on track') === !risk.action), 'every flagged file, and only those, has a next action');
  for (const id of ['1002', '1003']) assert.ok(tasks.get(id)!.length && tasks.get(id)!.every(task => task.done), `on-track file ${id} has a commitment read and every requirement done`);
});

test('unit:risk — by closer, each closer gets one group with their at-risk count, most at-risk files first, their files in the ranking order', () => {
  const files = [file('a', 6), file('b', 12), file('c', 30), file('d', 9), file('e', 3), file('f', 20), file('g', -2, 'closed'), file('h', 10)];
  const closer: Record<string, string> = { a: 'Kim', b: 'Kim', c: 'Kim', d: 'Lee', e: 'Lee', g: 'Ray', h: 'Ray' };
  for (const each of files) if (closer[each.id]) each.closer = closer[each.id];
  const open: Record<string, string[]> = { a: [hoa], b: [payoff], c: [hoa], d: [hoa], f: [hoa], h: [hoa] };
  const groups = byCloser(rank(files, on => tasksOf(on, open[on.id] ?? []), today));
  assert.deepEqual(groups.map(group => [group.closer ?? null, group.atRisk, group.risks.map(risk => risk.file.id)]), [
    ['Kim', 2, ['a', 'b', 'c']],
    ['Lee', 1, ['d', 'e']],
    ['Ray', 1, ['h']],
    [null, 0, ['f']],
  ], 'Lee ties with Ray and comes first because Lee holds the higher-ranked file; a closed file drops out; files with no closer form their own group');
});

test('unit:risk — the sample files are spread over three closers, and by closer the one with most at-risk files comes first', () => {
  const files = loadFiles(today);
  const tasks = loadTasks(files);
  assert.equal(new Set(files.map(each => each.closer)).size, 3);
  assert.ok(files.every(each => each.closer));
  const groups = byCloser(rank(files, on => tasks.get(on.id), today));
  assert.deepEqual(groups.map(group => [group.closer, group.atRisk, group.risks.map(risk => risk.file.id)]), [
    ['Priya Natarajan', 2, ['1006', '1007', '1001']],
    ['Owen Brandt', 1, ['1008', '1002']],
    ['Lucia Ferreira', 0, ['1005', '1004', '1003']],
  ]);
});

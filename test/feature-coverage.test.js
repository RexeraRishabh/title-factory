import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const readJson = path => JSON.parse(readFileSync(path, 'utf8'));

// One line per featureMap entry with the browser cases that cover it, and what is wrong.
const coverage = dir => {
  const features = readJson(join(dir, 'mainworks.json')).featureMap.map(feature => feature.name);
  const cases = readdirSync(join(dir, 'e2e/cases')).filter(name => name.endsWith('.json')).sort().map(name => readJson(join(dir, 'e2e/cases', name)));
  const lines = features.map(feature => {
    const covering = cases.filter(each => each.feature === feature && each.steps.some(step => step.kind === 'browser')).map(each => each.id);
    return { feature, covering, line: `${feature}: ${covering.join(', ') || 'NO BROWSER CASE'}` };
  });
  return {
    lines: lines.map(each => each.line),
    uncovered: lines.filter(each => !each.covering.length).map(each => each.feature),
    unknown: cases.filter(each => each.feature !== undefined && !features.includes(each.feature)).map(each => `${each.id} (${each.feature})`),
  };
};

const check = dir => {
  const { lines, uncovered, unknown } = coverage(dir);
  console.log(['Browser-test coverage per feature', ...lines.map(line => `  ${line}`)].join('\n'));
  const problems = [
    ...uncovered.map(feature => `feature with no browser e2e case: ${feature}`),
    ...unknown.map(each => `e2e case whose feature is not in the featureMap: ${each}`),
  ];
  assert.equal(problems.join('\n'), '');
  return lines;
};

// A copy of this repository's own feature map and cases, to change one thing in.
const copy = () => {
  const dir = mkdtempSync(join(tmpdir(), 'feature-coverage-'));
  cpSync(join(root, 'mainworks.json'), join(dir, 'mainworks.json'));
  cpSync(join(root, 'e2e'), join(dir, 'e2e'), { recursive: true });
  return dir;
};
const edit = (path, change) => {
  const value = readJson(path);
  change(value);
  writeFileSync(path, JSON.stringify(value));
};

test('unit:feature-coverage — every feature in the featureMap has a browser e2e case', () => {
  const lines = check(root);
  const features = readJson(join(root, 'mainworks.json')).featureMap;
  assert.equal(lines.length, features.length);
  features.forEach((feature, at) => assert.ok(lines[at].startsWith(`${feature.name}: `), lines[at]));
});

test('unit:feature-coverage — a feature with no browser case fails by name', () => {
  const added = copy();
  edit(join(added, 'mainworks.json'), config => config.featureMap.push({ name: 'Settlement statement', url: '/settlement', traps: [] }));
  assert.throws(() => check(added), /feature with no browser e2e case: Settlement statement/);
  assert.ok(coverage(added).lines.includes('Settlement statement: NO BROWSER CASE'));

  const httpOnly = copy();
  edit(join(httpOnly, 'e2e/cases/file-list.json'), each => { each.steps = each.steps.filter(step => step.kind !== 'browser'); });
  assert.throws(() => check(httpOnly), /feature with no browser e2e case: Home/);
});

test('unit:feature-coverage — a case whose feature is not in the featureMap fails by name', () => {
  const dir = copy();
  edit(join(dir, 'e2e/cases/served-head.json'), each => { each.feature = 'Hmoe'; });
  assert.throws(() => check(dir), /e2e case whose feature is not in the featureMap: served-head \(Hmoe\)/);
});

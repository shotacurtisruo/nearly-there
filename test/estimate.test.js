'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { estimate, accuracy } = require('../lib/estimate');

const past = (mins, plan = []) => mins.map((m) => ({ ms: m * 60000, plan }));
const range = (n, f = (i) => i + 1) => Array.from({ length: n }, (_, i) => f(i));

test('says so when there is too little to go on', () => {
  assert.equal(estimate(past([1, 2]), 0).reason, 'learning');
  assert.equal(estimate(past(range(20)), 19 * 60000).reason, 'unusual');
});

test('only compares with tasks that ran at least this long', () => {
  const e = estimate(past(range(40)), 20 * 60000);
  assert.equal(e.sample, 20);
  assert.ok(e.low < e.mid && e.mid < e.high);
  assert.ok(Math.abs(e.mid - 10.5 * 60000) < 1);
});

test('compares planned tasks with planned tasks', () => {
  const all = [...past(range(20)), ...past(range(20, (i) => 100 + i), [{ ms: 1 }])];
  assert.ok(estimate(all, 0, true).low > 99 * 60000);
});

test('the likely range holds about 70% of real finishes', () => {
  const r = accuracy(past(range(200, (i) => 0.5 * 1.03 ** i)));
  assert.ok(r.inside > 0.6 && r.inside < 0.8, String(r.inside));
});

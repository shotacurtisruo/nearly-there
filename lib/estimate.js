'use strict';
// "Of the past tasks that had already run this long, how much longer did they take?"
//
// This beats the obvious method (steps done x average step time) by a wide margin
// when checked against real logs. See "How the time estimate works" in the README,
// and run `whats-yo-eta --accuracy` to check it against your own history.

const ENOUGH = 8;

const quantile = (sorted, p) => {
  const x = p * (sorted.length - 1), i = Math.floor(x);
  const next = sorted[Math.min(i + 1, sorted.length - 1)];
  return sorted[i] + (next - sorted[i]) * (x - i);
};

/**
 * past: [{ms, plan}]  elapsed: ms so far  planned: does this task have a to-do list?
 * Returns {low, mid, high, sample, slow} in ms remaining, or {reason}.
 */
function estimate(past, elapsed, planned) {
  const longer = (list) => list.filter((t) => t.ms > elapsed);
  let pool = past;
  if (planned) {
    const same = past.filter((t) => t.plan && t.plan.length);
    if (longer(same).length >= ENOUGH) pool = same;
  }
  const left = longer(pool).map((t) => t.ms - elapsed).sort((a, b) => a - b);
  if (left.length < ENOUGH) return { reason: past.length < ENOUGH ? 'learning' : 'unusual' };
  return {
    low: quantile(left, 0.15), mid: quantile(left, 0.5), high: quantile(left, 0.85),
    sample: left.length, slow: left.length / pool.length < 0.1,
  };
}

/** Replay history as if each task were happening live, hiding it from its own estimate. */
function accuracy(past) {
  const at = [15, 30, 60, 120, 240, 480, 900, 1800, 3600].map((s) => s * 1000);
  let n = 0, inside = 0;
  const off = [];
  past.forEach((task, i) => {
    const others = past.filter((_, j) => j !== i);
    for (const t of at) {
      if (task.ms <= t) break;
      const planned = (task.plan || []).some((p) => p.ms <= t);
      const e = estimate(others, t, planned);
      if (e.reason) continue;
      const real = task.ms - t;
      n++;
      if (real >= e.low && real <= e.high) inside++;
      off.push(Math.abs(Math.log2(e.mid / real)));
    }
  });
  off.sort((a, b) => a - b);
  return { tasks: past.length, checks: n, inside: n ? inside / n : null, typicalFactor: n ? 2 ** quantile(off, 0.5) : null };
}

module.exports = { estimate, accuracy };

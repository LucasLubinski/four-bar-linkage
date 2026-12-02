// Runs one auto-solve search off the main thread so the page stays smooth.
// The page starts several of these (one per CPU core) and merges their results.
importScripts('linkage.js');

onmessage = (e) => {
  const m = e.data;
  if (m.type !== 'start') return;
  const sv = Linkage.createSolver(m.base, m.env, m.opts);
  let last = Date.now();
  const report = (done) => postMessage({ type: done ? 'done' : 'progress',
    tried: sv.tried, valid: sv.valid, repaired: sv.repaired, results: sv.results });
  while (sv.tried < m.limit) {
    sv.step(Math.min(100, m.limit - sv.tried));
    if (Date.now() - last > 120) { report(false); last = Date.now(); }
  }
  report(true);
};

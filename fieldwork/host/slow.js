// Is this visualizer running slowly here? Judged from the runtime's own perf reports (about one a
// second): slow after `reports` reports in a row under `fps`, recovered after as many at or above it.

export function createSlowWatch({ fps, reports }) {
  let low = 0, high = 0;
  const watch = {
    slow: false,
    step(report) {
      if (report.fps < fps) { low += 1; high = 0; } else { high += 1; low = 0; }
      if (low >= reports) watch.slow = true;
      if (high >= reports) watch.slow = false;
      return watch.slow;
    },
    reset() { low = 0; high = 0; watch.slow = false; },
  };
  return watch;
}

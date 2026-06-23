// ...new file...
/*
  Greedy-optimal 0/1 knapsack DP per depot.
  Exports: scheduleDepotTasks(vehicles, capacity)
*/
export function scheduleDepotTasks(vehicles, capacity) {
  const n = vehicles.length;
  const weights = new Array(n);
  const values = new Array(n);

  for (let i = 0; i < n; i++) {
    const v = vehicles[i];
    // robust duration / impact keys
    const duration =
      v.Duration ??
      v.duration ??
      v.serviceDuration ??
      v.time ??
      v.hours ??
      v.mechanicHours ??
      0;
    const impact =
      v.Impact ?? v.impact ?? v.score ?? v.importance ?? v.value ?? 0;
    weights[i] = Math.max(0, Math.floor(duration));
    values[i] = Math.max(0, Math.floor(impact));
  }

  const W = Math.max(0, Math.floor(capacity));
  if (W === 0 || n === 0) return [];

  // DP table: (n+1) x (W+1)
  const dp = Array.from({ length: n + 1 }, () =>
    new Int32Array(W + 1),
  );

  for (let i = 1; i <= n; i++) {
    const w = weights[i - 1];
    const val = values[i - 1];
    const row = dp[i];
    const prev = dp[i - 1];
    if (w > W) {
      for (let c = 0; c <= W; c++) row[c] = prev[c];
    } else {
      for (let c = 0; c <= W; c++) {
        const without = prev[c];
        const withItem = c >= w ? prev[c - w] + val : without;
        row[c] = withItem > without ? withItem : without;
      }
    }
  }

  // reconstruct chosen items
  const chosen = [];
  let c = W;
  for (let i = n; i > 0; i--) {
    if (dp[i][c] !== dp[i - 1][c]) {
      chosen.push(i - 1);
      c -= weights[i - 1];
      if (c <= 0) break;
    }
  }

  // return actual vehicle objects in original order
  return chosen.reverse().map((idx) => vehicles[idx]);
}
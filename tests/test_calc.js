const assert = require("assert");
const C = require("../assets/calc.js");
const close = (a, b, tol = 1e-4) => assert.ok(Math.abs(a - b) < tol, `${a} != ${b}`);

const s = [["2026-10-30", 100], ["2026-11-02", 110], ["2026-11-03", 99], ["2026-11-04", 108.9]];
assert.strictEqual(C.addMonths("2026-03-31", -1), "2026-02-28");
assert.strictEqual(C.addMonths("2026-11-30", -1), "2026-10-31");
assert.strictEqual(C.addMonths("2026-12-09", -6), "2026-06-09");
assert.strictEqual(C.windowSeries(s, "2026-11-01", "2026-11-04")[0][0], "2026-10-30");
assert.strictEqual(C.windowSeries(s, "2026-10-01", "2026-11-04", false), null);

const m = C.metrics(s, 0, s);
close(m.total, 0.089);
close(m.vol, 1.83303);
close(m.sharpe, 4.58258);
close(m.sortino, 9.16515);
close(m.mdd, -0.1);
close(m.win, 2 / 3);
close(m.worst, -0.1);
close(m.beta, 1);
close(m.corr, 1);
close(m.alpha, 0);
close(m.upCap, 1);
close(m.excess, 0);

close(C.trailing(s, "2026-11-04").d1, 0.1);
assert.strictEqual(C.trailing(s, "2026-11-04").m1, null);
close(C.periodReturns(s, "2026-11-04", C.keys.month)["2026-11"].ret, 0.089);

const a = [["2026-10-30", 10], ["2026-11-30", 20], ["2026-12-01", 20]];
const b = [["2026-10-30", 10], ["2026-11-30", 10], ["2026-12-01", 20]];
const h = [{ series: a, weight: 0.5 }, { series: b, weight: 0.5 }];
const hold = C.portfolio(h, "2026-11-01", "2026-12-01", "hold");
const monthly = C.portfolio(h, "2026-11-01", "2026-12-01", "monthly");
close(hold.series.at(-1)[1], 200);
close(monthly.series.at(-1)[1], 225);
close(monthly.contrib[0] + monthly.contrib[1], 1.25);
console.log("All calculation tests passed");

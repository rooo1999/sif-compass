(function (root) {
  const DAY = 86400000;
  const toMs = d => Date.parse(d + "T00:00:00Z");
  const iso = ms => new Date(ms).toISOString().slice(0, 10);
  const addDays = (d, n) => iso(toMs(d) + n * DAY);
  const monthEnd = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

  // Month arithmetic. A month-end date maps to a month-end date.
  function addMonths(d, n) {
    const [y, m, day] = d.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1 + n, 1));
    const ty = t.getUTCFullYear(), tm = t.getUTCMonth();
    const td = day === monthEnd(y, m - 1) ? monthEnd(ty, tm) : Math.min(day, monthEnd(ty, tm));
    return iso(Date.UTC(ty, tm, td));
  }

  // Series = [["YYYY-MM-DD", value], ...] sorted by date
  function idx(s, d) {
    let lo = 0, hi = s.length - 1, r = -1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (s[m][0] <= d) { r = m; lo = m + 1; } else hi = m - 1;
    }
    return r;
  }
  const valueAt = (s, d) => { const i = idx(s, d); return i < 0 ? null : s[i][1]; };

  // Starting point is the last NAV BEFORE `from`, so the `from` day's move is included
  function windowSeries(s, from, to, allowLate) {
    let a = idx(s, addDays(from, -1));
    if (a < 0) { if (!allowLate) return null; a = 0; }
    const b = idx(s, to);
    if (b <= a || s[b][0] < from || toMs(to) - toMs(s[b][0]) > 10 * DAY) return null;
    return s.slice(a, b + 1);
  }

  function trailing(s, to) {
    const b = idx(s, to);
    if (b < 0) return null;
    const [end, nav] = s[b];
    const ret = target => { const i = idx(s, target); return i < 0 || i >= b ? null : nav / s[i][1] - 1; };
    const three = ret(addMonths(end, -36));
    return {
      asOf: end, nav,
      d1: b > 0 ? nav / s[b - 1][1] - 1 : null,
      w1: ret(addDays(end, -7)),
      m1: ret(addMonths(end, -1)),
      m3: ret(addMonths(end, -3)),
      m6: ret(addMonths(end, -6)),
      y1: ret(addMonths(end, -12)),
      y3: three === null ? null : Math.pow(1 + three, 1 / 3) - 1,
      si: b > 0 ? nav / s[0][1] - 1 : null
    };
  }

  const keys = {
    month: d => d.slice(0, 7),
    year: d => d.slice(0, 4),
    fy: d => "FY" + String(Number(d.slice(0, 4)) + (d.slice(5, 7) >= "04" ? 1 : 0)).slice(2)
  };

  function periodReturns(s, to, key) {
    const out = {}, b = idx(s, to);
    let prev = null;
    for (let i = 0; i <= b; i++) {
      const k = key(s[i][0]);
      if (!out[k]) out[k] = { base: prev === null ? s[i][1] : prev, partial: prev === null };
      out[k].last = s[i][1];
      prev = s[i][1];
    }
    for (const k in out) out[k].ret = out[k].last / out[k].base - 1;
    return out;
  }

  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  function std(a) {
    if (a.length < 2) return null;
    const m = mean(a);
    return Math.sqrt(a.reduce((t, x) => t + (x - m) ** 2, 0) / (a.length - 1));
  }
  const returns = s => s.slice(1).map((p, i) => p[1] / s[i][1] - 1);

  function drawdown(s) {
    let peak = s[0][1], peakDate = s[0][0], max = 0, longest = 0, under = false;
    const series = [];
    for (const [d, v] of s) {
      const days = (toMs(d) - toMs(peakDate)) / DAY;
      if (v >= peak) {
        if (under) longest = Math.max(longest, days);
        under = false; peak = v; peakDate = d;
      } else { under = true; longest = Math.max(longest, days); }
      const dd = v / peak - 1;
      max = Math.min(max, dd);
      series.push([d, dd]);
    }
    return { max, longest, current: series[series.length - 1][1], series };
  }

  function metrics(s, rf, bench) {
    const r = returns(s), n = r.length, rfd = rf / 252, root252 = Math.sqrt(252);
    const total = s[n][1] / s[0][1] - 1;
    const days = (toMs(s[n][0]) - toMs(s[0][0])) / DAY;
    const m = mean(r), sd = std(r), dd = drawdown(s);
    const downside = Math.sqrt(r.reduce((t, x) => t + Math.min(x - rfd, 0) ** 2, 0) / n);
    const sorted = [...r].sort((a, b) => a - b), k = Math.max(1, Math.floor(n * 0.05));
    const out = {
      obs: n, total,
      cagr: days >= 365 ? Math.pow(1 + total, 365 / days) - 1 : null,
      vol: sd === null ? null : sd * root252,
      sharpe: sd > 1e-12 ? (m - rfd) / sd * root252 : null,
      sortino: downside > 1e-12 ? (m - rfd) / downside * root252 : null,
      mdd: dd.max, ddDays: dd.longest, curDD: dd.current,
      retDD: dd.max < 0 ? total / -dd.max : null,
      win: r.filter(x => x > 0).length / n,
      best: sorted[n - 1], worst: sorted[0],
      var95: sorted[k - 1], cvar95: mean(sorted.slice(0, k))
    };
    if (!bench || !bench.length || valueAt(bench, s[0][0]) === null) return out;
    if (toMs(s[n][0]) - toMs(bench[bench.length - 1][0]) > 5 * DAY) return out; // stale benchmark
    const bs = s.map(p => [p[0], valueAt(bench, p[0])]);
    const rb = returns(bs), mb = mean(rb), sdb = std(rb);
    const ex = r.map((x, i) => x - rb[i]);
    const cov = n > 1 ? r.reduce((t, x, i) => t + (x - m) * (rb[i] - mb), 0) / (n - 1) : null;
    const beta = sdb > 1e-12 ? cov / (sdb * sdb) : null;
    const te = n > 1 ? std(ex) * root252 : null;
    const capture = test => {
      const ids = rb.map((x, i) => i).filter(i => test(rb[i]));
      return ids.length ? mean(ids.map(i => r[i])) / mean(ids.map(i => rb[i])) : null;
    };
    out.benchTotal = bs[n][1] / bs[0][1] - 1;
    out.excess = total - out.benchTotal;
    out.beta = beta;
    out.corr = sd > 1e-12 && sdb > 1e-12 ? cov / (sd * sdb) : null;
    out.alpha = beta === null ? null : ((m - rfd) - beta * (mb - rfd)) * 252;
    out.te = te;
    out.ir = te > 1e-12 ? mean(ex) * 252 / te : null;
    out.treynor = beta !== null && Math.abs(beta) > 0.05 ? (m - rfd) * 252 / beta : null;
    out.upCap = capture(x => x > 0);
    out.downCap = capture(x => x < 0);
    return out;
  }

  // holdings = [{series, weight}] with weights adding to 1. mode: "hold" | "monthly"
  function portfolio(h, from, to, mode) {
    const base = addDays(from, -1);
    if (!h.length || h.some(x => idx(x.series, base) < 0)) return null;
    const start = h.map(x => x.series[idx(x.series, base)][0]).sort().pop();
    const end = h.map(x => { const i = idx(x.series, to); return i < 0 ? "" : x.series[i][0]; }).sort()[0];
    const dates = [...new Set(h.flatMap(x => x.series.map(p => p[0]).filter(d => d > start && d <= end)))].sort();
    if (!dates.length || end < from) return null;
    let prev = h.map(x => valueAt(x.series, start)), prevDate = start, value = 100;
    let units = h.map((x, i) => x.weight * 100 / prev[i]);
    const contrib = h.map(() => 0), series = [[start, 100]];
    for (const d of dates) {
      if (mode === "monthly" && d.slice(0, 7) !== prevDate.slice(0, 7))
        units = h.map((x, i) => x.weight * value / prev[i]);
      const nav = h.map(x => valueAt(x.series, d));
      nav.forEach((v, i) => { contrib[i] += units[i] * (v - prev[i]) / 100; });
      value = nav.reduce((t, v, i) => t + units[i] * v, 0);
      series.push([d, value]);
      prev = nav; prevDate = d;
    }
    return { series, contrib };
  }

  const api = { addDays, addMonths, valueAt, windowSeries, trailing, periodReturns, keys, drawdown, metrics, portfolio };
  if (typeof module !== "undefined") module.exports = api; else root.Calc = api;
})(this);

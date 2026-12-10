const C = window.Calc;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- formatting ---------- */
const bad = v => v === null || v === undefined || !isFinite(v);
const fix = v => { const s = Math.abs(v).toFixed(2); return (v < 0 && Number(s) !== 0 ? "−" : "") + s; };
const pct = v => bad(v) ? "—" : fix(v * 100) + "%";
const num = v => bad(v) ? "—" : fix(v);
const signed = v => bad(v) ? "—" : (v > 0 && Number((v * 100).toFixed(2)) !== 0 ? "+" : "") + pct(v);
const tone = v => bad(v) || Number((v * 100).toFixed(2)) === 0 ? "" : v > 0 ? "up" : "down";
const inr = v => "₹" + Math.round(v).toLocaleString("en-IN");
const inrShort = v => v >= 1e7 ? "₹" + (v / 1e7).toFixed(2) + " Cr" : v >= 1e5 ? "₹" + (v / 1e5).toFixed(2) + " L" : inr(v);
const dateText = (d, opts) => new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", { ...opts, timeZone: "UTC" });
const day = d => dateText(d, { day: "2-digit", month: "short", year: "numeric" });
const shortName = f => f.name.replace(/\s*Long[\s-]*Short.*$/i, "");

const COLORS = ["#0b2545", "#9a7b3f", "#2e7d7a", "#9b2c2c", "#6279a8", "#6d4c7d", "#4d7c4a", "#b0632a", "#3f8fb5", "#8a8f98"];
const BNAME = { nifty500: "Nifty 500", nifty50: "Nifty 50", hybrid: "Hybrid 50:50", debt: "Debt" };

let D = null, S = [], BM = {}, LATEST = "", charts = [], jobs = [], sorts = {}, autoLate = false;
const ui = { from: "", to: "", cat: "All", bench: "auto", rf: 0.06, late: false, tab: "trailing", risk: "main", mode: "rebased", picks: null, showBench: true, learn: "all", preset: "Default" };
const pf = { rows: [], mode: "hold", amount: 1000000 };

/* ---------- table and layout helpers ---------- */
const col = (h, get, fmt) => ({ h, num: true, v: get, td: r => `<td class="n">${fmt(get(r))}</td>` });
const ret = (h, get) => ({ h, num: true, v: get, td: r => `<td class="n ${tone(get(r))}">${signed(get(r))}</td>` });
const text = (h, get) => ({ h, v: get, td: r => `<td>${esc(get(r))}</td>` });
const dateCol = (h, get) => ({ h, v: get, td: r => `<td>${day(get(r))}</td>` });
const fundCol = { h: "Fund", v: r => r.f.name, td: r => `<td><span class="fund">${esc(r.f.name)}</span><small>${esc(r.f.amc)}</small></td>` };
const bar = (h, get, max) => ({ h, v: get, td: r => {
  const v = get(r), w = max ? Math.abs(v) / max * 48 : 0;
  return `<td class="barcell"><span></span><i class="${v >= 0 ? "up" : "down"}" style="width:${w}%;${v >= 0 ? "left" : "right"}:50%"></i></td>`;
} });
const wash = (v, scale) => bad(v) ? "" : `background:rgba(${v >= 0 ? "30,107,82" : "155,44,44"},${(Math.min(Math.abs(v) / scale, 1) * 0.14).toFixed(3)})`;

function table(id, cols, rows, group) {
  const st = sorts[id], list = [...rows];
  if (st && cols[st.i]) list.sort((a, b) => {
    const x = cols[st.i].v(a), y = cols[st.i].v(b);
    if (x === null || x === undefined) return 1;
    if (y === null || y === undefined) return -1;
    return (typeof x === "string" ? x.localeCompare(y) : x - y) * st.dir;
  });
  else if (group) list.sort((a, b) => group(a).localeCompare(group(b)));
  let last = null;
  const body = list.map(r => {
    let head = "";
    if (!st && group && group(r) !== last) { last = group(r); head = `<tr class="grp"><td colspan="${cols.length}">${esc(last)}</td></tr>`; }
    return head + "<tr>" + cols.map(c => c.td(r)).join("") + "</tr>";
  }).join("");
  const heads = cols.map((c, i) => `<th class="${c.num ? "n" : ""}" data-t="${id}" data-i="${i}">${esc(c.h)}${st && st.i === i ? (st.dir < 0 ? " ▾" : " ▴") : ""}</th>`).join("");
  return `<div class="tw"><table><thead><tr>${heads}</tr></thead><tbody>${body || `<tr><td colspan="${cols.length}">No funds have data for these dates.</td></tr>`}</tbody></table></div>`;
}

const section = (title, body, note) => `<section class="section">${title ? `<h2>${title}</h2>` : ""}${note ? `<p class="note">${note}</p>` : ""}${body}</section>`;
const seg = (attr, options, current) => `<div class="seg">${options.map(([k, l]) => `<button data-${attr}="${k}" class="${current === k ? "on" : ""}">${l}</button>`).join("")}</div>`;
const pageHead = (title, sub) => `<div class="pagehead"><div><h1>${title}</h1><p>${sub}</p></div><button data-act="print">Print or save as PDF</button></div>`;
const periodText = () => `${day(ui.from)} to ${day(ui.to)}`;
const kpis = list => `<div class="kpis">${list.map(([label, value, small, cls]) => `<div><span>${label}</span><b class="${cls || ""}">${value}</b><small>${small || "&nbsp;"}</small></div>`).join("")}</div>`;

/* ---------- charts ---------- */
const crosshair = { id: "crosshair", afterDatasetsDraw(chart) {
  const active = chart.tooltip ? chart.tooltip.getActiveElements() : [];
  if (!active.length) return;
  const x = active[0].element.x, { top, bottom } = chart.chartArea, c = chart.ctx;
  c.save(); c.strokeStyle = "#9aa3b2"; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(x, top); c.lineTo(x, bottom); c.stroke(); c.restore();
} };

function lineChart(id, sets, fmt, tick = fmt) {
  if (!window.Chart || !$("#" + id)) return;
  const labels = [...new Set(sets.flatMap(s => s.data.map(p => p[0])))].sort();
  charts.push(new Chart($("#" + id), {
    type: "line",
    plugins: [crosshair],
    data: { labels, datasets: sets.map((s, i) => {
      const m = new Map(s.data), c = s.color || COLORS[i % COLORS.length];
      return { label: s.label, data: labels.map(d => m.get(d) ?? null), borderColor: c, backgroundColor: s.fill ? c + "14" : c, fill: s.fill ? "origin" : false,
        borderWidth: s.width || 1.7, borderDash: s.dash ? [5, 4] : [], pointRadius: 0, pointHoverRadius: 4, spanGaps: true };
    }) },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { align: "start", labels: { usePointStyle: true, pointStyle: "line", boxWidth: 30, padding: 18 } },
        tooltip: { backgroundColor: "#fff", titleColor: "#0b2545", bodyColor: "#1c2430", borderColor: "#c9cfd9", borderWidth: 1, cornerRadius: 3, padding: 12, usePointStyle: true,
          itemSort: (a, b) => b.parsed.y - a.parsed.y,
          callbacks: { title: items => day(items[0].label), label: c => ` ${c.dataset.label}: ${fmt(c.parsed.y)}` } }
      },
      scales: {
        x: { grid: { display: false }, border: { color: "#c9cfd9" }, ticks: { maxTicksLimit: 8, maxRotation: 0, callback(v) { return dateText(this.getLabelForValue(v), { day: "numeric", month: "short", year: "2-digit" }); } } },
        y: { grid: { color: "#edf0f4" }, border: { display: false }, ticks: { callback: v => tick(v) } }
      }
    }
  }));
}

/* ---------- data helpers ---------- */
const win = f => C.windowSeries(f.nav, ui.from, ui.to, ui.late);
const visible = () => S.filter(f => (ui.cat === "All" || f.category === ui.cat) && win(f));
const benchKey = f => ui.bench !== "auto" ? ui.bench : f.group === "Hybrid" ? "hybrid" : f.group === "Debt" ? "debt" : "nifty500";
const growth = w => w[w.length - 1][1] / w[0][1] - 1;
const marksList = () => Object.keys(BNAME).filter(k => BM[k]);
const median = a => { const s = [...a].sort((x, y) => x - y), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const rebase = w => w.map(([d, v]) => [d, v / w[0][1] * 100]);
const underwater = w => C.drawdown(w).series.map(([d, v]) => [d, v * 100]);

/* ---------- overview ---------- */
function pageHome() {
  const rows = visible().map(f => ({ f, ret: growth(win(f)) }));
  const head = pageHead("Market overview", `Specialised Investment Funds, Regular Growth plans. ${periodText()}.`);
  if (!rows.length) return head + section("", "No funds have data for these dates. Choose a longer period.");
  const ranked = [...rows].sort((a, b) => b.ret - a.ret);
  const cats = [...new Set(rows.map(r => r.f.category))].sort().map(name => {
    const g = ranked.filter(r => r.f.category === name), values = g.map(r => r.ret);
    return { name, n: g.length, avg: values.reduce((t, v) => t + v, 0) / g.length, med: median(values), high: g[0].ret, low: g[g.length - 1].ret, leader: g[0].f.amc };
  });
  const marks = marksList().map(k => ({ k, w: C.windowSeries(BM[k], ui.from, ui.to, false) })).filter(x => x.w);
  const n500 = marks.find(x => x.k === "nifty500");
  const avg = rows.reduce((t, r) => t + r.ret, 0) / rows.length;
  const max = Math.max(...rows.map(r => Math.abs(r.ret)));
  return head + kpis([
    ["Funds compared", rows.length, `of ${S.length} tracked, from ${new Set(S.map(f => f.amc)).size} fund houses`],
    ["Average return", signed(avg), "Simple average", tone(avg)],
    ["Funds with a gain", `${rows.filter(r => r.ret > 0).length} of ${rows.length}`, "Over the selected period"],
    ["Nifty 500", n500 ? signed(growth(n500.w)) : "—", "Same period", n500 ? tone(growth(n500.w)) : ""]
  ])
  + section("Categories", table("cats", [text("Category", r => r.name), col("Funds", r => r.n, v => v), ret("Average", r => r.avg), ret("Median", r => r.med), ret("Highest", r => r.high), ret("Lowest", r => r.low), text("Leader", r => r.leader)], cats))
  + section("Performance ranking", table("rank", [fundCol, text("Category", r => r.f.category), ret("Return", r => r.ret), bar("Gain or loss", r => r.ret, max)], ranked))
  + section("Benchmarks", table("bm", [text("Index", r => BNAME[r.k]), ret("Return", r => growth(r.w))], marks));
}

/* ---------- returns ---------- */
function pageReturns() {
  const head = pageHead("Returns", `As on ${day(ui.to)}`);
  const tabs = seg("tab", [["trailing", "Trailing"], ["month", "Monthly"], ["year", "Calendar year"], ["fy", "Financial year"]], ui.tab);
  if (ui.tab === "trailing") {
    const cols = [["1D", "d1"], ["1W", "w1"], ["1M", "m1"], ["3M", "m3"], ["6M", "m6"], ["1Y", "y1"], ["3Y p.a.", "y3"], ["Since first NAV", "si"]].map(([l, k]) => ret(l, r => r.t[k]));
    const base = [col("NAV", r => r.t.nav, v => v.toFixed(4)), dateCol("NAV date", r => r.t.asOf), ...cols];
    const rows = visible().map(f => ({ f, t: C.trailing(f.nav, ui.to), sel: growth(win(f)) }));
    const marks = marksList().map(k => ({ k, t: C.trailing(BM[k], ui.to) })).filter(x => x.t);
    return head + section("", tabs + table("tr", [fundCol, ret("Selected period", r => r.sel), ...base], rows, r => r.f.category) + "<h3>Benchmarks</h3>" + table("trb", [text("Index", r => BNAME[r.k]), ...base], marks));
  }
  const key = C.keys[ui.tab];
  const rows = visible().map(f => ({ f, p: C.periodReturns(f.nav, ui.to, key) }));
  const all = [...new Set(rows.flatMap(r => Object.keys(r.p)))].sort().reverse().slice(0, 24);
  const label = k => ui.tab === "month" ? dateText(k + "-01", { month: "short", year: "2-digit" }) : k;
  const cols = all.map(k => ({
    h: label(k) + (k === key(ui.to) ? " to date" : ""), num: true,
    v: r => r.p[k] ? r.p[k].ret : null,
    td: r => { const x = r.p[k]; return x ? `<td class="n ${tone(x.ret)}" style="${wash(x.ret, 0.05)}">${signed(x.ret)}${x.partial ? "*" : ""}</td>` : '<td class="n">—</td>'; }
  }));
  return head + section("", tabs + table("p" + ui.tab, [fundCol, ...cols], rows, r => r.f.category) + '<p class="note">* Part period, counted from the first NAV of the fund.</p>');
}

/* ---------- risk ---------- */
function pageRisk() {
  const rows = visible().map(f => { const b = benchKey(f); return { f, b, m: C.metrics(win(f), ui.rf, BM[b]) }; });
  const ratio = (h, k, fmt) => col(h, r => r.m.obs < 10 ? null : r.m[k] ?? null, fmt);
  const sets = {
    main: [col("Daily returns", r => r.m.obs, v => v < 30 ? v + "†" : v), ret("Return", r => r.m.total), ratio("CAGR", "cagr", pct), ratio("Volatility p.a.", "vol", pct), ratio("Sharpe", "sharpe", num), ratio("Sortino", "sortino", num), col("Max drawdown", r => r.m.mdd, pct), ratio("Return ÷ max drawdown", "retDD", num)],
    tail: [col("Max drawdown", r => r.m.mdd, pct), col("Longest underwater, days", r => r.m.ddDays, v => v), col("Current drawdown", r => r.m.curDD, pct), ratio("VaR 95%, 1 day", "var95", pct), ratio("CVaR 95%", "cvar95", pct), ratio("Positive days", "win", pct), ret("Best day", r => r.m.best), ret("Worst day", r => r.m.worst)],
    rel: [text("Benchmark", r => BNAME[r.b]), ret("Fund", r => r.m.total), ret("Index", r => r.m.benchTotal ?? null), ret("Excess", r => r.m.excess ?? null), ratio("Beta", "beta", num), ratio("Alpha p.a.", "alpha", pct), ratio("Correlation", "corr", num), ratio("Tracking error", "te", pct), ratio("Information ratio", "ir", num), ratio("Up capture", "upCap", pct), ratio("Down capture", "downCap", pct), ratio("Treynor", "treynor", num)]
  };
  const tabs = seg("risk", [["main", "Return and risk"], ["tail", "Drawdown and tail"], ["rel", "Against benchmark"]], ui.risk);
  return pageHead("Risk", periodText()) + section("", tabs + table("risk-" + ui.risk, [fundCol, ...sets[ui.risk]], rows, r => r.f.category)
    + '<p class="note">† Fewer than 30 daily returns, so ratios are not dependable. Ratios are hidden below 10.</p>');
}

/* ---------- NAV charts ---------- */
function pageChart() {
  const list = visible();
  if (!ui.picks) ui.picks = new Set([...list].sort((a, b) => growth(win(b)) - growth(win(a))).slice(0, 5).map(f => f.id));
  const chosen = list.filter(f => ui.picks.has(f.id));
  const cats = [...new Set(list.map(f => f.category))].sort();
  const picker = cats.map(c => `<div><b>${esc(c)}</b>${list.filter(f => f.category === c).map(f => `<label><input type="checkbox" data-pick="${esc(f.id)}" ${ui.picks.has(f.id) ? "checked" : ""}> ${esc(shortName(f))}</label>`).join("")}</div>`).join("");
  const maps = chosen.map(f => new Map(f.nav));
  const dates = [...new Set(chosen.flatMap(f => win(f).map(p => p[0])))].sort().reverse().slice(0, 90);
  const navCols = [dateCol("Date", d => d), ...chosen.map((f, i) => col(shortName(f), d => maps[i].get(d) ?? null, v => bad(v) ? "—" : v.toFixed(4)))];
  jobs.push(() => {
    const shape = w => ui.mode === "nav" ? w : ui.mode === "drawdown" ? underwater(w) : rebase(w);
    const sets = chosen.map(f => ({ label: shortName(f), data: shape(win(f)) }));
    if (ui.showBench && ui.mode !== "nav") (ui.bench === "auto" ? ["nifty500", "hybrid"] : [ui.bench]).forEach((k, i) => {
      const w = BM[k] && C.windowSeries(BM[k], ui.from, ui.to, false);
      if (w) sets.push({ label: BNAME[k] + " (index)", dash: true, color: i ? "#a6adba" : "#5e6878", data: shape(w) });
    });
    lineChart("c1", sets, v => bad(v) ? "—" : v.toFixed(2) + (ui.mode === "drawdown" ? "%" : ""), v => ui.mode === "drawdown" ? v.toFixed(1) + "%" : v);
  });
  return pageHead("NAV charts", periodText())
    + section("", `<div class="row noprint">${seg("mode", [["rebased", "Rebased to 100"], ["nav", "Actual NAV"], ["drawdown", "Drawdown"]], ui.mode)}
      <label class="check"><input type="checkbox" data-act="bench" ${ui.showBench ? "checked" : ""}> Show benchmarks</label><button data-act="none">Clear selection</button></div>
      <div class="picker noprint">${picker}</div><div class="chartbox"><canvas id="c1"></canvas></div>`)
    + section("NAV history", table("nav", navCols, dates), "Latest 90 dates for the selected funds.");
}

/* ---------- portfolio ---------- */
function savePortfolio() {
  try { localStorage.setItem("sif-pf", JSON.stringify(pf)); } catch (e) {}
}
const shareHash = () => "#/portfolio?p=" + pf.rows.map(r => r.id + ":" + r.w).join(",");

function mix(h) {
  if (ui.bench !== "auto") return BM[ui.bench] ? [{ series: BM[ui.bench], weight: 1 }] : null;
  const w = { nifty500: 0, nifty50: 0, debt: 0 };
  h.forEach(x => {
    const k = benchKey(x.f);
    if (k === "hybrid") { w.nifty50 += x.weight / 2; w.debt += x.weight / 2; } else w[k] += x.weight;
  });
  const parts = Object.keys(w).filter(k => w[k] > 0);
  return parts.every(k => BM[k]) ? parts.map(k => ({ series: BM[k], weight: w[k], k })) : null;
}

function pagePortfolio() {
  const ok = S.filter(f => C.windowSeries(f.nav, ui.from, ui.to, false));
  const options = sel => {
    const list = S.filter(f => ok.includes(f) || f.id === sel);
    return [...new Set(list.map(f => f.category))].sort().map(c => `<optgroup label="${esc(c)}">${list.filter(f => f.category === c).map(f => `<option value="${esc(f.id)}" ${f.id === sel ? "selected" : ""}>${esc(f.name)}</option>`).join("")}</optgroup>`).join("");
  };
  const total = pf.rows.reduce((t, r) => t + r.w, 0);
  const builder = pageHead("Portfolio builder", periodText()) + `<section class="section noprint"><h2>Allocation</h2>
    ${pf.rows.map((r, i) => `<div class="row"><select data-row="${i}" aria-label="Fund">${options(r.id)}</select><input type="number" data-w="${i}" value="${+r.w.toFixed(2)}" min="0" max="100" step="any" aria-label="Weight">%<button data-del="${i}">Remove</button></div>`).join("")}
    <div class="row actions"><button class="primary" data-act="add">Add fund</button><button data-act="equal">Equal weight</button><button data-act="clear">Clear</button><button data-act="share">Copy share link</button>
    <label class="check">Rebalance <select data-act="rebal"><option value="hold" ${pf.mode === "hold" ? "selected" : ""}>Never</option><option value="monthly" ${pf.mode === "monthly" ? "selected" : ""}>Monthly</option></select></label>
    <label class="check">Amount ₹ <input type="number" data-act="amount" value="${pf.amount}"></label>
    <span class="total ${Math.abs(total - 100) > 0.05 ? "down" : ""}">Total ${+total.toFixed(2)}%</span></div></section>`;
  const stop = msg => builder + `<section class="section alert">${msg}</section>`;
  if (!pf.rows.length) return stop("Add a fund to start building a portfolio.");
  const h = pf.rows.map(r => ({ f: S.find(f => f.id === r.id), weight: r.w / 100 })).filter(x => x.f);
  if (h.length !== pf.rows.length) return stop("A saved fund is no longer listed. Clear the portfolio and build it again.");
  h.forEach(x => { x.series = x.f.nav; });
  if (pf.rows.some(r => !(r.w > 0)) || Math.abs(total - 100) > 0.05) return stop("Give every fund a weight above zero, adding to 100%.");
  const commonStart = h.map(x => x.series[0][0]).sort().pop();
  if (h.some(x => !ok.includes(x.f))) return stop(`Not every fund has data for this period. The newest starts on ${day(commonStart)}. <button data-act="common">Start from that date</button>`);
  const res = C.portfolio(h, ui.from, ui.to, pf.mode);
  const parts = mix(h);
  if (!res) return stop("There is not enough data for these dates. Choose a longer period.");
  if (!parts) return stop("Benchmark data is missing. Check the workflow log.");
  const first = res.series[0][0], last = res.series[res.series.length - 1][0];
  const bres = C.portfolio(parts, C.addDays(first, 1), last, "monthly");
  if (!bres) return stop("The benchmark does not cover these dates yet.");
  const bench = bres.series;
  const p = C.metrics(res.series, ui.rf, bench);
  const b = C.metrics(res.series.map(x => [x[0], C.valueAt(bench, x[0])]), ui.rf, bench);
  const bname = ui.bench !== "auto" ? BNAME[ui.bench] : parts.map(x => Math.round(x.weight * 100) + "% " + BNAME[x.k]).join(", ");

  const strip = `<div class="alloc">${h.map((x, i) => `<div style="flex:${x.weight};background:${COLORS[i % COLORS.length]}"></div>`).join("")}</div>
    <div class="legend">${h.map((x, i) => `<span><i style="background:${COLORS[i % COLORS.length]}"></i>${esc(shortName(x.f))} ${pct(x.weight)}</span>`).join("")}</div>`;

  const lines = [["Total return", "total", pct], ["CAGR", "cagr", pct], ["Volatility p.a.", "vol", pct], ["Sharpe", "sharpe", num], ["Sortino", "sortino", num], ["Max drawdown", "mdd", pct], ["Longest underwater, days", "ddDays", String], ["Current drawdown", "curDD", pct], ["Return ÷ max drawdown", "retDD", num], ["VaR 95%, 1 day", "var95", pct], ["CVaR 95%", "cvar95", pct], ["Positive days", "win", pct], ["Best day", "best", pct], ["Worst day", "worst", pct], ["Beta", "beta", num], ["Alpha p.a.", "alpha", pct], ["Correlation", "corr", num], ["Tracking error", "te", pct], ["Information ratio", "ir", num], ["Up capture", "upCap", pct], ["Down capture", "downCap", pct], ["Treynor", "treynor", num]]
    .map(([label, k, f]) => ({ label, f, a: p[k] ?? null, b: b[k] ?? null }));
  const show = (r, v) => v === null ? "—" : r.f(v);
  const compare = table("cmp", [text("Measure", r => r.label),
    { h: "Portfolio", num: true, v: r => r.a, td: r => `<td class="n fund">${show(r, r.a)}</td>` },
    { h: "Benchmark", num: true, v: r => r.b, td: r => `<td class="n">${show(r, r.b)}</td>` },
    { h: "Difference", num: true, v: r => r.a === null || r.b === null ? null : r.a - r.b, td: r => {
      if (r.a === null || r.b === null) return '<td class="n">—</td>';
      const diff = r.a - r.b;
      return `<td class="n">${diff > 0 ? "+" : ""}${r.f(diff)}</td>`;
    } }], lines);

  const holdings = h.map((x, i) => {
    const a = res.series.map(point => [point[0], C.valueAt(x.series, point[0])]);
    return { f: x.f, w: x.weight, a, m: C.metrics(a, ui.rf), c: res.contrib[i] };
  });
  const hold = table("hold", [fundCol, col("Weight", r => r.w, pct), ret("Fund return", r => r.m.total), ret("Contribution", r => r.c), col("Volatility p.a.", r => r.m.vol, pct), col("Max drawdown", r => r.m.mdd, pct)], holdings);
  const corr = table("corr", [fundCol, ...holdings.map(y => ({ h: shortName(y.f), num: true, v: x => C.metrics(x.a, 0, y.a).corr ?? null, td: x => {
    const v = C.metrics(x.a, 0, y.a).corr;
    return `<td class="n" style="${bad(v) ? "" : `background:rgba(11,37,69,${(Math.abs(v) * 0.14).toFixed(3)})`}">${num(v)}</td>`;
  } }))], holdings);

  // Longest shared history, for trailing, monthly and yearly figures
  const full = C.portfolio(h, C.addDays(commonStart, 1), ui.to, pf.mode);
  const fullB = full && C.portfolio(parts, C.addDays(full.series[0][0], 1), full.series[full.series.length - 1][0], "monthly");
  let past = "";
  if (full && fullB) {
    const tr = [{ n: "Portfolio", s: full.series }, { n: "Benchmark", s: fullB.series }].map(x => ({ n: x.n, t: C.trailing(x.s, ui.to) }));
    const block = (title, id, key) => {
      const a = C.periodReturns(full.series, ui.to, key), c = C.periodReturns(fullB.series, ui.to, key);
      const rows = Object.keys(a).sort().reverse().map(k => ({ k, a: a[k].ret, b: c[k] ? c[k].ret : null }));
      return `<h3>${title}</h3>` + table(id, [text("Period", r => r.k), ret("Portfolio", r => r.a), ret("Benchmark", r => r.b), ret("Excess", r => r.b === null ? null : r.a - r.b)], rows);
    };
    past = section("Return history",
      table("ptr", [text("", r => r.n), ...[["1D", "d1"], ["1W", "w1"], ["1M", "m1"], ["3M", "m3"], ["6M", "m6"], ["1Y", "y1"], ["3Y p.a.", "y3"]].map(([l, k]) => ret(l, r => r.t[k]))], tr)
      + block("Monthly", "pm", C.keys.month) + block("Calendar year", "py", C.keys.year),
      `Uses data from ${day(full.series[0][0])}, the first date on which all selected funds existed.`);
  }

  jobs.push(() => {
    const money = s => s.map(([d, v]) => [d, v * pf.amount / 100]);
    lineChart("c2", [{ label: "Portfolio", width: 2.4, color: "#0b2545", data: money(res.series) }, { label: "Benchmark", dash: true, color: "#9a7b3f", data: money(bench) }], inr, inrShort);
    lineChart("c3", [{ label: "Portfolio", fill: true, color: "#9b2c2c", data: underwater(res.series) }, { label: "Benchmark", dash: true, color: "#8a8f98", data: underwater(bench) }], v => v.toFixed(2) + "%", v => v.toFixed(1) + "%");
  });

  return builder + kpis([
    [`Value of ${inr(pf.amount)}`, inr(pf.amount * (1 + p.total)), `${signed(p.total)} over the period`],
    ["Benchmark return", signed(p.benchTotal), esc(bname), tone(p.benchTotal)],
    ["Excess return", signed(p.excess), "Portfolio less benchmark", tone(p.excess)],
    ["Max drawdown", pct(p.mdd), "Largest fall from a peak"],
    ["Sharpe ratio", p.obs < 10 ? "—" : num(p.sharpe), `${p.obs} daily returns`]
  ])
  + (p.obs < 30 ? '<section class="section alert">This period has fewer than 30 daily returns, so annualised ratios are not dependable.</section>' : "")
  + section("Allocation", strip)
  + section(`Growth of ${inr(pf.amount)}`, '<div class="chartbox"><canvas id="c2"></canvas></div><h3>Drawdown</h3><div class="chartbox short"><canvas id="c3"></canvas></div>')
  + section("Portfolio and benchmark", compare)
  + section("Holdings", hold + "<h3>Correlation of daily returns</h3>" + corr)
  + past;
}

/* ---------- learn and method ---------- */
async function pageLearn(slug) {
  let items = [];
  try { items = await (await fetch("data/learn.json", { cache: "no-cache" })).json(); }
  catch (e) { return '<section class="section alert">Could not read data/learn.json. Check its commas and quotes.</section>'; }
  if (slug) {
    const post = items.find(x => x.file && x.file.endsWith("/" + slug + ".md"));
    if (!post) return '<section class="section">That article was not found.</section>';
    const md = await (await fetch(post.file, { cache: "no-cache" })).text();
    return `<section class="section"><article><a href="#/learn">Back to all articles</a>${window.marked ? marked.parse(md) : "<pre>" + esc(md) + "</pre>"}</article></section>`;
  }
  const media = x => {
    if (x.type === "youtube") { const m = x.url.match(/(?:youtu\.be\/|v=|shorts\/|embed\/|live\/)([\w-]{11})/); return m ? `<iframe loading="lazy" allowfullscreen title="${esc(x.title)}" src="https://www.youtube-nocookie.com/embed/${m[1]}"></iframe>` : ""; }
    if (x.type === "instagram") { const m = x.url.match(/instagram\.com\/(p|reel|tv)\/([\w-]+)/); return m ? `<iframe class="ig" loading="lazy" title="${esc(x.title)}" src="https://www.instagram.com/${m[1]}/${m[2]}/embed"></iframe>` : ""; }
    return "";
  };
  const link = x => x.type === "blog" ? `<a href="#/learn/${esc(x.file.split("/").pop().replace(".md", ""))}">Read article</a>` : `<a href="${esc(x.url)}" target="_blank" rel="noopener">${x.type === "youtube" ? "Watch on YouTube" : "View on Instagram"}</a>`;
  const shown = items.filter(x => ui.learn === "all" || x.type === ui.learn);
  return `<div class="pagehead"><div><h1>Learn</h1><p>Articles and videos on Specialised Investment Funds.</p></div></div>
    ${seg("learn", [["all", "All"], ["blog", "Articles"], ["youtube", "YouTube"], ["instagram", "Instagram"]], ui.learn)}
    <div class="library">${shown.map(x => `<section class="section">${media(x)}<h2>${esc(x.title)}</h2><p class="note">${x.date ? day(x.date) : ""}</p><p>${esc(x.summary || "")}</p>${link(x)}</section>`).join("") || "<p>Nothing here yet.</p>"}</div>`;
}

function pageMethod() {
  const src = D ? Object.values(D.benchmarks).map(b => `<li>${esc(b.label)}: ${esc(b.source)}</li>`).join("") : "";
  return pageHead("Method", "How each figure is calculated.") + `<section class="section"><article><ul>
  <li><b>Period return</b>: last NAV on or before the end date divided by the last NAV before the start date, minus 1.</li>
  <li><b>Trailing returns</b>: compared with the NAV on or before the same date that far back. Three years is annualised.</li>
  <li><b>CAGR</b>: shown only for periods of a year or more.</li>
  <li><b>Volatility</b>: sample standard deviation of daily returns, multiplied by √252.</li>
  <li><b>Sharpe</b>: mean daily return less the daily risk-free rate, divided by standard deviation, multiplied by √252.</li>
  <li><b>Sortino</b>: the same excess return divided by downside deviation below the daily risk-free rate.</li>
  <li><b>VaR 95%</b>: the boundary of the worst 5% of days. <b>CVaR</b>: the average of those days.</li>
  <li><b>Alpha and beta</b>: Jensen's alpha against the selected benchmark.</li>
  <li><b>Up and down capture</b>: average fund return divided by average benchmark return on rising or falling days.</li>
  <li>Returns do not account for exit loads or taxes.</li></ul><h3>Benchmark sources</h3><ul>${src}</ul></article></section>`;
}

/* ---------- router and events ---------- */
async function route() {
  charts.forEach(c => c.destroy()); charts = []; jobs = [];
  const [path, query] = location.hash.slice(2).split("?");
  const [page, arg] = (path || "home").split("/");
  $("#nav").innerHTML = [["home", "Overview"], ["returns", "Returns"], ["risk", "Risk"], ["chart", "NAV charts"], ["portfolio", "Portfolio"], ["learn", "Learn"], ["method", "Method"]]
    .map(([k, l]) => `<a href="#/${k}" class="${k === page ? "on" : ""}">${l}</a>`).join("");
  $("#controls").style.display = ["learn", "method"].includes(page) ? "none" : "block";
  if (query && query.startsWith("p=")) pf.rows = query.slice(2).split(",").filter(Boolean).map(x => { const [id, w] = x.split(":"); return { id, w: Number(w) }; });
  if (page === "learn") { $("#app").innerHTML = await pageLearn(arg); return; }
  if (page === "method") { $("#app").innerHTML = pageMethod(); return; }
  if (!D) { $("#app").innerHTML = '<section class="section alert">No data yet. Run the workflow in the GitHub Actions tab.</section>'; return; }
  const pages = { home: pageHome, returns: pageReturns, risk: pageRisk, chart: pageChart, portfolio: pagePortfolio };
  $("#app").innerHTML = (pages[page] || pageHome)();
  jobs.forEach(run => run());
}

function changed() { savePortfolio(); if (location.hash.includes("?")) history.replaceState(null, "", "#/portfolio"); route(); }

$("#app").addEventListener("click", e => {
  const el = e.target.closest("th,button");
  if (!el) return;
  const d = el.dataset;
  if (d.t) { const s = sorts[d.t], i = Number(d.i); if (!s || s.i !== i) sorts[d.t] = { i, dir: -1 }; else if (s.dir === -1) s.dir = 1; else delete sorts[d.t]; route(); }
  else if (d.tab) { ui.tab = d.tab; route(); }
  else if (d.risk) { ui.risk = d.risk; route(); }
  else if (d.mode) { ui.mode = d.mode; route(); }
  else if (d.learn) { ui.learn = d.learn; route(); }
  else if (d.del !== undefined) { pf.rows.splice(Number(d.del), 1); changed(); }
  else if (d.act === "print") window.print();
  else if (d.act === "none") { ui.picks = new Set(); route(); }
  else if (d.act === "add") {
    const next = S.find(f => C.windowSeries(f.nav, ui.from, ui.to, false) && !pf.rows.some(r => r.id === f.id));
    if (next) { pf.rows.push({ id: next.id, w: Math.max(0, +(100 - pf.rows.reduce((t, r) => t + r.w, 0)).toFixed(2)) }); changed(); }
  }
  else if (d.act === "equal") { pf.rows.forEach(r => { r.w = 100 / pf.rows.length; }); changed(); }
  else if (d.act === "clear") { pf.rows = []; changed(); }
  else if (d.act === "share") { const url = location.origin + location.pathname + shareHash(); navigator.clipboard.writeText(url).then(() => { el.textContent = "Link copied"; }, () => prompt("Copy this link", url)); }
  else if (d.act === "common") { ui.preset = null; setDates(C.addDays(pf.rows.map(r => S.find(f => f.id === r.id).nav[0][0]).sort().pop(), 1), ui.to); }
});

$("#app").addEventListener("change", e => {
  const t = e.target, d = t.dataset;
  if (d.pick) { t.checked ? ui.picks.add(d.pick) : ui.picks.delete(d.pick); route(); }
  else if (d.act === "bench") { ui.showBench = t.checked; route(); }
  else if (d.row !== undefined) { pf.rows[d.row].id = t.value; changed(); }
  else if (d.w !== undefined) { pf.rows[d.w].w = Number(t.value); changed(); }
  else if (d.act === "rebal") { pf.mode = t.value; changed(); }
  else if (d.act === "amount") { pf.amount = Number(t.value) || 1000000; changed(); }
});

function markPreset() {
  document.querySelectorAll("#presets button").forEach(x => x.classList.toggle("on", x.dataset.p === ui.preset));
}

function setDates(from, to) {
  if (from >= to) from = C.addDays(to, -1);
  ui.from = $("#from").value = from;
  ui.to = $("#to").value = to;
  ui.picks = null;
  markPreset();
  route();
}

async function init() {
  if (window.Chart) {
    Chart.defaults.font.family = "'Source Sans 3', system-ui, sans-serif";
    Chart.defaults.font.size = 12.5;
    Chart.defaults.color = "#5e6878";
  }
  try {
    const saved = JSON.parse(localStorage.getItem("sif-pf"));
    if (saved) Object.assign(pf, saved);
  } catch (e) {}
  try {
    const r = await fetch("data/data.json", { cache: "no-cache" });
    if (!r.ok) throw new Error("missing");
    D = await r.json();
  } catch (e) { D = null; }
  if (D) {
    S = D.schemes.filter(f => f.nav.length > 1).sort((a, b) => a.name.localeCompare(b.name));
    LATEST = S.map(f => f.nav[f.nav.length - 1][0]).sort().pop();
    for (const k in D.benchmarks) BM[k] = D.benchmarks[k].nav;
    if (BM.nifty50 && BM.debt) {
      const start = [BM.nifty50[0][0], BM.debt[0][0]].sort().pop();
      const end = [BM.nifty50.at(-1)[0], BM.debt.at(-1)[0]].sort()[0];
      const mixed = C.portfolio([{ series: BM.nifty50, weight: 0.5 }, { series: BM.debt, weight: 0.5 }], C.addDays(start, 1), end, "monthly");
      if (mixed) BM.hybrid = mixed.series;
    }
    $("#cat").innerHTML = ["All", ...new Set(S.map(f => f.category).sort())].map(c => `<option>${esc(c)}</option>`).join("");
    const [y, m] = LATEST.split("-").map(Number);
    const monthStart = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10);
    ui.from = $("#from").value = monthStart;
    ui.to = $("#to").value = LATEST;
    $("#from").max = $("#to").max = LATEST;
    const first = S.map(f => f.nav[0][0]).sort()[0];
    const presets = { "Default": null, "1M": 1, "3M": 3, "6M": 6, "1Y": 12, "Max": 0 };
    $("#presets").innerHTML = Object.keys(presets).map(k => `<button data-p="${k}">${k}</button>`).join("");
    markPreset();
    $("#presets").onclick = e => {
      const k = e.target.dataset.p;
      if (!k) return;
      const n = presets[k];
      const from = n === null ? monthStart : n === 0 ? C.addDays(first, 1) : C.addDays(C.addMonths(LATEST, -n), 1);
      if (n === 0 && !ui.late) { ui.late = autoLate = true; }
      else if (n !== 0 && autoLate) { ui.late = autoLate = false; }
      $("#late").checked = ui.late;
      ui.preset = k;
      setDates(from, LATEST);
    };
    $("#from").onchange = e => { if (e.target.value) { ui.preset = null; setDates(e.target.value, ui.to); } };
    $("#to").onchange = e => { if (e.target.value) { ui.preset = null; setDates(ui.from, e.target.value > LATEST ? LATEST : e.target.value); } };
    $("#cat").onchange = e => { ui.cat = e.target.value; ui.picks = null; route(); };
    $("#bench").onchange = e => { ui.bench = e.target.value; route(); };
    $("#rf").onchange = e => { ui.rf = Number(e.target.value) / 100; route(); };
    $("#late").onchange = e => { ui.late = e.target.checked; autoLate = false; ui.picks = null; route(); };
  }
  window.onhashchange = route;
  window.onbeforeprint = () => charts.forEach(c => c.resize());
  route();
}
init();

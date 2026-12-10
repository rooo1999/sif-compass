const C = window.Calc;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const bad = v => v === null || v === undefined || !isFinite(v);
const pct = v => bad(v) ? "—" : (v * 100).toFixed(2) + "%";
const num = v => bad(v) ? "—" : v.toFixed(2);
const inr = v => "₹" + Math.round(v).toLocaleString("en-IN");
const day = d => new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const COLORS = ["#7c3aed", "#ec4899", "#f59e0b", "#0d9488", "#2563eb", "#dc2626", "#65a30d", "#0891b2", "#9333ea", "#ea580c"];
const BNAME = { nifty500: "Nifty 500", nifty50: "Nifty 50", hybrid: "Hybrid 50:50", debt: "Debt" };

let D = null, S = [], BM = {}, LATEST = "", charts = [], sorts = {};
const ui = { from: "", to: "", cat: "All", bench: "auto", rf: 0.06, late: false, tab: "trailing", mode: "rebased", picks: null, showBench: true, learn: "all" };
const pf = { rows: [], mode: "hold", amount: 1000000 };

/* ---------- helpers ---------- */
const tint = (v, scale) => bad(v) ? "" : `background:rgba(${v >= 0 ? "16,185,129" : "244,63,94"},${Math.min(Math.abs(v) / scale, 1) * 0.4 + 0.04})`;
const col = (h, get, fmt) => ({ h, v: get, td: r => `<td class="n">${fmt(get(r))}</td>` });
const heat = (h, get, scale = 0.05) => ({ h, v: get, td: r => `<td class="n" style="${tint(get(r), scale)}">${pct(get(r))}</td>` });
const text = (h, get) => ({ h, v: get, td: r => `<td>${esc(get(r))}</td>` });
const fundCol = { h: "SIF", v: r => r.f.name, td: r => `<td><b>${esc(r.f.name)}</b><small>${esc(r.f.amc)}</small></td>` };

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
  const heads = cols.map((c, i) => `<th data-t="${id}" data-i="${i}">${esc(c.h)}${st && st.i === i ? (st.dir < 0 ? " ▼" : " ▲") : ""}</th>`).join("");
  return `<div class="scroll"><table><thead><tr>${heads}</tr></thead><tbody>${body || `<tr><td colspan="${cols.length}">No SIFs have data for these dates.</td></tr>`}</tbody></table></div>`;
}

function lineChart(id, sets, fmt) {
  if (!window.Chart || !$("#" + id)) return;
  const labels = [...new Set(sets.flatMap(s => s.data.map(p => p[0])))].sort();
  charts.push(new Chart($("#" + id), {
    type: "line",
    data: { labels, datasets: sets.map((s, i) => {
      const m = new Map(s.data), c = COLORS[i % COLORS.length];
      return { label: s.label, data: labels.map(d => m.get(d) ?? null), borderColor: c, backgroundColor: c, borderWidth: 2, borderDash: s.dash ? [6, 4] : [], pointRadius: 0, spanGaps: true };
    }) },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
      plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${fmt(c.parsed.y)}` } } },
      scales: { x: { ticks: { maxTicksLimit: 8 } } } }
  }));
}

const win = f => C.windowSeries(f.nav, ui.from, ui.to, ui.late);
const visible = () => S.filter(f => (ui.cat === "All" || f.category === ui.cat) && win(f));
const benchKey = f => ui.bench !== "auto" ? ui.bench : f.group === "Hybrid" ? "hybrid" : f.group === "Debt" ? "debt" : "nifty500";
const growth = w => w[w.length - 1][1] / w[0][1] - 1;
const periodNote = () => `<p class="note">${day(ui.from)} to ${day(ui.to)}, measured from the last NAV before the start date.</p>`;

/* ---------- pages ---------- */
function pageHome() {
  const rows = visible().map(f => ({ f, ret: growth(win(f)) }));
  const cats = [...new Set(rows.map(r => r.f.category))].sort();
  const ranked = [...rows].sort((a, b) => b.ret - a.ret);
  const cols = [fundCol, text("Category", r => r.f.category), heat("Return", r => r.ret)];
  const marks = Object.keys(BM).map(k => ({ k, w: C.windowSeries(BM[k], ui.from, ui.to, false) })).filter(x => x.w);
  return `<div class="card hero"><h1>Find your way around SIFs</h1><p>Returns, risk and portfolio testing for India's Specialised Investment Funds. Regular Growth plans only. NAVs up to ${day(LATEST)}.</p></div>
  <div class="grid">
    <div class="tile">SIFs tracked<big>${S.length}</big></div>
    <div class="tile">Fund houses<big>${new Set(S.map(f => f.amc)).size}</big></div>
    <div class="tile">Available for these dates<big>${rows.length}</big></div>
    <div class="tile">Positive in this period<big>${rows.filter(r => r.ret > 0).length}</big></div>
  </div>${periodNote()}
  <div class="grid">${cats.map(c => {
    const g = ranked.filter(r => r.f.category === c), avg = g.reduce((t, r) => t + r.ret, 0) / g.length;
    return `<div class="tile">${esc(c)}<big>${pct(avg)}</big>average of ${g.length}<br><small>Best: ${esc(g[0].f.amc)} (${pct(g[0].ret)})</small></div>`;
  }).join("")}</div>
  <div class="card"><h3>🚀 Top 5</h3>${table("top", cols, ranked.slice(0, 5))}</div>
  <div class="card"><h3>🐢 Bottom 5</h3>${table("bot", cols, ranked.slice(-5).reverse())}</div>
  <div class="card"><h3>Benchmarks</h3>${table("bm", [text("Index", r => BNAME[r.k]), heat("Return", r => growth(r.w))], marks)}</div>`;
}

function pageReturns() {
  const tabs = [["trailing", "Trailing"], ["month", "Month on month"], ["year", "Calendar year"], ["fy", "Financial year"]];
  const bar = `<div class="row">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${ui.tab === k ? "on" : ""}">${l}</button>`).join("")}</div>`;
  if (ui.tab === "trailing") {
    const T = (h, k) => heat(h, r => r.t[k]);
    const cols = [col("NAV", r => r.t.nav, v => v.toFixed(4)), text("As on", r => r.t.asOf), T("1D", "d1"), T("1W", "w1"), T("1M", "m1"), T("3M", "m3"), T("6M", "m6"), T("1Y", "y1"), T("3Y p.a.", "y3"), T("Since first NAV", "si")];
    const rows = visible().map(f => ({ f, t: C.trailing(f.nav, ui.to), sel: growth(win(f)) }));
    const marks = Object.keys(BM).map(k => ({ k, t: C.trailing(BM[k], ui.to) })).filter(x => x.t);
    return `<div class="card">${bar}<p class="note">As of the To date. A dash means the fund is not old enough.</p>
      ${table("tr", [fundCol, heat("Selected period", r => r.sel), ...cols], rows, r => r.f.category)}
      <h3>Benchmarks</h3>${table("trb", [text("Index", r => BNAME[r.k]), ...cols], marks)}</div>`;
  }
  const key = C.keys[ui.tab];
  const rows = visible().map(f => ({ f, p: C.periodReturns(f.nav, ui.to, key) }));
  const all = [...new Set(rows.flatMap(r => Object.keys(r.p)))].sort().reverse().slice(0, 24);
  const label = k => ui.tab === "month" ? new Date(k + "-01T00:00:00Z").toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" }) : k;
  const cols = all.map(k => ({
    h: label(k) + (k === key(ui.to) ? " (to date)" : ""),
    v: r => r.p[k] ? r.p[k].ret : null,
    td: r => { const x = r.p[k]; return x ? `<td class="n" style="${tint(x.ret, 0.05)}">${pct(x.ret)}${x.partial ? "*" : ""}</td>` : '<td class="n">—</td>'; }
  }));
  return `<div class="card">${bar}<p class="note">* Partial period, counted from the fund's first NAV.</p>${table("p" + ui.tab, [fundCol, ...cols], rows, r => r.f.category)}</div>`;
}

function pageRisk() {
  const rows = visible().map(f => { const b = benchKey(f); return { f, b, m: C.metrics(win(f), ui.rf, BM[b]) }; });
  const m = (h, k, fmt) => col(h, r => r.m.obs < 10 ? null : r.m[k] ?? null, fmt);
  const cols = [fundCol,
    col("Days", r => r.m.obs, v => v < 30 ? v + " ⚠️" : v),
    heat("Return", r => r.m.total), m("CAGR", "cagr", pct), m("Volatility", "vol", pct), m("Sharpe", "sharpe", num), m("Sortino", "sortino", num),
    col("Max drawdown", r => r.m.mdd, pct), col("Longest underwater (days)", r => r.m.ddDays, v => v), col("Current drawdown", r => r.m.curDD, pct),
    m("Return ÷ Max DD", "retDD", num), m("VaR 95% (1 day)", "var95", pct), m("CVaR 95%", "cvar95", pct), m("Positive days", "win", pct),
    col("Best day", r => r.m.best, pct), col("Worst day", r => r.m.worst, pct),
    text("Benchmark", r => BNAME[r.b]), col("Benchmark return", r => r.m.benchTotal ?? null, pct), heat("Excess", r => r.m.excess ?? null),
    m("Beta", "beta", num), m("Alpha p.a.", "alpha", pct), m("Correlation", "corr", num), m("Tracking error", "te", pct), m("Information ratio", "ir", num),
    m("Up capture", "upCap", pct), m("Down capture", "downCap", pct), m("Treynor", "treynor", num)];
  return `<div class="card"><h2>Risk report</h2>${periodNote()}<p class="note">⚠️ Under 30 daily returns: treat ratios as noise. Ratios are hidden under 10. Click a heading to sort.</p>${table("risk", cols, rows, r => r.f.category)}</div>`;
}

function pageChart() {
  const list = visible();
  if (!ui.picks) ui.picks = new Set([...list].sort((a, b) => growth(win(b)) - growth(win(a))).slice(0, 5).map(f => f.id));
  const chosen = list.filter(f => ui.picks.has(f.id));
  const modes = [["rebased", "Rebased to 100"], ["nav", "Actual NAV"], ["drawdown", "Drawdown"]];
  const dates = [...new Set(chosen.flatMap(f => win(f).map(p => p[0])))].sort().reverse().slice(0, 90);
  const navCols = [text("Date", r => r), ...chosen.map(f => col(f.amc + " · " + f.category, d => { const i = f.nav.find(p => p[0] === d); return i ? i[1] : null; }, v => bad(v) ? "—" : v.toFixed(4)))];
  setTimeout(() => {
    const sets = chosen.map(f => {
      const w = win(f);
      const data = ui.mode === "nav" ? w : ui.mode === "drawdown" ? C.drawdown(w).series.map(([d, v]) => [d, v * 100]) : w.map(([d, v]) => [d, v / w[0][1] * 100]);
      return { label: f.name, data };
    });
    if (ui.showBench && ui.mode !== "nav") (ui.bench === "auto" ? ["nifty500", "hybrid"] : [ui.bench]).forEach(k => {
      const w = BM[k] && C.windowSeries(BM[k], ui.from, ui.to, false);
      if (w) sets.push({ label: BNAME[k], dash: true, data: ui.mode === "drawdown" ? C.drawdown(w).series.map(([d, v]) => [d, v * 100]) : w.map(([d, v]) => [d, v / w[0][1] * 100]) });
    });
    lineChart("c1", sets, v => bad(v) ? "—" : v.toFixed(2) + (ui.mode === "drawdown" ? "%" : ""));
  });
  return `<div class="card"><h2>NAV charts</h2><div class="row">${modes.map(([k, l]) => `<button data-mode="${k}" class="${ui.mode === k ? "on" : ""}">${l}</button>`).join("")}
    <label><input type="checkbox" data-act="bench" ${ui.showBench ? "checked" : ""}> Benchmark</label><button data-act="none">Clear</button></div>
    <div class="chips">${list.map(f => `<label><input type="checkbox" data-pick="${esc(f.id)}" ${ui.picks.has(f.id) ? "checked" : ""}> ${esc(f.name)}</label>`).join("")}</div>
    <div class="chart"><canvas id="c1"></canvas></div></div>
    <div class="card"><h3>NAV table (latest 90 dates)</h3>${table("nav", navCols, dates)}</div>`;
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
  const builder = `<div class="card"><h2>🧪 Portfolio lab</h2>${periodNote()}
    ${pf.rows.map((r, i) => `<div class="row"><select data-row="${i}">${options(r.id)}</select><input type="number" data-w="${i}" value="${r.w}" min="0" max="100" step="any"> %<button data-del="${i}">✕</button></div>`).join("")}
    <div class="row"><button class="primary" data-act="add">+ Add SIF</button><button data-act="equal">Equal weight</button><button data-act="clear">Clear</button><button data-act="share">Copy share link</button>
    <label>Rebalance <select data-act="rebal"><option value="hold" ${pf.mode === "hold" ? "selected" : ""}>Never (buy and hold)</option><option value="monthly" ${pf.mode === "monthly" ? "selected" : ""}>Monthly</option></select></label>
    <label>Amount ₹ <input type="number" data-act="amount" value="${pf.amount}"></label><b>Total: ${+total.toFixed(2)}%</b></div></div>`;
  const stop = msg => builder + `<div class="card warn">${msg}</div>`;
  if (!pf.rows.length) return stop("Add one or more SIFs to start.");
  const h = pf.rows.map(r => ({ f: S.find(f => f.id === r.id), weight: r.w / 100 })).filter(x => x.f);
  h.forEach(x => { x.series = x.f.nav; });
  if (h.length !== pf.rows.length) return stop("A saved fund no longer exists. Clear and rebuild.");
  if (pf.rows.some(r => !(r.w > 0)) || Math.abs(total - 100) > 0.05) return stop("Every weight must be above zero and together add to 100%.");
  const commonStart = h.map(x => x.series[0][0]).sort().pop();
  if (h.some(x => !ok.includes(x.f))) return stop(`Not every fund has data for this period. The newest one starts on ${day(commonStart)}. <button data-act="common">Start from there</button>`);
  const res = C.portfolio(h, ui.from, ui.to, pf.mode);
  const parts = mix(h);
  if (!res) return stop("Not enough data for these dates.");
  if (!parts) return stop("Benchmark data is missing. Check the workflow log.");
  const first = res.series[0][0], last = res.series[res.series.length - 1][0];
  const bres = C.portfolio(parts, C.addDays(first, 1), last, "monthly");
  if (!bres) return stop("The benchmark does not cover these dates yet.");
  const bench = bres.series;
  const p = C.metrics(res.series, ui.rf, bench);
  const b = C.metrics(res.series.map(x => [x[0], C.valueAt(bench, x[0])]), ui.rf, bench);

  const lines = [["Total return", "total", pct], ["CAGR", "cagr", pct], ["Volatility p.a.", "vol", pct], ["Sharpe", "sharpe", num], ["Sortino", "sortino", num], ["Max drawdown", "mdd", pct], ["Longest underwater (days)", "ddDays", v => v], ["Current drawdown", "curDD", pct], ["Return ÷ Max DD", "retDD", num], ["VaR 95% (1 day)", "var95", pct], ["CVaR 95%", "cvar95", pct], ["Positive days", "win", pct], ["Best day", "best", pct], ["Worst day", "worst", pct], ["Beta", "beta", num], ["Alpha p.a.", "alpha", pct], ["Correlation", "corr", num], ["Tracking error", "te", pct], ["Information ratio", "ir", num], ["Up capture", "upCap", pct], ["Down capture", "downCap", pct], ["Treynor", "treynor", num]]
    .map(([label, k, f]) => ({ label, k, f, a: p[k] ?? null, b: b[k] ?? null }));
  const pctRows = ["total", "cagr", "vol", "mdd", "curDD", "var95", "cvar95", "win", "best", "worst"].map(k => lines.find(l => l.k === k));
  const compare = table("cmp", [text("Measure", r => r.label),
    { h: "Portfolio", v: r => r.a, td: r => `<td class="n">${r.a === null ? "—" : r.f(r.a)}</td>` },
    { h: "Benchmark", v: r => r.b, td: r => `<td class="n">${r.b === null ? "—" : r.f(r.b)}</td>` },
    { h: "Difference", v: r => r.a === null || r.b === null ? null : r.a - r.b, td: r => `<td class="n">${pctRows.includes(r) && r.a !== null && r.b !== null ? pct(r.a - r.b) : "—"}</td>` }], lines);

  // Longest shared history, for trailing, monthly and yearly figures
  const full = C.portfolio(h, C.addDays(commonStart, 1), ui.to, pf.mode);
  const fullB = full && C.portfolio(parts, C.addDays(full.series[0][0], 1), full.series[full.series.length - 1][0], "monthly");
  let history = "";
  if (full && fullB) {
    const both = [{ n: "Portfolio", s: full.series }, { n: "Benchmark", s: fullB.series }];
    const tr = both.map(x => ({ n: x.n, t: C.trailing(x.s, ui.to) }));
    const block = (title, id, key) => {
      const a = C.periodReturns(full.series, ui.to, key), c = C.periodReturns(fullB.series, ui.to, key);
      const rows = Object.keys(a).sort().reverse().map(k => ({ k, a: a[k].ret, b: c[k] ? c[k].ret : null }));
      return `<h3>${title}</h3>` + table(id, [text("Period", r => r.k), heat("Portfolio", r => r.a), heat("Benchmark", r => r.b), heat("Excess", r => r.b === null ? null : r.a - r.b)], rows);
    };
    history = `<div class="card"><h3>Trailing returns</h3><p class="note">Uses history since ${day(full.series[0][0])}, when all holdings existed.</p>
      ${table("ptr", [text("", r => r.n), ...[["1D", "d1"], ["1W", "w1"], ["1M", "m1"], ["3M", "m3"], ["6M", "m6"], ["1Y", "y1"], ["3Y p.a.", "y3"]].map(([l, k]) => heat(l, r => r.t[k]))], tr)}
      ${block("Month on month", "pm", C.keys.month)}${block("Year on year (calendar)", "py", C.keys.year)}</div>`;
  }

  const holdings = h.map((x, i) => ({ f: x.f, w: x.weight, m: C.metrics(win(x.f), ui.rf), c: res.contrib[i], a: res.series.map(p2 => [p2[0], C.valueAt(x.series, p2[0])]) }));
  const hold = table("hold", [fundCol, col("Weight", r => r.w, pct), heat("Fund return", r => r.m.total), heat("Contribution", r => r.c), col("Volatility", r => r.m.vol, pct), col("Max drawdown", r => r.m.mdd, pct)], holdings);
  const corr = table("corr", [fundCol, ...holdings.map(y => col(y.f.amc + " · " + y.f.category, x => C.metrics(x.a, 0, y.a).corr ?? null, num))], holdings);
  const bname = ui.bench !== "auto" ? BNAME[ui.bench] : parts.map(x => Math.round(x.weight * 100) + "% " + BNAME[x.k]).join(" + ");

  setTimeout(() => {
    lineChart("c2", [{ label: "Portfolio", data: res.series.map(([d, v]) => [d, v * pf.amount / 100]) }, { label: "Benchmark", dash: true, data: bench.map(([d, v]) => [d, v * pf.amount / 100]) }], inr);
    lineChart("c3", [{ label: "Portfolio", data: C.drawdown(res.series).series.map(([d, v]) => [d, v * 100]) }, { label: "Benchmark", dash: true, data: C.drawdown(bench).series.map(([d, v]) => [d, v * 100]) }], v => v.toFixed(2) + "%");
  });
  return builder + `<div class="grid">
    <div class="tile">${inr(pf.amount)} became<big>${inr(pf.amount * (1 + p.total))}</big>${pct(p.total)}</div>
    <div class="tile">Benchmark<big>${pct(p.benchTotal)}</big>${esc(bname)}</div>
    <div class="tile">Excess return<big>${pct(p.excess)}</big>${p.excess >= 0 ? "Ahead 🎉" : "Behind"}</div>
    <div class="tile">Max drawdown<big>${pct(p.mdd)}</big>Sharpe ${num(p.sharpe)}</div></div>
    ${p.obs < 30 ? '<div class="card warn">Under 30 daily returns. Ratios are not reliable yet.</div>' : ""}
    <div class="card"><h3>Growth</h3><div class="chart"><canvas id="c2"></canvas></div><h3>Drawdown</h3><div class="chart"><canvas id="c3"></canvas></div></div>
    <div class="card"><h3>Portfolio vs benchmark</h3>${compare}</div>
    <div class="card"><h3>Holdings and contribution</h3>${hold}<h3>Correlation of daily returns</h3>${corr}</div>${history}`;
}

/* ---------- learn and method ---------- */
async function pageLearn(slug) {
  let items = [];
  try { items = await (await fetch("data/learn.json", { cache: "no-cache" })).json(); }
  catch (e) { return '<div class="card warn">Could not read data/learn.json. Check its commas and quotes.</div>'; }
  if (slug) {
    const post = items.find(x => x.file && x.file.endsWith("/" + slug + ".md"));
    if (!post) return '<div class="card">Post not found.</div>';
    const md = await (await fetch(post.file, { cache: "no-cache" })).text();
    return `<div class="card"><article><a href="#/learn">← All lessons</a>${window.marked ? marked.parse(md) : "<pre>" + esc(md) + "</pre>"}</article></div>`;
  }
  const media = x => {
    if (x.type === "youtube") { const m = x.url.match(/(?:youtu\.be\/|v=|shorts\/|embed\/|live\/)([\w-]{11})/); return m ? `<iframe loading="lazy" allowfullscreen src="https://www.youtube-nocookie.com/embed/${m[1]}"></iframe>` : ""; }
    if (x.type === "instagram") { const m = x.url.match(/instagram\.com\/(p|reel|tv)\/([\w-]+)/); return m ? `<iframe class="ig" loading="lazy" src="https://www.instagram.com/${m[1]}/${m[2]}/embed"></iframe>` : ""; }
    return "";
  };
  const link = x => x.type === "blog" ? "#/learn/" + x.file.split("/").pop().replace(".md", "") : x.url;
  return `<div class="card hero"><h1>📚 Learn SIFs</h1><p>Articles and videos.</p></div>
    <div class="row">${["all", "blog", "youtube", "instagram"].map(t => `<button data-learn="${t}" class="${ui.learn === t ? "on" : ""}">${t}</button>`).join("")}</div>
    <div class="grid">${items.filter(x => ui.learn === "all" || x.type === ui.learn).map(x => `<div class="card">${media(x)}<h3>${esc(x.title)}</h3><p class="note">${esc(x.date || "")}</p><p>${esc(x.summary || "")}</p><a href="${esc(link(x))}" ${x.type === "blog" ? "" : 'target="_blank" rel="noopener"'}>${x.type === "blog" ? "Read" : "Open"} →</a></div>`).join("")}</div>`;
}

function pageMethod() {
  const src = D ? Object.values(D.benchmarks).map(b => `<li>${esc(b.label)}: ${esc(b.source)}</li>`).join("") : "";
  return `<div class="card"><article><h2>How the numbers work</h2><ul>
  <li><b>Period return</b>: last NAV on or before the To date ÷ last NAV before the From date, minus 1.</li>
  <li><b>1W to 3Y</b>: compared with the NAV on or before the same date that far back. 3Y is annualised.</li>
  <li><b>CAGR</b>: shown only for periods of a year or more.</li>
  <li><b>Volatility</b>: sample standard deviation of daily returns × √252.</li>
  <li><b>Sharpe</b>: (mean daily return − risk-free ÷ 252) ÷ standard deviation × √252.</li>
  <li><b>Sortino</b>: the same top line, divided by downside deviation below the daily risk-free rate.</li>
  <li><b>VaR 95%</b>: historical, the boundary of the worst 5% of days. <b>CVaR</b>: the average of those days.</li>
  <li><b>Alpha, beta</b>: Jensen's alpha against the selected benchmark.</li>
  <li><b>Up or down capture</b>: average fund return ÷ average benchmark return on benchmark up or down days.</li>
  <li>Returns ignore exit loads and taxes.</li></ul><h3>Benchmark sources</h3><ul>${src}</ul></article></div>`;
}

/* ---------- router and events ---------- */
async function route() {
  charts.forEach(c => c.destroy()); charts = [];
  const [path, query] = location.hash.slice(2).split("?");
  const [page, arg] = (path || "home").split("/");
  $("#nav").innerHTML = [["home", "Overview"], ["returns", "Returns"], ["risk", "Risk"], ["chart", "NAV charts"], ["portfolio", "Portfolio lab"], ["learn", "Learn"], ["method", "Method"]]
    .map(([k, l]) => `<a href="#/${k}" class="${k === page ? "on" : ""}">${l}</a>`).join("");
  $("#controls").style.display = ["learn", "method"].includes(page) ? "none" : "flex";
  if (query && query.startsWith("p=")) pf.rows = query.slice(2).split(",").filter(Boolean).map(x => { const [id, w] = x.split(":"); return { id, w: Number(w) }; });
  if (page === "learn") { $("#app").innerHTML = await pageLearn(arg); return; }
  if (page === "method") { $("#app").innerHTML = pageMethod(); return; }
  if (!D) { $("#app").innerHTML = '<div class="card warn">No data yet. Run the workflow in the GitHub Actions tab.</div>'; return; }
  const pages = { home: pageHome, returns: pageReturns, risk: pageRisk, chart: pageChart, portfolio: pagePortfolio };
  $("#app").innerHTML = (pages[page] || pageHome)();
}

function changed() { savePortfolio(); if (location.hash.includes("?")) history.replaceState(null, "", "#/portfolio"); route(); }

$("#app").addEventListener("click", e => {
  const d = e.target.dataset;
  if (d.t) { const s = sorts[d.t], i = Number(d.i); if (!s || s.i !== i) sorts[d.t] = { i, dir: -1 }; else if (s.dir === -1) s.dir = 1; else delete sorts[d.t]; route(); }
  else if (d.tab) { ui.tab = d.tab; route(); }
  else if (d.mode) { ui.mode = d.mode; route(); }
  else if (d.learn) { ui.learn = d.learn; route(); }
  else if (d.del !== undefined) { pf.rows.splice(Number(d.del), 1); changed(); }
  else if (d.act === "none") { ui.picks = new Set(); route(); }
  else if (d.act === "add") {
    const next = S.find(f => C.windowSeries(f.nav, ui.from, ui.to, false) && !pf.rows.some(r => r.id === f.id));
    if (next) { pf.rows.push({ id: next.id, w: Math.max(0, +(100 - pf.rows.reduce((t, r) => t + r.w, 0)).toFixed(2)) }); changed(); }
  }
  else if (d.act === "equal") { pf.rows.forEach(r => { r.w = 100 / pf.rows.length; }); changed(); }
  else if (d.act === "clear") { pf.rows = []; changed(); }
  else if (d.act === "share") { const url = location.origin + location.pathname + shareHash(); navigator.clipboard.writeText(url).then(() => { e.target.textContent = "Copied ✓"; }, () => prompt("Copy this link", url)); }
  else if (d.act === "common") { setDates(C.addDays(pf.rows.map(r => S.find(f => f.id === r.id).nav[0][0]).sort().pop(), 1), ui.to); }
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

function setDates(from, to) {
  if (from >= to) from = C.addDays(to, -1);
  ui.from = $("#from").value = from;
  ui.to = $("#to").value = to;
  ui.picks = null;
  route();
}

async function init() {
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
    ui.from = $("#from").value = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10);
    ui.to = $("#to").value = LATEST;
    $("#from").max = $("#to").max = LATEST;
    const first = S.map(f => f.nav[0][0]).sort()[0];
    const presets = { "Default": null, "1M": 1, "3M": 3, "6M": 6, "1Y": 12, "Max": 0 };
    $("#presets").innerHTML = Object.keys(presets).map(k => `<button data-p="${k}">${k}</button>`).join(" ");
    $("#presets").onclick = e => {
      const k = e.target.dataset.p;
      if (!k) return;
      const n = presets[k];
      const from = n === null ? new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10) : n === 0 ? C.addDays(first, 1) : C.addDays(C.addMonths(LATEST, -n), 1);
      if (n === 0) { ui.late = $("#late").checked = true; }
      setDates(from, LATEST);
    };
    $("#from").onchange = e => e.target.value && setDates(e.target.value, ui.to);
    $("#to").onchange = e => e.target.value && setDates(ui.from, e.target.value > LATEST ? LATEST : e.target.value);
    $("#cat").onchange = e => { ui.cat = e.target.value; ui.picks = null; route(); };
    $("#bench").onchange = e => { ui.bench = e.target.value; route(); };
    $("#rf").onchange = e => { ui.rf = Number(e.target.value) / 100; route(); };
    $("#late").onchange = e => { ui.late = e.target.checked; ui.picks = null; route(); };
  }
  window.onhashchange = route;
  route();
}
init();

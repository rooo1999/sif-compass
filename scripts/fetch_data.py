import csv, gzip, json, re, sys, time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

DATA = Path(__file__).resolve().parent.parent / "data"
OUT = DATA / "data.json"
LIST_URL = "https://www.amfiindia.com/api/sif-latest-nav"
HIST_URL = "https://www.amfiindia.com/api/sif-nav-history"
FIRST_DAY = date(2025, 9, 1)
BENCH = {
    "nifty500": dict(label="Nifty 500 TRI proxy", code=147625, query="Motilal Oswal Nifty 500 Index", must=["motilal", "nifty 500 index"]),
    "nifty50": dict(label="Nifty 50 TRI proxy", code=120716, query="UTI Nifty 50 Index", must=["uti", "nifty 50 index"]),
    "debt": dict(label="Debt proxy", code=None, query="HDFC Corporate Bond Fund", must=["hdfc", "corporate bond"]),
}


def get_json(url, tries=4):
    error = None
    for attempt in range(tries):
        try:
            req = Request(url, headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126 Safari/537.36",
                "Accept": "application/json", "Accept-Encoding": "gzip"})
            with urlopen(req, timeout=60) as res:
                raw = res.read()
                if res.headers.get("Content-Encoding") == "gzip":
                    raw = gzip.decompress(raw)
            return json.loads(raw.decode("utf-8-sig"))
        except Exception as exc:
            error = exc
            time.sleep(3 * (attempt + 1))
    raise RuntimeError(f"{url} -> {error}")


def walk(node):
    if isinstance(node, dict):
        yield node
        for value in node.values():
            yield from walk(value)
    elif isinstance(node, list):
        for value in node:
            yield from walk(value)


def parse_date(text):
    text = str(text).strip().split("T")[0]
    for fmt in ("%d-%b-%Y", "%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%d %b %Y"):
        try:
            return datetime.strptime(text, fmt).date().isoformat()
        except ValueError:
            pass
    return None


def add_point(points, day, value):
    day = parse_date(day)
    try:
        value = float(str(value).replace(",", ""))
    except ValueError:
        return
    if day and value > 0:
        points[day] = value


def is_regular_growth(s):
    name = (s.get("NavName") or "").lower()
    plan = (s.get("Plan") or "").lower()
    option = (s.get("Option") or "").lower()
    blocked = ("idcw", "income distribution", "dividend", "payout", "reinvest")
    if any(word in f"{name} {option}" for word in blocked):
        return False
    if "direct" in plan or re.search(r"\bdirect\b", name):
        return False
    return "growth" in (option or name)


def clean_name(name):
    name = re.sub(r"\s+", " ", name).strip()
    tail = re.compile(r"[\s\-–]+(regular\s*plan|direct\s*plan|regular|direct|growth|option|plan)\s*$", re.I)
    while tail.search(name):
        name = tail.sub("", name)
    if name.isupper():
        name = name.title().replace("Sif", "SIF").replace("Msif", "MSIF")
    return name


def describe(s):
    group, _, strategy = (s.get("category") or "Other - Other").partition(" - ")
    return dict(id=s["Sd_Id"], isin=s.get("ISINPO") or "", name=clean_name(s.get("NavName") or s["Sd_Id"]),
                amc=s.get("SIFName") or "", group=group.split()[0],
                category=re.sub(r"\s+Fund$", "", strategy or group), structure=s.get("type") or "")


def history(sd_id, start, end):
    points = {}
    while start <= end:
        stop = min(start + timedelta(days=364), end)
        query = urlencode(dict(query_type="historical_period", sd_id=sd_id,
                               from_date=start.isoformat(), to_date=stop.isoformat()))
        for node in walk(get_json(f"{HIST_URL}?{query}")):
            low = {k.lower(): v for k, v in node.items()}
            if "date" in low and "nav" in low:
                add_point(points, low["date"], low["nav"])
        start = stop + timedelta(days=1)
        time.sleep(0.5)
    return points


def fund_benchmark(cfg):
    def valid(name):
        low = name.lower()
        return (all(w in low for w in cfg["must"]) and "direct" in low and "growth" in low
                and "idcw" not in low and "dividend" not in low)

    codes = [cfg["code"]] if cfg["code"] else []
    try:
        found = get_json("https://api.mfapi.in/mf/search?" + urlencode({"q": cfg["query"]}))
        codes += [x["schemeCode"] for x in found if valid(x["schemeName"])]
    except Exception as exc:
        print("  search failed:", exc)
    for code in codes:
        try:
            payload = get_json(f"https://api.mfapi.in/mf/{code}")
            name = payload["meta"]["scheme_name"]
            if not valid(name):
                continue
            points = {}
            for row in payload["data"]:
                add_point(points, row["date"], row["nav"])
            return points, name
        except Exception as exc:
            print("  benchmark code failed:", code, exc)
    return {}, ""


def csv_benchmark(path):
    """Optional official TRI file, e.g. data/benchmarks/nifty500.csv"""
    points = {}
    with path.open(encoding="utf-8-sig") as handle:
        rows = csv.DictReader(handle)
        cols = rows.fieldnames or []
        d = next((c for c in cols if "date" in c.lower()), None)
        v = next((c for c in cols if any(w in c.lower() for w in ("total return", "value", "close", "nav"))), None)
        if d and v:
            for row in rows:
                add_point(points, row[d], row[v])
    return points


def main():
    old = json.loads(OUT.read_text()) if OUT.exists() else {"schemes": [], "benchmarks": {}}
    schemes = {s["id"]: s for s in old["schemes"]}
    latest = {}
    try:
        for node in walk(get_json(LIST_URL)):
            if "Sd_Id" in node and "NavName" in node and is_regular_growth(node):
                info = describe(node)
                schemes[info["id"]] = {**schemes.get(info["id"], {"nav": [], "backfilled": False}), **info}
                latest[info["id"]] = (node.get("Date"), node.get("NetAssetValue"))
    except Exception as exc:
        print("WARNING: could not read the AMFI list:", exc)

    manual = DATA / "manual_schemes.json"
    for extra in json.loads(manual.read_text()) if manual.exists() else []:
        schemes.setdefault(extra["id"], {"nav": [], "backfilled": False, "isin": "", "structure": "", **extra})

    if not schemes:
        sys.exit("No schemes found and no saved data. Stopping.")

    today = date.today()
    failures = 0
    for sd_id, s in schemes.items():
        points = dict(s["nav"])
        start = FIRST_DAY
        if s.get("backfilled") and points:
            start = date.fromisoformat(max(points)) - timedelta(days=15)
        try:
            got = history(sd_id, start, today)
            points.update(got)
            s["backfilled"] = s.get("backfilled", False) or len(got) > 1
        except Exception as exc:
            failures += 1
            print("WARNING: history failed for", sd_id, exc)
        if sd_id in latest:
            add_point(points, *latest[sd_id])
        s["nav"] = sorted([d, v] for d, v in points.items())
        print(f"{sd_id:8} {len(s['nav']):5} NAVs  {s['name']}")

    benchmarks = old.get("benchmarks", {})
    for key, cfg in BENCH.items():
        override = DATA / "benchmarks" / f"{key}.csv"
        if override.exists():
            points, source, label = csv_benchmark(override), "uploaded CSV", cfg["label"].replace(" proxy", "")
        else:
            points, source = fund_benchmark(cfg)
            label = cfg["label"]
        series = sorted([d, v] for d, v in points.items() if d >= "2025-08-01")
        if series:
            benchmarks[key] = dict(label=label, source=source, nav=series)
        else:
            print("WARNING: no data for benchmark", key)

    OUT.write_text(json.dumps(dict(
        updated=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        schemes=list(schemes.values()), benchmarks=benchmarks), separators=(",", ":")))
    print(f"Done: {len(schemes)} schemes, {failures} history failures")


if __name__ == "__main__":
    main()

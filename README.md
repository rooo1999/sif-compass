# SIF Compass

Compare India's Specialised Investment Funds: returns, risk, NAV charts and a portfolio lab. Hosted on GitHub Pages, with NAVs refreshed daily from AMFI.

## Set up (do steps 1 to 3 before uploading)

1. Create a new **public** repository named `sif-compass`.
2. **Settings → Actions → General → Workflow permissions:** choose **Read and write permissions**, then save.
3. **Settings → Pages → Source:** choose **GitHub Actions**.
4. **Add file → Upload files** (on an empty repository, click **uploading an existing file**). Open this folder on your computer, select everything *inside* it, drag it onto the page and commit to `main`.
5. Check that `.github/workflows/update.yml` appears in the repository. Folders starting with a dot are hidden on Mac: press `Cmd + Shift + .` in Finder before selecting. If it is still missing, use **Add file → Create new file**, type that full path and paste the file's contents.
6. Open the **Actions** tab and wait for the green tick (or click **Run workflow**).

Your site: `https://YOUR-USERNAME.github.io/sif-compass/`

## Check the first run

- The log ends with `0 history failures`.
- Each scheme shows many NAVs, not 1 or 2.
- On 4 Dec 2026, Altiva Equity Ex-Top 100 should read 10.7605 and qsif Hybrid Long-Short 12.7224.

If AMFI blocks GitHub's servers (403 or timeouts), run `python scripts/fetch_data.py` on your computer and upload `data/data.json`.

## Updating

- **Video or reel:** add `{ "type": "youtube", "title": "...", "url": "...", "summary": "..." }` to `data/learn.json` (use `"instagram"` for reels).
- **Blog:** add `posts/my-post.md`, then a `"type": "blog"` entry with `"file": "posts/my-post.md"`.
- **Official TRI data:** save it as `data/benchmarks/nifty500.csv`, `nifty50.csv` or `debt.csv` and keep it up to date yourself.

Benchmarks are proxies unless you upload official files. This is not investment advice.

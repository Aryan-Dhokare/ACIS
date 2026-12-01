"""Checks every link in the datasets and (optionally) records the date for links that work.

Run it from the project folder on a computer with internet access:

    python scripts/check_links.py            # report only, changes nothing
    python scripts/check_links.py --write    # also fill last_verified / verified_on for links that opened fine

Only HTTP 200-399 counts as "ok". Errors, timeouts and "403 / 429" answers (many sites block scripts) are reported
but NEVER marked as verified: open those by hand in your browser and type the date yourself if they are fine.
Opportunities are never changed automatically, because a working link does not prove that eligibility or deadlines
are still right. The script only reports them.
Uses only the Python standard library.
"""
import argparse
import csv
import sys
import urllib.error
import urllib.request
from datetime import date
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "datasets"
HEADERS = {"User-Agent": "Mozilla/5.0 (ACIS dataset link checker; student project)"}


def check(url, timeout=20):
    for method in ("HEAD", "GET"):
        try:
            req = urllib.request.Request(url, headers=HEADERS, method=method)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.status, "ok" if 200 <= r.status < 400 else "problem"
        except urllib.error.HTTPError as e:
            if method == "HEAD" and e.code in (403, 404, 405, 429, 501):
                continue                              # some servers refuse HEAD; retry with GET
            return e.code, "blocked-check-by-hand" if e.code in (401, 403, 429) else "problem"
        except Exception as e:                        # noqa: BLE001 - report any network failure
            if method == "HEAD":
                continue
            return type(e).__name__, "problem"
    return "?", "problem"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true", help="fill last_verified in resources.csv for links that are ok")
    args = ap.parse_args()
    today = date.today().isoformat()
    bad = 0
    for name, url_col, date_col in (("resources.csv", "url", "last_verified"),
                                    ("opportunities.csv", "url", "verified_on"),
                                    ("market_updates.csv", "url", "retrieved_on")):
        path = DATA / name
        with open(path, newline="", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            fields = reader.fieldnames
            rows = list(reader)
        cache = {}
        print(f"\n== {name} ({len(rows)} rows)")
        for r in rows:
            url = r[url_col]
            if not url:
                continue
            if url not in cache:
                cache[url] = check(url)
            code, verdict = cache[url]
            label = r.get("title") or url
            if verdict != "ok":
                bad += 1
            print(f"  [{verdict:>22}] {code!s:>6}  {label[:70]}  {url if verdict != 'ok' else ''}")
            if args.write and name == "resources.csv" and verdict == "ok":
                r[date_col] = today
        if args.write and name == "resources.csv":
            with open(path, "w", newline="", encoding="utf-8") as f:
                w = csv.DictWriter(f, fieldnames=fields, lineterminator="\n")
                w.writeheader()
                w.writerows(rows)
            print("  resources.csv updated (only links that opened fine were dated).")
    print(f"\n{bad} link(s) need attention.")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())

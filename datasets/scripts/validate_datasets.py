"""Validates every file in datasets/ (original and added). Standard library only.

    python scripts/validate_datasets.py                       # structure and reference checks
    python scripts/validate_datasets.py --baseline OLD_DIR    # also prove no original row was changed or removed

Exit code 0 = all checks passed. Network is NOT used; link checking is scripts/check_links.py.
"""
import argparse, csv, json, re, sys
from pathlib import Path
D = Path(__file__).resolve().parents[1] / "datasets"
errs = []
def err(m): errs.append(m)
def rd(n): return list(csv.DictReader(open(D / n, encoding="utf-8", newline="")))
def uniq(rows, key, name):
    seen = set()
    for r in rows:
        if r[key] in seen: err(f"{name}: duplicate {key} {r[key]!r}")
        seen.add(r[key])
    return seen
SLUG = re.compile(r"^[a-z0-9_]+$")

sources = json.load(open(D / "sources.json", encoding="utf-8"))
skeys = uniq(sources, "key", "sources.json")
careers = json.load(open(D / "careers.json", encoding="utf-8"))
cslug = uniq(careers, "slug", "careers.json")
skills = rd("skills.csv"); sk = uniq(skills, "slug", "skills.csv")
degrees = rd("degrees.csv"); dg = uniq(degrees, "slug", "degrees.csv")
res = rd("resources.csv"); uniq(res, "slug", "resources.csv")
proj = rd("project_ideas.csv"); uniq(proj, "title", "project_ideas.csv")
opp = rd("opportunities.csv"); uniq(opp, "title", "opportunities.csv")
mu = rd("market_updates.csv"); uniq(mu, "title", "market_updates.csv")
exams = rd("exams.csv"); ex = uniq(exams, "slug", "exams.csv")
inst = rd("institutions.csv"); uniq(inst, "slug", "institutions.csv")
streams = rd("school_streams.csv"); uniq(streams, "slug", "school_streams.csv")
stages = rd("stage_guidance.csv"); uniq(stages, "slug", "stage_guidance.csv")
leads = rd("opportunity_leads_unverified.csv"); uniq(leads, "title", "opportunity_leads_unverified.csv")
prog = rd("career_progression.csv"); sal = rd("salary_bands_illustrative.csv"); path = rd("career_pathways.csv")
rslug = {r["slug"] for r in res}
IK = {"technology","engineering","mathematics","science","healthcare","arts_design","business","social_impact","law_governance","writing_media"}
AK = {"logical","verbal","numerical","spatial","creative"}
PK = {"conscientiousness","openness","emotional_stability","agreeableness","extraversion"}

for s in skills:
    if not SLUG.match(s["slug"]): err(f"skills: bad slug {s['slug']}")
    if s["source_key"] not in skeys: err(f"skills {s['slug']}: unknown source_key {s['source_key']}")
for d in degrees:
    if d["level"] not in ("ug", "pg"): err(f"degrees {d['slug']}: level {d['level']}")
for c in careers:
    for k in ("slug","name","description","interest","apt","pers","skills","degrees","pathway"):
        if k not in c: err(f"careers {c.get('slug')}: missing {k}")
    if not set(c["interest"]) <= IK or not set(c["apt"]) <= AK or not set(c["pers"]) <= PK: err(f"careers {c['slug']}: unknown trait key")
    for k, v in c["skills"].items():
        if k not in sk: err(f"careers {c['slug']}: unknown skill {k}")
        if not (isinstance(v, list) and len(v) == 2 and 0 < v[0] <= 1 and v[1] in (1, 2, 3, 4)): err(f"careers {c['slug']}: bad skill weight {k} {v}")
    for d in c["degrees"]:
        if d not in dg: err(f"careers {c['slug']}: unknown degree {d}")
for r in res:
    if r["source_key"] not in skeys: err(f"resources {r['slug']}: unknown source_key {r['source_key']}")
    for s in r["skills"].split(";"):
        if s not in sk: err(f"resources {r['slug']}: unknown skill {s}")
    if not r["url"].startswith("https://"): err(f"resources {r['slug']}: url not https")
    if r["cost"] != "free": err(f"resources {r['slug']}: cost {r['cost']}")
for p in proj:
    for s in p["skills"].split(";"):
        if s not in sk: err(f"project {p['title']}: unknown skill {s}")
    for c in p["careers"].split(";"):
        if c not in cslug: err(f"project {p['title']}: unknown career {c}")
for name, rows, urlc, datec in (("opportunities", opp, "url", "verified_on"), ("market_updates", mu, "url", "retrieved_on")):
    for r in rows:
        if not r[urlc] or not r[datec]: err(f"{name} {r['title'][:40]}: url / date missing (loader would skip)")
        if r["source_key"] not in skeys: err(f"{name} {r['title'][:40]}: unknown source_key")
        for c in r["careers"].split(";"):
            if c and c not in cslug: err(f"{name} {r['title'][:40]}: unknown career {c}")
for r in opp:
    if r["kind"] not in ("internship", "scholarship", "hackathon", "research"): err(f"opportunities {r['title'][:40]}: kind {r['kind']}")
for r in leads:
    if r["url"] or r["verified_on"]: err(f"lead {r['title'][:40]}: leads must stay unverified")
    if r["kind"] not in ("internship", "scholarship", "hackathon", "research"): err(f"lead {r['title'][:40]}: kind")
    for c in r["careers"].split(";"):
        if c not in cslug: err(f"lead {r['title'][:40]}: unknown career {c}")
for e in exams:
    if e["source_key"] not in skeys: err(f"exams {e['slug']}: unknown source_key")
    for d in filter(None, e["degrees"].split(";")):
        if d not in dg: err(f"exams {e['slug']}: unknown degree {d}")
    for c in filter(None, e["careers"].split(";")):
        if c not in cslug: err(f"exams {e['slug']}: unknown career {c}")
for i in inst:
    for x in filter(None, i["admission_exams"].split(";")):
        if x not in ex: err(f"institutions {i['slug']}: unknown exam {x}")
    for d in filter(None, i["degrees"].split(";")):
        if d not in dg: err(f"institutions {i['slug']}: unknown degree {d}")
for s in streams:
    for x in s["leads_to_exams"].split(";"):
        if x not in ex: err(f"streams {s['slug']}: unknown exam {x}")
    for d in s["leads_to_degrees"].split(";"):
        if d not in dg: err(f"streams {s['slug']}: unknown degree {d}")
    for c in s["example_careers"].split(";"):
        if c not in cslug: err(f"streams {s['slug']}: unknown career {c}")
oppt = {r["title"] for r in opp}
for s in stages:
    for x in s["relevant_exam_slugs"].split(";"):
        if x not in ex: err(f"stages {s['slug']}: unknown exam {x}")
    for x in s["related_resource_slugs"].split(";"):
        if x not in rslug: err(f"stages {s['slug']}: unknown resource {x}")
    for t in s["related_opportunity_titles"].split(";"):
        if t not in oppt: err(f"stages {s['slug']}: unknown opportunity {t}")
for name, rows in (("career_progression", prog), ("salary_bands_illustrative", sal)):
    for r in rows:
        if r["career_slug"] not in cslug: err(f"{name}: unknown career {r['career_slug']}")
        if r["source_key"] not in skeys: err(f"{name}: unknown source_key")
        if r["data_status"] == "" : err(f"{name}: data_status blank")
    pairs = {(r["career_slug"], r["stage"]) for r in rows}
    for c in cslug:
        for st in ("entry", "mid", "senior"):
            if (c, st) not in pairs: err(f"{name}: missing {c}/{st}")
for r in sal:
    if r["data_status"] == "synthetic_illustrative":
        lo, hi = float(r["annual_inr_lakh_low"]), float(r["annual_inr_lakh_high"])
        if not 0 < lo < hi: err(f"salary {r['career_slug']}/{r['stage']}: bad range")
for r in path:
    if r["career_slug"] not in cslug: err(f"pathways: unknown career {r['career_slug']}")
    if r["degree_slug"] not in dg: err(f"pathways: unknown degree {r['degree_slug']}")
    for x in filter(None, r["exam_slugs"].split(";")):
        if x not in ex: err(f"pathways: unknown exam {x}")
# every career should be reachable from at least one pathway row
for c in cslug:
    if not any(r["career_slug"] == c for r in path): err(f"pathways: no row for {c}")
json.load(open(D / "feeds.json", encoding="utf-8"))

ap = argparse.ArgumentParser(); ap.add_argument("--baseline"); a = ap.parse_args()
if a.baseline:
    B = Path(a.baseline)
    for n in ("skills.csv","degrees.csv","resources.csv","project_ideas.csv","opportunities.csv","market_updates.csv"):
        old = (B / n).read_text(encoding="utf-8").splitlines(True); new = (D / n).read_text(encoding="utf-8").splitlines(True)
        if new[:len(old)] != old: err(f"{n}: an original line was changed or removed")
    for n, key in (("careers.json","slug"),("sources.json","key")):
        old = json.load(open(B / n, encoding="utf-8")); new = {x[key]: x for x in json.load(open(D / n, encoding="utf-8"))}
        for x in old:
            if new.get(x[key]) != x: err(f"{n}: original record {x[key]} changed or removed")
    if json.load(open(B / "feeds.json")) != json.load(open(D / "feeds.json")): err("feeds.json changed")
    print("baseline comparison done")
print(f"{len(careers)} careers, {len(skills)} skills, {len(degrees)} degrees, {len(res)} resources, {len(proj)} projects, "
      f"{len(opp)} opportunities, {len(mu)} market updates, {len(exams)} exams, {len(inst)} institutions")
if errs:
    print(f"\n{len(errs)} problem(s):"); [print(" -", e) for e in errs[:80]]; sys.exit(1)
print("ALL CHECKS PASSED")

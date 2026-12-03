#!/usr/bin/env python3
"""Validate the content files of the Space City Carry Bootcamp app against data/SCHEMA.md.

  python3 -I data/validate.py                 check every content file that exists
  python3 -I data/validate.py data/cards.json check one file (cross-references use the other files if present)

Exit code 0 = no errors. Warnings do not fail the run.
"""
import json
import pathlib
import re
import sys

DATA = pathlib.Path(__file__).resolve().parent
CONF = {"high", "medium", "low"}
CAUSES = {"aim", "surprise", "third", "loot", "open", "push", "late", "exit", "pve", "gear", "team", "greed"}
DECKS = {"rules", "exits", "loot", "keys", "threats", "mechanics", "operators", "carry", "glossary"}
TOPICS = {"damage", "armor", "health", "movement", "sound", "utility", "economy", "rules", "settings"}
AUTO = {"first_checks", "map_mastery", "exit_mastery", "card_mastery", "scenario_acc", "raids_logged", "spawns_seen", "exits_used", "extract_rate20",
        "mock_carry_ok10", "stage_mastery", "kpr20", "lead_raids", "mock_raids"}
errors, warnings = [], []
FACT_IDS = set()


def err(f, msg):
    errors.append(f"{f}: {msg}")


def warn(f, msg):
    warnings.append(f"{f}: {msg}")


def load(name):
    p = DATA / name
    if not p.exists():
        return None
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        err(name, f"not valid JSON: {e}")
        return None


def text(f, o, key, ctx, need=True, maxlen=None):
    v = o.get(key)
    if v is None or v == "":
        if need:
            err(f, f"{ctx}: '{key}' is missing or empty")
        return
    if not isinstance(v, str):
        err(f, f"{ctx}: '{key}' must be text")
        return
    if re.search(r"[<>]|\*\*|^#|\[[^\]]+\]\(", v):
        err(f, f"{ctx}: '{key}' contains markup characters (< > ** # or a Markdown link); use plain text")
    if maxlen and len(v) > maxlen:
        warn(f, f"{ctx}: '{key}' is {len(v)} characters (limit {maxlen})")


def xy(f, o, ctx, need=True):
    x, y = o.get("x"), o.get("y")
    if x is None and y is None and not need:
        return
    if not (isinstance(x, (int, float)) and isinstance(y, (int, float)) and 0 <= x <= 1 and 0 <= y <= 1):
        err(f, f"{ctx}: x,y must be numbers between 0 and 1 (got {x}, {y})")
    elif not (0.2 <= x <= 0.85 and 0.15 <= y <= 0.85):
        warn(f, f"{ctx}: x,y ({x}, {y}) lies outside the base (the base spans roughly 0.26-0.80 by 0.22-0.80)")


def conf(f, o, ctx):
    if o.get("conf") not in CONF:
        err(f, f"{ctx}: 'conf' must be high, medium or low")
    if o.get("conf") == "low" and not o.get("verify"):
        warn(f, f"{ctx}: conf is low but verify is not true")
    for u in o.get("src") or []:
        if not isinstance(u, str) or not u.startswith("http"):
            err(f, f"{ctx}: every src entry must be a URL")


def ident(f, o, prefix, seen, ctx):
    i = o.get("id")
    if not isinstance(i, str) or not re.fullmatch(prefix + r"[a-z0-9]+(-[a-z0-9]+)*", i):
        err(f, f"{ctx}: id {i!r} must be lowercase kebab-case starting with '{prefix}'")
        return None
    if i in seen:
        err(f, f"{ctx}: duplicate id {i}")
    seen.add(i)
    return i


def check_places(f, d, ids):
    seen = set()
    areas = d.get("areas", [])
    for a in areas:
        c = f"area {a.get('id')}"
        ident(f, a, "a-", seen, c)
        for k in ("en", "zh", "what"):
            text(f, a, k, c)
        for k in ("inside", "loot", "fight", "carry"):
            text(f, a, k, c, need=False, maxlen=520)
        xy(f, a, c)
        if not isinstance(a.get("r"), (int, float)) or not 0.008 <= a["r"] <= 0.09:
            err(f, f"{c}: r must be a number between 0.008 and 0.09")
        b = a.get("bbox")
        if b is not None and not (isinstance(b, list) and len(b) == 4 and b[0] < b[2] and b[1] < b[3] and all(0 <= v <= 1 for v in b)):
            err(f, f"{c}: bbox must be [x0, y0, x1, y1] with x0<x1, y0<y1, or null")
        if a.get("zone") not in {"core", "ring", "outer", "dock", "bridge"}:
            err(f, f"{c}: zone must be core, ring, outer, dock or bridge")
        if a.get("kind") not in {"building", "gate", "bridge", "yard", "passage", "landmark"}:
            err(f, f"{c}: kind is not one of the allowed values")
        for k in ("value", "heat"):
            if a.get(k) not in (1, 2, 3, 4, 5):
                err(f, f"{c}: {k} must be an integer 1..5")
        if a.get("since") not in {"legacy", "2.0", "s11"}:
            err(f, f"{c}: since must be legacy, 2.0 or s11")
        if a.get("label") and len(a["label"]) > 14:
            err(f, f"{c}: label is longer than 14 characters")
        conf(f, a, c)
    aid = {a.get("id") for a in areas}
    for a in areas:
        for l in a.get("links") or []:
            if l not in aid:
                err(f, f"area {a.get('id')}: link {l} is not an area id")
    spawns = d.get("spawns", [])
    for s in spawns:
        c = f"spawn {s.get('id')}"
        ident(f, s, "sp-", seen, c)
        text(f, s, "en", c)
        text(f, s, "zh", c)
        xy(f, s, c)
        op = s.get("openings") or {}
        for k in ("aggressive", "loot", "carry"):
            if not isinstance(op.get(k), str) or not op.get(k):
                err(f, f"{c}: openings.{k} is missing")
            elif len(op[k]) > 520:
                warn(f, f"{c}: openings.{k} is {len(op[k])} characters (limit 520)")
        for n in s.get("near") or []:
            if n not in aid:
                err(f, f"{c}: near {n} is not an area id")
        conf(f, s, c)
    sid = {s.get("id") for s in spawns}
    exts = d.get("extracts", [])
    for e in exts:
        c = f"extract {e.get('id')}"
        ident(f, e, "ex-", seen, c)
        for k in ("en", "zh", "cond"):
            text(f, e, k, c)
        text(f, e, "short", c, maxlen=100)  # the short form of the condition, shown as an answer choice
        if e.get("short") and (e.get("en") or "").split()[0].lower() in e["short"].lower().split():
            warn(f, f"{c}: 'short' repeats the first word of the exit's own name, which gives the answer away")
        xy(f, e, c)
        if e.get("type") not in {"regular", "paid", "conditional", "event", "random"}:
            err(f, f"{c}: type is not one of the allowed values")
        conf(f, e, c)
    eid = {e.get("id") for e in exts}
    for s in spawns:
        for k in s.get("contacts") or []:
            if k.get("spawn") not in sid:
                err(f, f"spawn {s.get('id')}: contact spawn {k.get('spawn')} is not a spawn id")
        for x in s.get("exits") or []:
            if x not in eid:
                err(f, f"spawn {s.get('id')}: exit {x} is not an extract id")
    if spawns and len(spawns) != 8:
        warn(f, f"expected 8 spawns, found {len(spawns)}")
    ids.update(seen)
    return aid, sid, eid


def check_extra(f, d, ids):
    seen = set()
    aid = {i for i in ids if i.startswith("a-")}
    for k in d.get("keys", []):
        c = f"key {k.get('id')}"
        ident(f, k, "key-", seen, c)
        text(f, k, "en", c)
        if k.get("area") not in aid:
            err(f, f"{c}: area {k.get('area')!r} is not an area id")
        xy(f, k, c)
        if k.get("verdict") not in {"always", "situational", "skip"}:
            err(f, f"{c}: verdict must be always, situational or skip")
        conf(f, k, c)
    for t in d.get("threats", []):
        c = f"threat {t.get('id')}"
        ident(f, t, "th-", seen, c)
        for k in ("en", "what", "how"):
            text(f, t, k, c)
        if t.get("kind") not in {"boss", "elite", "ai", "hazard"}:
            err(f, f"{c}: kind must be boss, elite, ai or hazard")
        if t.get("area") and t["area"] not in aid:
            err(f, f"{c}: area {t['area']} is not an area id")
        xy(f, t, c, need=False)
        conf(f, t, c)
    for e in d.get("events", []):
        c = f"event {e.get('id')}"
        ident(f, e, "ev-", seen, c)
        for k in ("en", "what"):
            text(f, e, k, c)
        conf(f, e, c)
    for r in d.get("routes", []):
        c = f"route {r.get('id')}"
        ident(f, r, "rt-", seen, c)
        text(f, r, "name", c)
        if r.get("kind") not in {"rotation", "loot", "carry", "escape"}:
            err(f, f"{c}: kind must be rotation, loot, carry or escape")
        for end in ("from", "to"):
            if r.get(end) not in ids:
                err(f, f"{c}: {end} {r.get(end)!r} is not a known place id")
        p = r.get("path")
        if not (isinstance(p, list) and 2 <= len(p) <= 14 and all(isinstance(q, list) and len(q) == 2 and all(isinstance(v, (int, float)) and 0 <= v <= 1 for v in q) for q in p)):
            err(f, f"{c}: path must be 2-14 [x, y] points between 0 and 1")
        conf(f, r, c)
    ids.update(seen)


def check_meta(f, d, ids):
    seen = set()
    m = d.get("meta") or {}
    for k in ("asOf", "season", "tier"):
        text(f, m, k, "meta")
    if not m.get("facts"):
        err(f, "meta.facts is empty")
    FACT_IDS.update(x.get("id") for x in m.get("facts", []) if x.get("id"))
    marked = {x.get("id") for x in m.get("facts", []) if x.get("id") and (x.get("verify") or x.get("conf") == "low")}
    for fid in m.get("checkFirst", []):
        if fid.startswith("f-") and fid not in marked:
            err(f, f"meta.checkFirst: {fid} must be a fact with an id and verify true (or conf low), or it cannot be ticked in the app")
    for x in d.get("mechanics", []):
        c = f"mechanic {x.get('id')}"
        ident(f, x, "m-", seen, c)
        text(f, x, "title", c)
        if x.get("topic") not in TOPICS:
            err(f, f"{c}: topic must be one of {sorted(TOPICS)}")
        if not isinstance(x.get("body"), list) or not x["body"]:
            err(f, f"{c}: body must be a list of paragraphs")
        t = x.get("table")
        if t is not None and not (isinstance(t, dict) and isinstance(t.get("head"), list) and isinstance(t.get("rows"), list) and all(len(r) == len(t["head"]) for r in t["rows"])):
            err(f, f"{c}: table needs head and rows with the same number of columns")
        conf(f, x, c)
    for x in d.get("operators", []):
        c = f"operator {x.get('id')}"
        ident(f, x, "op-", seen, c)
        text(f, x, "en", c)
        if x.get("carryFit") not in (1, 2, 3, 4, 5):
            err(f, f"{c}: carryFit must be 1..5")
        conf(f, x, c)
    for x in d.get("loadouts", []):
        c = f"loadout {x.get('id')}"
        ident(f, x, "lo-", seen, c)
        text(f, x, "name", c)
        conf(f, x, c)
    car = d.get("carry") or {}
    for r in car.get("rules", []):
        text(f, r, "title", "carry.rules")
        text(f, r, "body", "carry.rules")
        if r.get("risk") not in {"high", "medium", "low"}:
            err(f, f"carry.rules '{r.get('title')}': risk must be high, medium or low")
    for r in car.get("market", []):
        text(f, r, "title", "carry.market")
        text(f, r, "body", "carry.market")
    for s in d.get("sources", []):
        if not str(s.get("url", "")).startswith("http"):
            err(f, f"sources: url missing in {s}")
    ids.update(seen)


def check_core(f, d, ids):
    seen = set()
    for p in d.get("principles", []):
        c = f"principle {p.get('id')}"
        ident(f, p, "p-", seen, c)
        for k in ("name", "why", "how"):
            text(f, p, k, c)
        for x in p.get("causes") or []:
            if x not in CAUSES:
                err(f, f"{c}: cause {x} is not a known death-cause key")
    for s in d.get("stages", []):
        for g in s.get("gates", []):
            ident(f, g, "g-", seen, f"stage {s.get('n')} gate")
            if g.get("auto") is not None and g["auto"] not in AUTO:
                err(f, f"gate {g.get('id')}: auto {g['auto']} is not a metric the app computes")
        for b in s.get("day", []):
            if b.get("go") not in {"session", "scenarios", "range", "raid", "review", "atlas"}:
                err(f, f"stage {s.get('n')} day block '{b.get('block')}': go is not valid")
    for m in d.get("missions", []):
        c = f"mission {m.get('id')}"
        ident(f, m, "ms-", seen, c)
        for k in ("name", "objective"):
            text(f, m, k, c)
        if m.get("stage") not in (1, 2, 3, 4, 5):
            err(f, f"{c}: stage must be 1..5")
    for r in d.get("range", []):
        ident(f, r, "rd-", seen, f"range {r.get('id')}")
        if r.get("better") not in {"lower", "higher"}:
            err(f, f"range {r.get('id')}: better must be lower or higher")
    ids.update(seen)


def check_cards(f, cards, ids):
    seen = set()
    per = {}
    for c0 in cards:
        c = f"card {c0.get('id')}"
        ident(f, c0, "c-", seen, c)
        text(f, c0, "q", c, maxlen=170)
        text(f, c0, "a", c, maxlen=110)
        text(f, c0, "why", c, need=False, maxlen=240)
        if c0.get("deck") not in DECKS:
            err(f, f"{c}: deck must be one of {sorted(DECKS)}")
        per[c0.get("deck")] = per.get(c0.get("deck"), 0) + 1
        if c0.get("stage") not in (1, 2, 3, 4, 5):
            err(f, f"{c}: stage must be 1..5")
        ch = c0.get("choices")
        if ch is not None:
            if not (isinstance(ch, list) and len(ch) == 3 and all(isinstance(x, str) and x for x in ch)):
                err(f, f"{c}: choices must be exactly 3 wrong answers, or null")
            elif c0.get("a") in ch or len(set(ch)) != 3:
                err(f, f"{c}: choices repeat each other or the correct answer")
            elif max(len(x) for x in ch + [c0.get("a", "")]) > 2.6 * max(12, min(len(x) for x in ch + [c0.get("a", "")])):
                warn(f, f"{c}: answer lengths differ a lot, which can give the answer away")
        if c0.get("ref") and ids and c0["ref"] not in ids:
            err(f, f"{c}: ref {c0['ref']} is not a known id")
        if c0.get("fact") and FACT_IDS and c0["fact"] not in FACT_IDS:
            err(f, f"{c}: fact {c0['fact']} is not the id of a fact in knowledge-meta.json meta.facts")
        if c0.get("conf") not in CONF:
            err(f, f"{c}: conf must be high, medium or low")
    mc = [x for x in cards if isinstance(x.get("choices"), list) and x.get("a")]
    longest = sum(1 for x in mc if len(x["a"]) > max(len(y) for y in x["choices"]))
    if mc and longest > 0.38 * len(mc):
        warn(f, f"the right answer is the longest option in {longest} of {len(mc)} multiple-choice cards: a learner can score by picking the longest line")
    print(f"  {f}: {len(cards)} cards by deck: " + ", ".join(f"{k} {v}" for k, v in sorted(per.items(), key=lambda kv: str(kv[0]))) + f"; right answer is the longest option in {longest} of {len(mc)}")


def check_scenarios(f, scen, ids):
    seen = set()
    per_stage, per_p = {}, {}
    for s in scen:
        c = f"scenario {s.get('id')}"
        ident(f, s, "s-", seen, c)
        text(f, s, "title", c, maxlen=70)
        text(f, s, "cue", c, maxlen=620)
        text(f, s, "takeaway", c, maxlen=200)
        if s.get("stage") not in (1, 2, 3, 4, 5):
            err(f, f"{c}: stage must be 1..5")
        per_stage[s.get("stage")] = per_stage.get(s.get("stage"), 0) + 1
        per_p[s.get("principle")] = per_p.get(s.get("principle"), 0) + 1
        su = s.get("setup") or {}
        for k in ("spawn", "at"):
            if su.get(k) and ids and su[k] not in ids:
                err(f, f"{c}: setup.{k} {su[k]} is not a known id")
        if ids and s.get("principle") not in ids:
            err(f, f"{c}: principle {s.get('principle')!r} is not a principle id")
        op = s.get("options")
        if not (isinstance(op, list) and 3 <= len(op) <= 4):
            err(f, f"{c}: needs 3 or 4 options")
            continue
        scores = [o.get("score") for o in op]
        if scores.count(2) != 1 or any(x not in (0, 1, 2) for x in scores):
            err(f, f"{c}: exactly one option must have score 2 and all scores must be 0, 1 or 2 (got {scores})")
        if 0 not in scores:
            warn(f, f"{c}: no option with score 0")
        for o in op:
            if not o.get("t") or not o.get("why"):
                err(f, f"{c}: every option needs 't' and 'why'")
            elif len(o["t"]) > 230 or len(o["why"]) > 260:
                warn(f, f"{c}: an option or its 'why' is long ({len(o['t'])}/{len(o['why'])} characters)")
        best = [o for o in op if o.get("score") == 2]
        if best and all(len(best[0].get("t", "")) > len(o.get("t", "")) * 1.35 for o in op if o is not best[0]):
            warn(f, f"{c}: the best option is much longer than every other option, which gives it away")
        fo = s.get("focus")
        if fo is not None and not (isinstance(fo, dict) and isinstance(fo.get("x"), (int, float)) and isinstance(fo.get("y"), (int, float))):
            err(f, f"{c}: focus must be null or an object with x and y")
    print(f"  {f}: {len(scen)} scenarios by stage: " + ", ".join(f"{k}: {v}" for k, v in sorted(per_stage.items(), key=lambda kv: str(kv[0]))))
    print("    by principle: " + ", ".join(f"{k} {v}" for k, v in sorted(per_p.items(), key=lambda kv: str(kv[0]))))


def main():
    only = {pathlib.Path(a).name for a in sys.argv[1:]}
    ids = set()
    core = load("knowledge-core.json")
    if core is not None:
        n = len(errors)
        check_core("knowledge-core.json", core, ids)
        if only and "knowledge-core.json" not in only:
            del errors[n:]
    places = load("places.json")
    if places is not None:
        n, w = len(errors), len(warnings)
        check_places("places.json", places, ids)
        if only and "places.json" not in only:
            del errors[n:], warnings[w:]
    extra = load("places-extra.json")
    if extra is not None:
        n, w = len(errors), len(warnings)
        check_extra("places-extra.json", extra, ids)
        if only and "places-extra.json" not in only:
            del errors[n:], warnings[w:]
    meta = load("knowledge-meta.json")
    if meta is not None:
        n, w = len(errors), len(warnings)
        check_meta("knowledge-meta.json", meta, ids)
        if only and "knowledge-meta.json" not in only:
            del errors[n:], warnings[w:]
    for name in ("cards.json", "scenarios.json", "scenarios-a.json", "scenarios-b.json"):
        d = load(name)
        if d is None or (only and name not in only):
            continue
        if not isinstance(d, list):
            err(name, "must be a JSON array")
            continue
        (check_cards if name == "cards.json" else check_scenarios)(name, d, ids)
    mbs = load("missions-by-spawn.json")
    if mbs is not None and (not only or "missions-by-spawn.json" in only):
        for mid, per in mbs.items():
            if mid not in ids:
                err("missions-by-spawn.json", f"{mid} is not a mission id")
            for sp, t in (per or {}).items():
                if sp not in ids:
                    err("missions-by-spawn.json", f"{mid}: {sp} is not a spawn id")
                if not isinstance(t, str) or len(t) > 260:
                    err("missions-by-spawn.json", f"{mid}/{sp}: text missing or longer than 260 characters")
    for w in warnings:
        print("  warning:", w)
    for e in errors:
        print("  ERROR:", e)
    print(f"{len(errors)} error(s), {len(warnings)} warning(s)")
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()

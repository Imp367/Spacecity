#!/usr/bin/env python3
"""Build the Space City Carry Bootcamp page.

  python3 -I build.py            content from ../data/*.json
  python3 -I build.py --dev      content from ../data/dev/*.json (placeholder text, real map data)

Writes dist/index.html (page for the Artifact, loads content.json and map.jpg next to it),
dist/content.json (one typed record per line), dist/map.jpg, dist/standalone.html
(everything in one file, for opening from disk) and dist/site/ (index.html as a complete
HTML document with content.json and map.jpg next to it, for any web server or GitHub Pages).
"""
import base64
import io
import json
import pathlib
import sys

APP = pathlib.Path(__file__).resolve().parent
PROJ = APP.parent
SRC = APP / "src"
DIST = APP / "dist"
JS = ["core.js", "map.js", "train.js", "today.js", "atlas.js", "raid.js", "stats.js", "playbook.js", "coach.js"]
# the map image and the marker positions: assets/ in the repository, research/maps/ in the working folder
MAPDIR = PROJ / "assets" if (PROJ / "assets" / "space-city-base.jpg").exists() else PROJ / "research" / "maps"
MAP = MAPDIR / "space-city-base.jpg"
MARKERS = MAPDIR / "markers.json"

# What the Artifact viewer puts around its page, written out for a plain web server: document head, viewport, and the same small reset.
SITE_HEAD = ('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
             '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
             '<meta name="theme-color" content="#0e141b">\n'
             '<meta name="description" content="Training tool for the Space City map in Delta Force: map drills, recall cards, decision scenarios and a raid log.">\n'
             '<style>:root{padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)}body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style>\n')

PLACE_LISTS = {"areas": "area", "spawns": "spawn", "extracts": "extract", "keys": "key", "threats": "threat", "events": "event", "routes": "route"}
KNOW_LISTS = {"principles": "principle", "mechanics": "mechanic", "operators": "operator", "loadouts": "loadout", "glossary": "glossary",
              "range": "range", "missions": "mission", "stages": "stage", "sources": "source"}


def load(path, default):
    if not path.exists():
        print("  missing:", path)
        return default
    return json.loads(path.read_text(encoding="utf-8"))


RED = {"df_heart_of_africa", "df_rocket_fuel", "df_satcom_antenna", "df_electronic_items", "df_intelligence_file", "df_medical_props", "df_furniture_items",
       "df_energy_item", "df_tool_materials", "df_luxury_mechanical_watch", "df_olivia_champagne"}
SKIP = {"spawn", "df_conditional_exfil", "df_key_card"}
RENAME = {"loot_bxx": "safe", "loot_xbxx": "small_safe", "df_rare_spawn": "rare_spawn"}


def marker_rows():
    """Loot markers for the atlas layers (Classified only). Spawns, exits and key rooms come from places.json instead."""
    d = load(MARKERS, {"markers": [], "categories": {}})
    cats, rows = {}, []
    for m in d.get("markers", []):
        c = m.get("category", "")
        if c in SKIP or c.startswith("exfil"):
            continue
        tiers = m.get("tiers") or []
        official = any(not str(x).startswith("site_tags") for x in tiers)
        if official and "classified" not in tiers:
            continue  # Top Secret or event-only containers
        if not (0 <= m.get("x", -1) <= 1 and 0 <= m.get("y", -1) <= 1):
            continue
        info = d.get("categories", {}).get(c, {})
        key = RENAME.get(c, c)
        group = "Red Loot" if c in RED else "Event Points" if c == "df_treasure_mound" else "Loot Points"
        cats[key] = {"name_en": info.get("name_en", c), "name_zh": info.get("name_zh", ""), "group": group}
        note = "; ".join(x for x in [m.get("region_en") or "", m.get("note") or "", "community-reported spot, older map version" if c.startswith("df_") else ""] if x)
        rows.append({"_t": "marker", "category": key, "name_en": m.get("name_en") or info.get("name_en", ""), "name_zh": m.get("name_zh") or info.get("name_zh", ""),
                     "x": round(m["x"], 4), "y": round(m["y"], 4), "note": note[:200]})
    return rows, cats


def content_rows(dev):
    data = PROJ / "data" / ("dev" if dev else "")
    places = load(data / "places.json", {})
    if not dev:  # keys, threats, events and routes live in places-extra.json
        for k, v in load(data / "places-extra.json", {}).items():
            places[k] = places.get(k, []) + v
    if dev:
        know = load(data / "knowledge.json", {})
    else:  # knowledge-core.json = training design; knowledge-meta.json = researched facts
        know = load(data / "knowledge-core.json", {})
        extra = load(data / "knowledge-meta.json", {})
        for k, v in extra.items():
            if k == "carry":
                know.setdefault("carry", {}).update(v)
            elif isinstance(v, list) and isinstance(know.get(k), list):
                know[k] = know[k] + v
            else:
                know[k] = v
        extra_missions = load(data / "missions-by-spawn.json", {}) if (data / "missions-by-spawn.json").exists() else {}
        for m in know.get("missions", []):
            if m["id"] in extra_missions:
                m["bySpawn"] = extra_missions[m["id"]]
    cards = load(data / "cards.json", [])
    scen = load(data / "scenarios.json", []) if dev or (data / "scenarios.json").exists() else []
    if not dev:
        for part in ("scenarios-a.json", "scenarios-b.json"):
            if (data / part).exists():
                scen = scen + load(data / part, [])
    rows = []
    meta = dict(know.get("meta") or {})
    meta["_t"] = "meta"
    rows.append(meta)
    for key, t in PLACE_LISTS.items():
        for o in places.get(key, []):
            rows.append({"_t": t, **o})
    for key, t in KNOW_LISTS.items():
        for o in know.get(key, []):
            rows.append({"_t": t, **o})
    rows.append({"_t": "carry", **(know.get("carry") or {})})
    rows += [{"_t": "card", **c} for c in cards]
    rows += [{"_t": "scenario", **s} for s in scen]
    mrows, cats = marker_rows()
    rows.append({"_t": "cats", "cats": cats})
    rows += mrows
    return rows


def main():
    dev = "--dev" in sys.argv
    DIST.mkdir(exist_ok=True)
    css = (SRC / "styles.css").read_text(encoding="utf-8")
    js = "\n".join((SRC / f).read_text(encoding="utf-8") for f in JS)
    tpl = (SRC / "index.html").read_text(encoding="utf-8")
    rows = content_rows(dev)
    content = "[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]\n"
    (DIST / "content.json").write_text(content, encoding="utf-8")
    page = tpl.replace("/*{{CSS}}*/", css).replace("/*{{JS}}*/", js)
    (DIST / "index.html").write_text(page.replace("<!--{{INLINE_DATA}}-->", ""), encoding="utf-8")
    if MAP.exists():
        (DIST / "map.jpg").write_bytes(MAP.read_bytes())
    # standalone: content inline, map as a 2000-px data URI
    map_uri = ""
    if MAP.exists():
        try:
            from PIL import Image
            im = Image.open(MAP).convert("RGB")
            im.thumbnail((2000, 2000))
            buf = io.BytesIO()
            im.save(buf, "JPEG", quality=80)
            map_uri = "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()
        except Exception as e:  # Pillow missing: fall back to the full file
            print("  standalone map not downscaled:", e)
            map_uri = "data:image/jpeg;base64," + base64.b64encode(MAP.read_bytes()).decode()
    inline = ('<script type="application/json" id="sccb-content">' + content.replace("<", "\\u003c") + "</script>\n"
              "<script>window.SCCB_MAP_SRC = " + json.dumps(map_uri) + ";</script>")
    alone = ('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"></head><body style="margin:0">\n'
             + page.replace("<!--{{INLINE_DATA}}-->", inline) + "\n</body></html>\n")
    (DIST / "standalone.html").write_text(alone, encoding="utf-8")
    # site: the same page as a complete document; title, fonts and styles go into the head
    head, body = page.replace("<!--{{INLINE_DATA}}-->", "").split("</style>\n", 1)
    site = DIST / "site"
    site.mkdir(exist_ok=True)
    (site / "index.html").write_text(SITE_HEAD + head + "</style>\n</head>\n<body>\n" + body + "</body>\n</html>\n", encoding="utf-8")
    (site / "content.json").write_text(content, encoding="utf-8")
    if MAP.exists():
        (site / "map.jpg").write_bytes(MAP.read_bytes())
    kinds = {}
    for r in rows:
        kinds[r["_t"]] = kinds.get(r["_t"], 0) + 1
    print("built", "(dev content)" if dev else "", "index.html %.0f KB, content.json %.0f KB, standalone.html %.1f MB" % (
        (DIST / "index.html").stat().st_size / 1024, (DIST / "content.json").stat().st_size / 1024, (DIST / "standalone.html").stat().st_size / 1048576))
    print("records:", ", ".join("%s %d" % kv for kv in sorted(kinds.items())))


if __name__ == "__main__":
    main()

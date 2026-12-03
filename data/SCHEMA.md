# Content schema for the Space City Carry Bootcamp app

All coordinates are normalised 0..1 against the base map image (4000 x 4000 pixels, origin top-left): `assets/space-city-base.jpg` in the repository, `research/maps/space-city-base.jpg` in the working folder. The app serves the same image as `map.jpg`.
Every record that states a game fact carries `conf` ("high" | "medium" | "low") and `src` (list of URLs).
`conf: "low"` or anything that could not be confirmed for the current version also gets `"verify": true`
so the app can turn it into an in-game scouting task. Text is plain text (no Markdown, no HTML).
Names: `en` = official English name, `zh` = official Chinese name, `slang` = what players say in voice chat.
Ids are lowercase kebab-case, unique within the whole content set, with the prefixes shown.

## places.json

```
{
 "areas": [{
   "id": "a-...", "en": "", "zh": "", "slang": [""],
   "x": 0.0, "y": 0.0,            // label point
   "r": 0.04,                      // click tolerance radius, sized to the place (0.02 small .. 0.06 large)
   "bbox": [x0, y0, x1, y1],       // or null
   "zone": "core" | "ring" | "outer" | "dock" | "bridge",
   "kind": "building" | "gate" | "bridge" | "yard" | "passage" | "landmark",
   "value": 1,                     // loot value 1..5
   "heat": 1,                      // PvP danger 1..5
   "what": "one sentence: what it is and why squads go there",
   "inside": "floors, rooms, entrances (2-4 sentences)",
   "loot": "what is worth taking here",
   "fight": "how fights go here: holds, pushes, sightlines, usual ambush spots",
   "carry": "advice when escorting a weak client here",
   "links": ["a-..."],             // directly connected areas
   "since": "legacy" | "2.0" | "s11",
   "conf": "", "src": [""], "verify": false
 }],
 "spawns": [{
   "id": "sp-...", "en": "", "zh": "", "slang": [""], "x": 0.0, "y": 0.0, "r": 0.03,
   "near": ["a-..."],
   "contacts": [{"spawn": "sp-...", "where": "a-... or text", "when": "~0:40", "note": ""}],
   "coreTime": "text or null",
   "openings": {"aggressive": "", "loot": "", "carry": ""},
   "mistakes": [""],
   "exits": ["ex-..."],
   "conf": "", "src": [""], "verify": false
 }],
 "extracts": [{
   "id": "ex-...", "en": "", "zh": "", "slang": [""], "x": 0.0, "y": 0.0, "r": 0.03,
   "type": "regular" | "paid" | "conditional" | "event" | "random",
   "cond": "exact condition in one sentence",
   "short": "the condition in at most 100 characters, without the exit's own name (used as an answer choice)",
   "limits": "player / backpack / time limits, or empty",
   "classified": "how it works on Classified",
   "topsecret": "difference on Top Secret, or empty",
   "when": "when it is the right choice",
   "camp": "where campers sit and how to check",
   "conf": "", "src": [""], "verify": false
 }],
 "keys": [{
   "id": "key-...", "en": "", "zh": "", "area": "a-...", "x": 0.0, "y": 0.0,
   "door": "where the door is", "price": "text with currency and date", "uses": "text",
   "loot": "", "verdict": "always" | "situational" | "skip", "why": "",
   "conf": "", "src": [""], "verify": false
 }],
 "threats": [{
   "id": "th-...", "en": "", "zh": "", "kind": "boss" | "elite" | "ai" | "hazard",
   "area": "a-... or null", "x": 0.0, "y": 0.0,   // x,y may be null
   "what": "", "how": "how to beat or avoid", "drops": "", "tells": "what it tells you about other squads",
   "conf": "", "src": [""], "verify": false
 }],
 "events": [{
   "id": "ev-...", "en": "", "zh": "", "what": "", "steps": [""], "risk": "", "worth": "",
   "conf": "", "src": [""], "verify": false
 }],
 "routes": [{
   "id": "rt-...", "name": "", "kind": "rotation" | "loot" | "carry" | "escape",
   "from": "sp-... or a-...", "to": "a-... or ex-...",
   "path": [[0.0, 0.0]],           // polyline through real walkable ground, 4-12 points
   "steps": [""], "time": "text or null", "notes": "",
   "conf": "", "src": [""], "verify": false
 }]
}
```

## knowledge.json

```
{
 "meta": {"asOf": "2026-12-02", "season": "", "tier": "", "facts": [{"k": "Raid length", "v": "", "conf": ""}]},
 "principles": [{"id": "p-...", "name": "short imperative", "why": "", "how": "", "examples": [""]}],
 "mechanics": [{
   "id": "m-...", "topic": "damage" | "armor" | "health" | "movement" | "sound" | "utility" | "economy" | "rules" | "settings",
   "title": "", "body": ["paragraph"], "table": {"head": [""], "rows": [[""]]},   // table may be null
   "conf": "", "src": [""], "verify": false
 }],
 "operators": [{"id": "op-...", "en": "", "zh": "", "class": "", "kit": ["ability: effect"], "role": "", "carryFit": 1, "why": "", "conf": "", "src": [""]}],
 "loadouts": [{"id": "lo-...", "name": "", "budget": "", "weapon": "", "ammo": "", "armor": "", "notes": "", "conf": "", "src": [""]}],
 "carry": {
   "sop": [{"phase": "Before queue" | "Spawn" | "Moving" | "Fighting" | "Looting" | "Extracting" | "After", "items": [""]}],
   "comms": [{"situation": "", "en": "", "zh": ""}],
   "rules": [{"title": "", "body": "", "risk": "high" | "medium" | "low", "src": [""]}],
   "market": [{"title": "", "body": "", "src": [""]}],
   "benchmarks": [{"id": "b-...", "name": "", "target": "", "how": "how to measure"}]
 },
 "glossary": [{"en": "", "zh": "", "def": ""}],
 "range": [{"id": "rd-...", "name": "", "goal": "", "how": ["step"], "metric": "what to record", "unit": "s | % | hits | pts", "better": "lower" | "higher", "pass": "pass mark as text", "minutes": 5}],
 "missions": [{
   "id": "ms-...", "stage": 1, "name": "", "objective": "", "rules": ["constraint"], "success": "",
   "focus": "the one thing to pay attention to", "review": ["after-action question"],
   "bySpawn": {"sp-...": "specific instruction"}      // or null
 }],
 "stages": [{
   "n": 1, "name": "", "goal": "",
   "gates": [{"id": "g-...", "text": "", "auto": "metric key or null", "target": 0}],
   "day": [{"block": "", "minutes": 20, "what": "", "go": "session | scenarios | range | raid | review | atlas"}]
 }],
 "sources": [{"url": "", "title": "", "date": "", "note": ""}]
}
```

Auto gate metric keys the app can compute: `map_mastery` (0..100, % of map items mastered), `exit_mastery`,
`card_mastery`, `scenario_acc` (last 40 answers, %), `raids_logged`, `spawns_seen` (count), `exits_used` (count),
`extract_rate20` (last 20 raids, %), `mock_carry_ok10` (successful mock-carry raids in the last 10).
Also: `first_checks` (how many of `meta.checkFirst` the learner has settled in game), `stage_mastery` (% of recall cards up to the current stage mastered), `kpr20` (player kills per raid, last 20), `lead_raids`, `mock_raids`.

Optional extras the app understands: `label` on an area (short map label, at most 14 characters), `causes` on a principle
(list of death-cause keys it answers: aim, surprise, third, loot, open, push, late, exit, pve, gear, team, greed).

## cards.json

```
[{
  "id": "c-...", "deck": "rules" | "exits" | "loot" | "keys" | "threats" | "mechanics" | "operators" | "carry" | "glossary",
  "stage": 1,                     // bootcamp stage 1..5 at which the card is introduced
  "q": "question", "a": "correct answer (short)",
  "choices": ["wrong", "wrong", "wrong"],    // 3 plausible wrong answers => multiple choice; null => reveal card
  "fact": "f-...",                           // optional: this card states that first-check fact (knowledge-meta meta.facts); the learner's mark and correction on the fact apply to the card
  "why": "one line explaining or giving the consequence in a raid",
  "ref": "id of the place / mechanic it comes from, or empty",
  "conf": "", "verify": false
}]
```

## scenarios.json

```
[{
  "id": "s-...", "stage": 2, "title": "",
  "tags": ["spawn:sp-...", "area:a-...", "p:p-..."],
  "setup": {"spawn": "sp-... or null", "at": "a-... or null", "clock": "minutes elapsed, e.g. 6:30", "squad": "", "state": ""},
  "cue": "what you see and hear right now (2-4 sentences, concrete)",
  "ask": "What do you do?",
  "options": [{"t": "", "score": 2, "why": ""}],     // 3-4 options, exactly one with score 2; 1 = acceptable, 0 = bad
  "principle": "p-...", "takeaway": "one-sentence rule",
  "focus": {"x": 0.0, "y": 0.0, "k": 2.5},           // map view to show, or null
  "conf": ""
}]
```

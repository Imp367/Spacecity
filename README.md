# Space City Carry Bootcamp

An unofficial training tool for the **Space City** map (Classified) in *Delta Force*.
It is built for one goal: learn the map, the exits, the spawns and the decisions well enough to carry other players, in as little time as possible.

## Use it

- **In a browser:** open `index.html` through a web server. With GitHub Pages switched on for this repository the address is `https://imp367.github.io/Spacecity/`.
- **Without a server:** download `standalone.html` and open it. It is the same app in one file.

Your progress is saved in the browser you use. To move it to another device, use **Log → Backup** on the old device and **Restore** on the new one.

Two things work only when the page runs inside Claude, where it was first published: sync between devices and the AI coach. Spoken callouts (Train → *Spoken callouts*) use your browser's own voice here. The switch appears only if the browser has a voice, and how good the Chinese voice is depends on your device.

## What the app does

- **Today**: five stages with gates you pass by numbers, a day plan, and the cards you keep missing.
- **Train**: timed recall cards. Name a place, tap it on the map, exit conditions, first contact from every spawn, keycards, raid rules, and decision scenarios. New cards are tested within seconds, then after 2 minutes, 10 minutes, 1 hour, 6 hours, 1 day and longer.
- **Atlas**: the map with places, loot, keycard doors, exits, spawns and threats.
- **Raid**: pick your spawn and get the opening for it, then log the raid afterwards.
- **Log**: your numbers, and why you die.
- **Playbook**: principles, loadouts, glossary, sources, and a "Check in game" list for facts that guides could not confirm.

## What is in this repository

| Path | What it is |
|---|---|
| `index.html`, `content.json`, `map.jpg` | the built web app |
| `standalone.html` | the same app in one file |
| `app/src/` | the source: plain JavaScript and CSS, no framework |
| `app/build.py` | the build script |
| `app/test/` | four test suites and a scheduler simulation |
| `data/` | the content (places, cards, scenarios, missions), its schema and a validator |
| `assets/` | the map image and the marker positions the build reads |
| `docs/` | what changed in version 3, the simulation results, and the rulings on disputed game facts |

## Change the content or the code

```
python3 data/validate.py        # checks the content files
python3 app/build.py            # writes app/dist/
cp app/dist/site/* . && cp app/dist/standalone.html .
```

Keep the `id` of every record stable: a learner's progress is stored under these ids.

## Tests

The tests drive the built page in a headless Chromium.

```
mkdir -p .tools && cd .tools && npm init -y && npm install playwright-core@1.49.1
PLAYWRIGHT_BROWSERS_PATH=$PWD/browsers npx playwright-core install chromium-headless-shell
cd ..
node app/test/smoke.js /tmp/shots --shots   # --shots also writes screenshots of every screen
node app/test/fixes.js
node app/test/sync-mock.js
node app/test/v3.js
```

`app/test/sim/sim.js` simulates a scripted learner over many days. It is the tool for checking a change to the card schedule; `docs/SIMULATION.md` has the results.

## Facts and sources

Game facts are as of December 2026 (Season 12). Space City changes with the seasons, so check the patch notes before you trust a number. Facts that only one source gives, or that predate the map rework, are marked as unconfirmed in the app and stay out of the drills until you confirm or correct them in a raid. The sources are listed in the Playbook.

This is a fan project. It is not affiliated with the game's developer or publisher. The map image and the marker positions in `assets/` come from the official Delta Force map tool; the map image and the game's names belong to their owners.

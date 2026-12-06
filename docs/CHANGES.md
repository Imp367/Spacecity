> Paths in this file that start with `audit/` or `research/` point to working folders that are not part of this repository.

# What changed in version 3 (2026-12-03)

Version 2 is frozen in `audit/v2/` (src, dist, data). Version 3 is the live tree: `app/src`, `app/dist`, `data`.
The changes come from an 11-reviewer audit (reports summarised in `audit/*/`), a second research pass (`audit/FACTS.md`) and the engineer's own review.

## Session engine (app/src/train.js, app/src/core.js)
- New cards are no longer rationed by a fixed number per session. A working set limits how many cards may be shaky (step 0) at once: 8, or 5 in sessions of 3 minutes or less. After eight due cards in a row, one new card is let in.
- Order of new cards per stage: places first (core buildings, exits, spawns, then the rest), three places then one card of the other decks (exits deck first). A "tap it" card is released as soon as its "name it" card has been answered right once.
- Steps: study card, first test after 20 s, a confirming test 2 minutes after the first clean answer (`q` flag on the record), then 10 min, 1 h, 6 h, 1 d, 3 d, 7 d, 16 d, 35 d. Mastered = step 4 or higher and last answer not wrong (unchanged).
- A first right answer is confirmed two minutes later, fast or slow. After that a right but slow answer repeats the same gap once (`w` flag on the record); the second slow answer running climbs, so a slow reader is never stuck. From the 6-hour step on only a fast answer climbs, so mastered still means right and fast. A miss at step 3 or higher drops two steps instead of going back to step 0.
- An answer given before the due time leaves the schedule alone. The old "extra practice" branch is gone. Idle time goes to new cards, also of the next stage (up to four above the working-set limit); otherwise the session ends with "All caught up".
- The session finishes what it starts: no new cards in the last 60 s (45 s for short sessions); in the last 40% of the time, and whenever nothing else is to do, cards of the working set and cards on the 10-minute step are asked once half their gap has passed (working-set cards 30 s after their last answer at the latest), and that answer counts (`counts` argument of `SRS.grade`); when the time is up, cards that are still shaky and ready get their test (at most two more minutes; 30 s in the queue drill). When the next card needs a few more seconds of gap the session pauses with a countdown, for at most 12 s (6 s after the time is up); a longer wait ends the session instead.
- Scenarios have their own steps (6 h after a bad call, else 1 d, 3 d, 7 d, 16 d, 35 d); records saved by version 2 are moved down three steps once (`sv: 3` in the state and in the account copy). In a mixed session at most one card in eight is a scenario, unless only scenarios are left. The decision score counts only first tries and repeats after three days or more (`f` flag on history entries).
- Cards with choices (fact cards, exit conditions, first contact, key doors, the new "meet" drill) are asked from memory first once they have reached step 1: the choices appear after "Show the choices". Time limits for text cards follow the learner's own reading pace (`settings.rd`, kept per device).
- New drill type "meet": for every spawn, where each neighbour squad meets you (28 items from `spawns[].contacts`).
- Study minutes and answers are banked after every answer. A click within 250 ms of a card appearing is ignored (double click).
- Map cards use a three-cell layout (question, map, answers): side by side on wide screens, stacked on phones, sized from the viewport height. Feedback and Next sit under the answers. After a wrong name the map shows both places; after a wrong tap it shows which place was tapped and a line to the right one.
- The "unconfirmed" tag and the confirm row show only on cards and scenarios whose own statement is unconfirmed.

## State, merging, sync (app/src/core.js, app/src/stats.js)
- `cleanState()` type-checks a saved copy or a backup; a damaged copy is kept under `sccb.state.v1.damaged`. Backup import is checked first and rolled back on any error.
- A refused localStorage write sets `App.noLocal`: status line "Not saved: browser storage is full or blocked" and one toast.
- Stamps are monotonic (`tick`, `setMark`); stamps from another copy more than a day in the future are pulled back (`saneStamps`). Settings merge field by field (`at.lang`, `at.nextStage`, `at.loose`). Mission counts are kept per device (`plan.done[id] = { dev: n }`).
- Sync: retries every ten minutes after the three quick ones, re-reads when the tab comes back, trims the main document before it reaches the store's size limit (`Sync.slim`).
- Cards may carry `fact: "f-..."`: the learner's mark and correction on that first-check fact apply to the card (`markKey`).
- Gates: `kpr20` ignores raids with a client; `mock_carry_ok10` needs the promised value; recall gates added to stages 4 and 5; decision gates 65 / 75 / 80.

## Screens
- Phone: all seven sections in the tab bar; the tab bar is hidden during a session; Playbook sections in a picker; key/value lists stacked; Train decks as rows with their Drill button; tap targets 40 px.
- Raid companion: spawn picker first; after a tap, the mission for that spawn and the opening come to the top; first contacts as "who · where" with the time and the note under it; the map frames the spawn together with the core.
- Today: a tap on another stage previews it, a button changes the stage. Session summary: next action directly under the numbers.
- Atlas map: place labels above loot markers, tap targets below them; marker labels in the chosen name language.
- Scenario card: the ring marks where you stand; reasons shown for your pick and for the best call, the others on request.

## Content (data/*.json; `audit/apply.py`, `audit/decisions.json`, `audit/review-*.md`)
- Cards: 155 (was 162). 62 rewritten against length cues (the right answer is the longest choice in 27%, was 57%), 38 questions that asked "what does a guide say" now ask the game fact, 19 trivia cards dropped, 12 added (game-sense timings, sound, armour, two slang terms), 23 moved to the stage that first needs them.
- Scenarios: 86 (was 77). 23 edited (give-aways in cues, straw-man options, one operator error), 9 added.
- Missions: 27 (was 24): squad census, clean hands (AI discipline), Top Secret scouting; three missions corrected.
- New research rulings R1 to R13 in `audit/FACTS.md` applied to all files (raid length 30 min, entry value 187,500 / 600,000, unlock level 18 / 30 with a conflict, Hudson's escort at clock 24:00, switch details, D-Wolf not Stinger, and others).
- Plain-language pass over places, places-extra, knowledge-meta, knowledge-core and missions-by-spawn (300 changed values, each checked by a second reviewer; 15 repaired).
- Exits have a `short` condition used as the answer choice. Day plans of stages 2 to 5 have more recall blocks; stage 5 has its own Decisions block.

## Tests
- `app/test/smoke.js`, `fixes.js`, `sync-mock.js`, `v3.js` (new: regression checks for the audit, 49 checks). `app/test/sim/` holds the scheduler simulation.
- `audit/final/` holds the probe scripts of the three final reviewers; all were run again on the last build. `audit/final2/` holds the last check before publishing (two more reviewers) and `h.js`, a test harness with a paused fake clock.
- A trap for whoever writes time-dependent tests here: the fake clock of the browser automation library also follows real time unless it is paused, and it can then step back after a manual advance. `performance.now()` goes backwards, and the app's 250 ms double-click guard swallows a click. This is a test artefact (one backward step of 0.6 s was found in the simulation logs, and three sessions in ten simulation runs were cut short by it). Use `page.clock.pauseAt()` as `audit/final2/h.js` does.

## After the final review (three independent reviewers on version 3, reports in `audit/final/`)
- Session engine: sessions no longer end with half-learned cards or long before their time (pause, wrap-up and scenario rules above); a slow but right "name it" answer releases the "tap it" card; a fact the learner corrected in "Check in game" is drilled with the learner's answer (it used to be filtered out with the facts marked wrong); a learner who moves on to the next stage gets one new card in four from that stage while older stages still have unseen cards.
- Slow answers, second round: the first fix let every slow answer climb the early steps. The simulation then showed that cards moved up on a slow answer were missed about twice as often at the next gap as cards moved up on a fast one (for example 34% against 23% at the one-hour gap), and stage 2 took longer. The rule above (repeat the gap once, climb on the second slow answer) replaced it; numbers in `SIMULATION.md`.
- A session could hang on "Next card in 1 s" when the last answer came after the hard stop of the wrap-up (found by the simulation, reproduced, fixed: nothing is waited for past the hard stop, and never more than three pauses in a row; test in `v3.js`).
- Data: four of the five spawn pairs whose two records named different meeting places now name the same one. For Industrial East and Industrial South the records describe two different meetings (the Tank Farm in the first minute, the Eastern Suspension Bridge during the crossing), and both stay. The "meet" drill never offers as a wrong choice: the place the other squad's record names, the area you spawn at, or a place that lies inside the answer or around it (checked for all 28 questions in `v3.js`); four scenarios that rest on unconfirmed facts wait on the scouting list; the sound and armour mechanics no longer call unconfirmed what their cards teach; stage 5 has a "Fight raids" block for its kill gate; the stage 1 day plan has one hour of recall, as its goal text says; about 30 wording and naming fixes.
- Map: labels after a wrong answer keep clear of the other mark and of the map edge; place labels can be tapped above loot markers; spawn labels follow the name language.
- Small: phone raid list keeps Edit and Delete in view; a backup made on a plain page (not inside Claude) downloads as a file; the keyboard crosshair of the tap-the-map card shows only after a key is used.
- Not done on purpose: a mark made in version 2 on the card `c-rules-clock` is not carried over to the fact it is now linked to (the card asks a different question now, and no saved progress from version 2 exists).

## The last check before publishing (two more reviewers on the final build, their scripts in `audit/final2/`)
Neither reviewer found a hang, a crash, a blank screen or a double grading in sessions of 1 to 40 minutes. They found eleven defects in what the engine decides to ask, what it then says, and how five screens read. All are fixed, and each fix was confirmed with the reviewer's own script.
- A learner who had just missed several cards was sent away with "All caught up … Go and play a raid", because a pause could last 12 s at most. A pause may now last about 8 s for every card it lets the session finish (12 s for one card, 30 s for four or more, half of that once the time is up). A session that still ends with half-learned cards says how many, and never "All caught up".
- Cards missed in a session that has a backlog of overdue reviews: "shaky" now also covers a card missed at its last test, whatever step it dropped to. Such a card counts in the working set, is pulled forward, waited for, and asked in the wrap-up when the time is up. In the reviewer's case (177 overdue cards, one answer in four wrong) 30 of 37 missed cards were asked again before the learner left; before the change it was 26. Due cards themselves stay in oldest-first order. Putting the cards being learned ahead of older reviews was the first fix, and the simulation rejected it in every form that was tried (see `SIMULATION.md`). The summary no longer promises that missed cards come back first.
- "Drill these" on Today (a session over a hand-picked list) shows every card of the list once, also the ones that are not due. A right answer before the due time leaves the schedule alone; a wrong one counts. The list itself leaves out cards that have been mastered since.
- Meeting-place drill: every area the spawn point lies in counts as the spawn's own area and is not offered as a wrong choice.
- A schedule record with a step off the ladder or without an answer time is repaired when it is loaded or arrives from the account copy (`saneRec`), and grading can no longer write a broken due date.
- The self-check card ignores a click in its first quarter second (a second Enter meant for the card before).
- Screens: gates measured as a share show the percent sign ("0% / 90%" of ten exit cards, not "0 / 90"); the lesson column of the raid table keeps 220 px on phones; after a wrong name on a narrow screen the label moves clear of the other mark; first-contact lines start with a capital letter in the raid companion and the Atlas; the "Go" buttons of the day plan are 44 px wide on phones.
- Build: `app/build.py` also writes `app/dist/site/`, the page as a complete HTML document with `content.json` and `map.jpg` next to it, for any web server.

## The check of those fixes (a fix verifier and a repository auditor, scripts in `audit/final3/`)
- "Drill these" with scenarios in the list showed only the first scenario, because the one-scenario-in-eight spacing held the others back. A hand-picked list now shows every card.
- Phone raid table: the lesson column is sized to the room beside the fixed Edit and Delete column (180 px on a 390 px screen), so no line is cut.
- New for the page outside Claude (GitHub Pages, the one-file copy): spoken callouts use the browser's own voice (`webVoice` in `coach.js`). The toggle is offered only when the browser reports at least one voice. A callout that cannot be spoken, with either voice, is shown in writing, so a silent device never leaves a card that cannot be answered.
- The Coach screen says that it runs on the learner's Claude account only where it can run.
- Card order, measured: see the entry above and `SIMULATION.md`.
- Left as it is: in a mixed session with a large backlog of fact reviews, due scenarios wait behind them (low; every stage from 2 on has its own Decisions block).
- Repository housekeeping: the schema note names the right map file and size (4000 x 4000), the README's test command, the ignore file.

## After the site went live on GitHub Pages (2026-12-06)
- The page no longer waits for the web fonts. The font stylesheet was a plain link at the top of the page, and a browser holds back both drawing and scripts until such a link has loaded or failed. On a network where the font host (`fonts.googleapis.com`) neither answers nor refuses, the app therefore stayed blank until the connection timed out: on the live site it had not started after 20 s, against about a quarter of a second with the host working. The stylesheet is now added by a small script (`app/src/index.html`) and switched on when it arrives, so the app starts at once in the fallback fonts and the web fonts swap in afterwards. Measured on the new build with the font host hanging, refusing and working: ready in 0.15 s in all three cases. The whole flow was also run with the fonts blocked, on desktop and phone: every screen fits in the fallback fonts. The four suites pass. The app measures no text, so the later swap cannot move a label.

## Chinese edition (2026-12-06)

The learner asked how to switch the language; the interface and the content were English only. Now there are two complete editions in one app.

- **Switch:** a button in the side rail (desktop) and in the top bar (phone): "中文" in the English interface, "English" in the Chinese one. The choice is kept per browser (`localStorage` key `sccb.ui`), outside the synced progress. Without a stored choice a browser set to Chinese starts in Chinese, any other in English. Switching reloads the page, because each language has its own content file.
- **Interface text:** every text in `app/src/*.js` goes through `T('English text', vars)` or `TN()` (same, with DOM nodes as values). The English text is the key, so the English edition is unchanged character for character (the four older suites pass untouched). The dictionaries are `app/src/i18n/*.json` (634 entries); the build merges them into the page.
- **Content:** `data/zh/*.json` holds the Chinese for every learner-facing text of the content (3,326 distinct texts), keyed by a hash of the English text. `build.py` writes `content.zh.json` next to `content.json`: same records, same ids, Chinese text. Progress is keyed on ids, so it carries over between the two languages. When an English text is edited its hash changes, the build reports it as "still in English", and that text shows in English until `data/zh` gets the new translation. The list of translated fields is `ZH_FIELDS` in `build.py`.
- **Names:** in the Chinese interface places, exits, keys, enemies and markers show their official Chinese name, with the English name as a grey second line in the place sheets. The learner's own "Names" setting on the Train page still overrides this.
- **Coach:** prompts stay in English; in the Chinese interface they end with an instruction to answer in Simplified Chinese with the official Chinese names.
- **Wording:** `docs/GLOSSARY-zh.md` fixes the terms (老板, 护航, 撤离点, 倒计时, 战备值, 拉闸 and so on). Skill and gadget names that the research never gave in Chinese were translated by meaning and are not checked against the Chinese client.
- **Test:** `app/test/zh.js` opens the page with a Chinese browser locale, visits every view, opens every panel and tab, plays a session, and lists any English still shown; it also switches to English and back.

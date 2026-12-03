> Paths in this file that start with `audit/` or `research/` point to working folders that are not part of this repository.

# Scheduler simulation (2026-12-03)

Method: the built app is driven in a headless browser with a fake clock by a scripted learner (`app/test/sim/learner.js`, written by the audit's learning reviewer). The learner forgets exponentially, gains memory strength with every successful recall (more when the recall was harder), reads at a fixed pace and sometimes guesses. Three profiles: fast, average, struggling. Sessions follow the day plans: recall blocks between raid blocks. "1 h a day" is the recall time of the stage-1 day plan; "2 h a day" doubles every recall block. A stage's card gates are: stage 1, 90% of the map cards and of the exit cards mastered; stages 2 and 3, 85% of all cards up to that stage mastered.

**How to read the numbers.** The learner model is an assumption, and a pessimistic one: it forgets a new card faster than most people do. The numbers compare builds and rules; they are not promises for a real person. Raids, the Atlas and sleep are not modelled. Runs differ a lot from each other, because every run draws anew how hard each card is for the learner, and the stage-1 gate hangs on ten exit cards: one stubborn exit card moves that gate by days. Read the spread, not a single figure. Version 2 was measured with one run per row.

## Version 2 against version 3 (the published build)

| Simulated learner | Milestone | Version 2 | Version 3 |
|---|---|---|---|
| Average, 1 h a day | Stage 1 card gates | day 8, 486 study min | day 3 (193 min), day 4 (248 min) |
| Average, 1 h a day | Cards mastered after 3 / 5 / 8 days | not measured | 87 / 102 / 128 (mean of 2 runs) |
| Average, 2 h a day | Stage 1 card gates | day 4, 402 min | day 2 (245 min), day 2 (243 min) |
| Average, 2 h a day | Stage 2 recall gate | day 13 to 16 | day 5 (579 min), day 5 (583 min) |
| Average, 2 h a day | Stage 3 recall gate | not within 21 days | day 10 (945 min), day 9 (848 min) |
| Fast, 1 h a day | Stage 1 card gates | day 3, 145 min | day 2, 120 min |
| Fast, 1 h a day | Stage 3 recall gate | not within 14 days | day 8, 446 min |
| Struggling, 1 h a day | Map cards mastered after 14 days | 43% | 96% |

Other measurements on version 3 (average learner, 1 h a day, 8 days):
- A place's "tap it" card follows its "name it" card after a median of 2 minutes (version 2: 68 hours).
- The same card again within five cards: 4% of presentations (version 2: 7 to 42%).
- Known answers marked "slow": names 13%, tap-the-map 3%, fact cards 12% (version 2: fact cards 39 to 44%, names 21 to 26%).

## Two rules the simulation decided

**Which due card comes next.** A reviewer found that with a backlog of overdue reviews, a card missed in the session waited behind the whole backlog. The first fix asked the cards being learned before older reviews. The simulation rejected it, and five other forms of the same idea. Average learner, 1 h a day, 2 runs each:

| Rule | Cards mastered after day 1 / 2 / 3 / 4 | Stage 1 card gates |
|---|---|---|
| Oldest due first (the rule in the app) | 24 / 61 / 87 / 96 | day 3 (193 min), day 4 (248 min) |
| Cards on steps 0 and 1 and missed cards first | 12 / 28 / 46 / 80 | day 5 (268 min), day 4 (207 min) |
| Step 0 and missed cards first | 3 / 28 / 38 / 54 | day 6 (379 min), day 5 (303 min) |
| The same, at most three in a row | 6 / 30 / 52 / 72 | day 6 (371 min), day 4 (250 min) |
| Oldest first, but a step-0 or missed card jumps the queue after waiting a minute | 16 / 40 / 62 / 90 | day 4 (252 min), day 4 (210 min) |
| Cards touched in the last half hour first, then reviews, then older half-learned cards | 22 / 50 / 72 / 92 | day 4 (258 min), day 4 (215 min) |
| Cards touched in the last half hour first, the rest oldest first | 0 / 24 / 44 / 62 | day 7 (443 min), day 4 (255 min) |

Why the plain order wins in the model: a ten-minute session cannot hold everything that is due. When the cards being learned go first, their repeats fill the session and the reviews on the six-hour step, the ones that turn a card into a mastered one, lose their turn. And a retest that comes a few minutes late teaches more than one that comes at once. What was kept from the fix: a card missed at its last test counts as shaky whatever step it dropped to, so the wrap-up asks it when the time is up. In the reviewer's case (177 overdue cards, one answer in four wrong) 30 of 37 missed cards were asked again before the learner left.

**A right but slow answer.** Three rules were built and measured (runs of an earlier build, same learner):
- never moves up (first version 3 build): an always-slow learner is stuck on step 0;
- always moves up on the early steps: cards moved up on a slow answer were missed about twice as often at the next gap as cards moved up on a fast one (34% against 21% at the one-hour gap, 27% against 14% at the six-hour gap);
- repeats the same gap once, and the second slow answer running moves up (the rule in the app): at 1 h a day 106 cards mastered after five days against 90 with the second rule (2 runs each); at 2 h a day the same number of cards mastered (147 against 143 after four days), with about a sixth fewer lapses (52 against 63; 3 runs each).

## Repeat a run

`PLAN2=1 node app/test/sim/sim.js average A 8 1 out.json`, then `node app/test/sim/analyse.js out.json`. Arguments: profile (fast, average, struggling), plan (A = 1 h a day, B = 2 h), days, seed, output file, and optionally a built `standalone.html`. One run takes four to ten minutes. The driver runs on a paused fake clock, so a run with the same seed and build repeats exactly.

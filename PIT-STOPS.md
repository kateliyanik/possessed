# POSSESSED: Pit Stops

This file is the single source of truth for progress. Every work session starts by reading it and ends by updating it.

## How to resume

1. Open the `Kiroween 2026` folder in Kiro (IDE or CLI).
2. Say: **"Resume from PIT-STOPS.md."**
3. Kiro reads this file (the `pit-stops` steering file tells it to), reports where things stand, and continues with the first unchecked item of the current pit stop.

To stop safely at any time: say **"Pit stop"**, or run the **Pit stop** hook from Kiro's hooks panel. Kiro then finishes or reverts the current small step, runs `npm test`, commits, and adds a row to the session log below.

The planning notes in this folder (`Rules.md`, `Kiroween 2026 *.md`) are listed in `.gitignore`, so they stay private when the repo is pushed.

## Deadline

Submission closes **Fri 4 Dec 2026, 2:00 pm PT (Sat 5 Dec, 3:30 am IST)**. Target submitting on **Thu 3 Dec**.

**Kiro credit requests close Tue 1 Dec, 12:00 pm PT (Wed 2 Dec, 1:30 am IST).** Approval takes up to 48 business hours, so request them now. The answer text is in `Kiroween 2026 Winning Plan - Possessed.md`.

## Phase overview

| Phase | Goal | Target date | Status |
|---|---|---|---|
| 1 | Core kit + feasibility test | Thu 26 Nov | **Done 26 Nov: real-phone test PASS** |
| 2 | Kit hardening (shake/tap, touch-first option, reconnect PBT) | Fri 27 Nov | **Done 26 Nov** |
| 3 | App 1: Spirit Board | Fri 27 – Sat 28 Nov | Not started |
| 4 | App 2: Possessed Talk | Sun 29 Nov | Not started |
| 5 | PossessionKit Kiro power, custom MCP server, hooks | Mon 30 Nov | Not started |
| 6 | Kiro Crew app: Poltergeist bot (separate repo) | Tue 1 Dec | Not started |
| 7 | Design polish, accessibility, public deployment | Tue 1 – Wed 2 Dec | Not started |
| 8 | Demo video with a real group, blog post, social post | Wed 2 Dec | Not started |
| 9 | Kiro write-up, Devpost submission | Thu 3 Dec | Not started |

If a phase slips, cut in this order: voice input, LLM features, Crew bot extras. Never cut the second app; Skeleton Crew requires two.

---

## Pit Stop 1: Feasibility gate (PASSED)

### Done
- [x] Project structure, MIT licence, `.gitignore` (does not ignore `.kiro`; does ignore private planning notes).
- [x] Room protocol with input validation at the trust boundary (`kit/shared/protocol.js`).
- [x] Crowd aggregation: one phone, one vote; replays and stale inputs ignored (`kit/shared/aggregate.js`).
- [x] Room server: rooms, QR codes, phone replacement, screen reclaim, late-joiner state, rate limits, heartbeats (`kit/server/`).
- [x] Phone page with iPhone motion permission, auto-calibration, wake lock and a touch-pad alternative.
- [x] Feasibility screen with a live pass/fail checklist and a "Copy results" button (`/demo/`).
- [x] Crowd simulator (`npm run sim`).
- [x] 39 tests passing: property-based, integration over real sockets, and a 50-phone load test (`npm test`).
- [x] Kiro spec (`.kiro/specs/possession-kit/`), steering (3 files) and hooks (4 files).
- [x] Smoke test of the running server: all pages, QR code and health check respond; server source is not served.

### Not yet verified
- The pages now run in headless desktop Chrome (`npm run test:browser`, 25 checks), with emulated tilt and touch. They have **not** run on a real iPhone or Android phone. Real sensors, iOS permission prompts, mobile Safari and real Wi-Fi are only tested by the steps below.
- The hook files follow Kiro's `.kiro.hook` JSON format. Check that all four appear in Kiro's hooks panel.

### Your actions
0. Request Kiro credits (see the deadline note above).
1. Start the server: `npm start` (in the `Kiroween 2026` folder).
2. Give it an HTTPS address that phones can reach. iPhones only share tilt over HTTPS:
   `cloudflared tunnel --url http://localhost:8787`
   Copy the `https://….trycloudflare.com` address it prints.
3. Open `https://<that address>/demo/` on the laptop.
4. Scan the QR code with an iPhone and an Android phone. Tap **Possess the screen** on each.
5. Work through the checklist on the screen:
   - both phones move the crowd dot smoothly;
   - use the **Test other controls** buttons (Choice, Tap, Shake) and try each on both phones; shake for real on at least one phone;
   - turn Wi-Fi off on one phone for ~5 seconds, then on; it must rejoin by itself;
   - leave it running for 10 minutes;
   - optional load test: `npm run sim -- --url wss://<address>/ws --room <CODE> --phones 50`.
6. Click **Copy results** on the screen and paste the output under **Result** below, plus anything that felt wrong (lag, drift, jumpy movement, phone sleeping).
7. Tell Kiro "Resume from PIT-STOPS.md". It will read the result and continue.

### Decision rule
- **PASS:** continue to Phase 2.
- **FAIL on tilt only:** switch the main input to touch-drag and shake. Keep the concept. Do not spend more than half a day on sensor fixes.
- **FAIL on networking:** stop and review the server design before building apps.

### Decisions needed from you
- [x] Licence and commit name: Nikhil, GitHub private address `219089655+kateliyanik@users.noreply.github.com`, set for this repo only (not global).
- [x] Public repo: https://github.com/kateliyanik/possessed (MIT licence detected, `.kiro` visible). This repo pushes with the active `gh` account; run `gh auth status` and make sure `kateliyanik` is active before pushing.
- [ ] Hosting choice for the public demo (decide by Phase 7).

### Result: PASS (26 Nov 2026)

```
POSSESSED Pit Stop 1 result (2026-11-26T13:11:33.861Z)
Page: https://thereof-linear-vehicle-britney.trycloudflare.com
Test length: 14:11
PASS Two or more phones connected (max 2)
PASS An iPhone joined
PASS An Android phone joined
PASS Phones moved the spirit
PASS A phone rejoined by itself (1 rejoins)
PASS 10 minutes with 2+ phones (10:23 / 10:00)
PASS Median round trip under 150 ms (116 ms)
Phones:
  p11732x android joins=2 rtt=116 hz=0
  p63266k ios joins=1 rtt=115 hz=0
```

Decision: tilt control is viable on iPhone and Android. Continue with tilt as the main input.

Open notes:
- The report has no "Other controls" section, so the screen page was loaded before the Pit Stop 2 changes. Choice, tap, shake and the reconnect fix have **not** been tried on real phones yet. Re-check them briefly at the start of the Pit Stop 3 real-phone test.
- Both phones showed 0 inputs/s at the moment of copying. A phone that is tilting sends at least 2–3 per second, so at that moment neither was sending tilt (for example, finger lifted on the touch pad, or the page in the background). Worth watching in the next test.
- No notes yet on how it felt (lag, drift, jumpiness).
- 26 Nov, 5-minute re-check with the Pit Stop 2 page, Android only: choice, tap and shake all arrived; median round trip 113 ms. The FAIL lines in that report are expected (one phone, 5 of 10 minutes, no Wi-Fi drop), not regressions. **Still untested on an iPhone:** choice, tap, shake and the reconnect fix.

---

## Pit Stop 2: Kit hardening
- [x] Shake and tap inputs on the phone, with aggregation (majority, strongest wins). Also multiple choice with rounds; shake reports mean, strongest and room energy.
- [x] Late-joiner state sync from screen to phones. The screen chooses phone controls (`kit/shared/ui.js`); late joiners and reconnects get the current ones; a screen reload resets phones to its controls.
- [x] Touch-only controls as a first-class alternative to tilt (accessibility rule). Touch is offered on the start screen and remembered; shake has a tap-fast alternative.
- [x] Headless Chrome test of the real pages: `npm run test:browser`, 25 checks passing (added; not in the original plan).
- [x] PBT for reconnect sequences (any order of join/leave/rejoin gives one vote per phone). Model-based, over real sockets, 1500 runs (`test/reconnect.test.js`).
- [x] Record any bug PBT catches in `docs/kiro-usage-log.md`. **Caught one:** an older tab that reconnected after a newer tab had zero influence. Fixed with per-connection epochs; regression test added; verified the tests fail without the fix.

## Pit Stop 3: Spirit Board (YOU ARE HERE)
- [x] Spec in `.kiro/specs/spirit-board/`.
- [x] Original spirit-board design (do not use the word "Ouija" anywhere).
- [x] Planchette physics, letter dwell detection, answer reveal.
- [x] Phone UI for the app (the generic kit phone page, with prompts set by the screen). Real-room tuning (task 6) is still yours.

## Pit Stop 4: Possessed Talk
- [x] Spec in `.kiro/specs/possessed-talk/` (requirements, design, tasks; the four open decisions were settled on 26 Nov and are recorded in design.md).
- [x] Kit support for the app: `ask` input, tilt voting with a 0.8 s hold, ghost kinds (`k` on `tap`), phone ask box and ghost buttons. Pure logic (`logic.js`) with property tests. Spec tasks 1 to 3 done.
- [x] Presenter screen with slides, tilt voting, confidence scale, ghost reactions, candles and QR, generated sounds (spec tasks 4.1 to 4.7, 5). Browser test: `npm run test:browser:talk` (70 checks).
- [x] Anonymous questions, with presenter approval before display.
- [ ] Real-room test with 5+ people on real phones: follow `docs/real-room-test-possessed-talk.md` (human step), then record the result here.

## Pit Stop 5: Kiro power, MCP, hooks
- [x] `power/` folder: plugin manifest, generator skill, references (`power/README.md`).
- [x] Custom MCP server: `validate_app_manifest`, `simulate_crowd`, `measure_fairness`. Dependency-free, over stdio; 17 tests in `test/mcp.test.js`. Both apps have a `manifest.json` that passes it. Two new hooks: manifest check and spec to tests.
- [ ] Import the power in Kiro (Powers panel, Add Custom Power, folder `power/`) and check it appears and the tools load. **You:** I cannot click the Kiro panel.
- [ ] Screen-record Kiro scaffolding a third tiny interaction from a spec (for the video).

## Pit Stop 6: Poltergeist (Kiro Crew app)
- [x] Separate public repo, same GitHub account: https://github.com/kateliyanik/possessed-poltergeist.
- [x] Poltergeist, a Kiro Crew app (backend, dashboard page, agent, skill, nightly and morning crons): runs ten checks with simulated phones and reports what got worse. 16 tests; run against a local server and against the AWS deployment (all pass); installs into the running Crew gateway. Enabled in Crew by you; Haunt now works from the dashboard (screenshot `docs/screenshots/crew-dashboard.png`). Left to see: the 10:30 morning report.

## Pit Stop 7: Polish and deploy
- [x] Spooky UI that shows real state: Spirit Board agreement meter and candles; Possessed Talk candles (rejoin flicker) and a presence meter ("N of M phones taking part"). Contrast checked: all text at least 5.4:1 (WCAG AA).
- [x] Judge-friendly entry points: landing page `/` and "Try it on this computer" at `/try/` (screen plus virtual phones in one tab, 12 browser checks: `npm run test:browser:landing`). Deployment files: `Dockerfile` (untested here, Docker is not installed), `docs/deploy.md`; the production-only install and server start were checked.
- [x] Public HTTPS deployment on AWS, live at https://d3ffw8vtppnzj9.cloudfront.net/ (stack `possessed-kiroween`, ap-south-1, t3a.medium, deployed 30 Nov). Still to check on real phones. (host chosen: AWS). Template `deploy/aws/possessed.yaml` (passes cfn-lint) and steps in `docs/deploy-aws.md`: EC2 behind CloudFront, origin locked to CloudFront, no SSH. **You:** create the stack, open `SiteUrl`, run the checks, send the URL to Kiro. Untested against a real account.

## Pit Stop 8: Video and posts
- [ ] Book 8–15 people for Wed 2 Dec. Get consent from everyone filmed.
- [ ] Video under 3 minutes, original or licensed audio only.
- [ ] Blog post (mention Kiroween 2026) and social post starting with `#KiroweenHackathon26`. Write both yourself.

## Pit Stop 9: Submit
- [x] Kiro write-up drafted from `docs/kiro-usage-log.md`: `docs/kiro-writeup.md`. **You:** read the note at its top and confirm the three facts.
- [ ] Devpost form: text drafted in `docs/devpost-submission.md`, judge instructions in `docs/judge-instructions.md`, images in `docs/screenshots/`. **You:** fill in the live URL, video URL and bonus links, then paste. Full list: `docs/submission-checklist.md`.
- [ ] Submit by Thu 3 Dec.

---

## Session log

| Date | What happened | Next step |
|---|---|---|
| 26 Nov 2026 | Phase 1 built in the `Kiroween 2026` folder: protocol, aggregation, server, phone page, feasibility screen, simulator, 39 passing tests, Kiro spec/steering/hooks. Pushed to github.com/kateliyanik/possessed. | Request Kiro credits. Then run the Pit Stop 1 test on real phones and paste the result. |
| 26 Nov 2026 | Pit Stop 2 done (ahead of the real-phone test). Reconnect property test found and shrank a real bug (older reconnecting tab lost its vote); fixed with connection epochs. Added choice/tap/shake, screen-chosen phone controls, touch-first option, headless Chrome test. 62 unit/integration tests + 25 browser checks pass. | Run the Pit Stop 1 real-phone test (now also covers choice/tap/shake). If it passes, start Pit Stop 3 (Spirit Board). Pit Stop 3 can start before the test, but its tilt feel depends on the result. |
| 26 Nov 2026 | Pit Stop 1 real-phone test: **PASS** (iPhone + Android, 14 min, 1 automatic rejoin, median round trip 116 ms). The test ran on the Pit Stop 1 page, so the Pit Stop 2 controls are still untested on real phones. | Start Pit Stop 3: write the Spirit Board spec. |
| 26 Nov 2026 | Pit Stop 3 build done: Spirit Board spec, pure logic with property tests, screen page (board, phases, candles, agreement meter, URL tuning), generated sound, browser test (30 checks). Kit gained `coherence()` and `lastJoinAt`. 79 tests + 25 smoke + 30 Spirit Board browser checks pass. Android re-check of choice/tap/shake passed. | Real-room test of the Spirit Board with 3+ people on real phones (also try choice/tap/shake and a Wi-Fi drop on an iPhone), listen to the sound, tune `accel`, `friction`, `assist`, `dwell`. Then start Pit Stop 4: Possessed Talk spec. |
| 26 Nov 2026 | Pit Stop 4 started. Kit: `ask` input kind, `tilt-choice.js` with held-tilt voting (phone page), ghost kinds on `tap`, phone ask box and ghost buttons, Requirement 3.1 updated. App: `logic.js` (deck validation, poll and scale results, ghost limiter, question queue) with property tests. Decisions: touch-only scale, three ghost kinds, short generated sounds with mute, keyboard-only remote. A browser test caught a hold bug (a held-still phone never voted); fixed with a timer. 116 unit/integration tests, 28 smoke checks and 30 Spirit Board checks pass. | Spec task 4: the Possessed Talk screen page (layout, demo deck, slides, poll and scale bars, ghosts, question panel, candles and QR, sounds). Then task 5 (browser test). |
| 26 Nov 2026 | Pit Stop 4 build done: Possessed Talk screen (deck loading and slide memory, poll and scale bars with participation, three kinds of ghosts with a mood bar, anonymous question queue with approve/reject/dismiss, candles, generated sounds with mute), phone shake-sends-a-ghost, held-tilt voting. Browser test 70 checks; 120 unit/integration tests; smoke 28 and Spirit Board 30 still pass. | **You:** run the real-room test in `docs/real-room-test-possessed-talk.md` (also still open: the Spirit Board real-room test and the Kiro credit request). **Kiro:** start Pit Stop 5 (power, MCP server, hooks). |
| 26 Nov 2026 | Pit Stop 5 built: `power/` (plugin.json, mcp.json, generator skill with four references), a hand-written MCP server (no new dependency, so the dependency rule holds) with `validate_app_manifest`, `simulate_crowd` and `measure_fairness`, manifests for both apps, two hooks (manifest check, spec to tests), 17 MCP tests including the real server over stdio. | **You:** import `power/` in Kiro's Powers panel and tell me whether it loads; then screen-record Kiro scaffolding a third tiny interaction from a spec (video material). **Kiro:** Pit Stop 6 (Poltergeist, a Kiro Crew bot in a separate repo) or, if you prefer, Pit Stop 7 first. |
| 30 Nov 2026 | Pit Stop 7 build: landing page and `/try/` (screen and virtual phones in one tab; phones get their own ids with `?as=`), Possessed Talk presence meter, Dockerfile and `docs/deploy.md`, contrast check. 137 unit/integration tests; smoke 28, Spirit Board 30, Possessed Talk 71, landing 12 browser checks pass. | **You:** pick a host (Fly.io, Render, Railway or a VPS) and deploy with `docs/deploy.md`; run the small phone test; request Kiro credits (closes 2 Dec, 1:30 am IST). **Kiro:** Pit Stop 6 (Poltergeist bot) or the Devpost write-up draft. |
| 30 Nov 2026 | Submission pack: compliance audit against the rules (dates, public repo, MIT licence detected, `.kiro/` tracked, two app folders, no third-party assets or trademarks), Kiro write-up, Devpost text, judge instructions, third-party disclosure, 9 screenshots (`npm run screenshots`), submission checklist, README for judges. 137 tests and the four browser suites pass. | **You:** deploy (`docs/deploy.md`) and give me the URL; request Kiro credits (closes 2 Dec 1:30 am IST); small phone test; video; blog and social posts; then paste the Devpost text. **Kiro:** fill the URL into the docs once known; Pit Stop 6 (Crew bot) if time allows. |
| 30 Nov 2026 | Deployed to AWS with `deploy/aws/possessed.yaml` (EC2 t3a.medium in ap-south-1 behind CloudFront, origin locked to CloudFront, no SSH). Stack `possessed-kiroween` created in about 6 minutes. Checked: landing, try-it, both apps, deck, health, private files return 404, the QR join link is https on the cloudfront.net address, a screen and a phone connect over wss and relay an input. | **You:** open the URL on a real iPhone and Android phone and run the small phone test; request Kiro credits; video; blog and social posts; Devpost form. |
| 30 Nov 2026 | Pit Stop 6 built: Poltergeist, a Kiro Crew app in its own public repo (`kateliyanik/possessed-poltergeist`). Probe with its own WebSocket client, backend, dashboard page, agent, skill, crons, icon. Docs updated for the Best Kiro Crew App prize. | **You:** enable Poltergeist in Kiro Crew and check the page; phone test; Kiro credits; video; posts; Devpost form. |
| 30 Nov 2026 | Poltergeist enabled in Crew and haunted the AWS site (all pass). Fixed the page's backend path (`/apps/poltergeist/api`). Closed three PossessionKit gaps: the phone now says when a second question is sent within 10 s (and keeps the text), waiting questions survive a screen reload, and the Possessed Talk browser test covers both (74 checks). 139 unit tests pass. | **You:** approve Poltergeist's new permission on its Crew app page and open the page; phone test; credits; video; posts; Devpost form. |
| 2 Dec 2026 | Prepared the submission on the user's behalf: private action pack, video script, blog and social drafts, consent form (md and docx), a `kiroween` video deck, `npm run preflight`. Poltergeist morning report moved to a script cron (the agent job failed twice for lack of tool approval); the nightly haunting caught up both days and passed. Found that the live CloudFront distribution blocks requests without a User-Agent (browsers unaffected). 140 tests pass. | **You:** AWS SSO login so Kiro can deploy the video deck; phone test; film; posts; Devpost by Thu 3 Dec. Credit form closed 2 Dec 1:30 am IST. |

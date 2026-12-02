# Kiro usage log

Raw notes for the Devpost "How Kiro was used" write-up. Add entries as they happen; edit into prose at Pit Stop 9.

Judges ask about: Kiro IDE/CLI/Web/Crew, custom agents, hooks, spec-driven development vs vibe coding, steering, MCP, property-based testing, and powers. Each entry should name a concrete decision or bug, not just a feature.

## Specs

- **2026-11-26, PossessionKit spec.** Writing Requirement 3.8 ("a player who sends more messages, or reconnects, shall not gain more influence") forced two design decisions before any code: only the latest input per player counts, and sequence numbers are seeded from the clock so they keep increasing across page reloads. Without the requirement, the obvious design (average every message received) would have let one phone outvote the room by sending faster.
- **2026-11-26.** Requirement 3.7 asked for results that are *exactly* independent of arrival order. Floating-point addition is not associative, so the design sums in sorted player-ID order. This made the property test able to use exact equality.

- **2026-11-26, Requirement 3.9 added after a bug.** The reconnect property test found that the original fairness design ("ignore any input whose number is not higher than the last one") wrongly silenced reconnecting tabs. The spec was updated first, then the code. The spec now records why the rule exists.
- **2026-11-26, stale controls after a screen reload.** While writing the browser test plan we noticed that after the screen page reloads, the server still holds the previous state, so phones would keep showing old controls (for example a finished question). Fixed by requiring every app to broadcast its current controls when it gets its room, and written into the architecture steering so both apps follow it. Found by reasoning through the test plan, not by a test failing.

- **2026-11-26, Possessed Talk design choices.** The design chose "tilt highlights, holding 0.8 s casts a latched `choice` vote" over voting on the live tilt stream, because a stream goes stale when someone stops moving, while a latched vote reuses the existing one-vote-per-phone aggregator with no server change. Ghost kinds were added as an optional `k` on `tap`, validated (rejected, not clamped) in `parseClientMessage` before any UI used it.
- **2026-11-26, browser test caught a hold bug.** The first version advanced the 0.8 s hold only when a sensor reading arrived. The headless browser test (a phone held perfectly still sends one reading) showed the vote never fired. The hold now also advances on a 100 ms timer.
- **2026-11-26, a headless browser test caught a wrong assumption about the SDK.** The poll's "N of M have answered" showed "0 of 0" because `screen.online()` returns a list of phones, not a number. The unit tests could not see it (the function is in the browser page); the two-phone browser test did. Tests written from the requirement ("2 of 2 phones have answered") found it on the first run.
- **2026-11-26, property test caught a crash in `tiltChoice`.** Fed arbitrary values, `tiltChoice` threw `Cannot convert object to primitive value`: the option count was used as an object key, which calls its `toString`. It showed up in only some runs because the random seed changes each run. Fixed by checking the count is an integer first; a regression test keeps the shrunk case. Separately, running the suite many times in a row on macOS can fail with `EADDRNOTAVAIL` (local ports used up by the socket tests); a pause between runs clears it.
## Browser testing

- `npm run test:browser` drives the real screen and phone pages in headless Chrome through the DevTools protocol, with no extra dependency. It uses Chrome's device-orientation override to emulate a tilting phone and real pointer events for the touch pad. 25 checks: tilt, touch, two-phone mean, choice/tap/shake modes, late joiner, automatic rejoin after a dropped connection, tab replacement, screen reload, bad room code, and no console errors.
- First run: 24 of 25 passed. The failure was a browser warning from calling `navigator.vibrate` without a real tap. Fixed by only vibrating after real user activation.

## Steering

- `product.md`: product rules (no trademark, touch alternative for every motion control, one phone one vote, design must show real state).
- `architecture.md`: layout, protocol and trust-boundary rules.
- `pit-stops.md`: makes every session start by reading `PIT-STOPS.md`, so work can stop and resume across days.

## Hooks

- `protocol-guard`: on edits to `kit/shared/`, checks fairness and validation rules and runs tests.
- `untrusted-text`: on browser code edits, blocks rendering phone-supplied text as HTML.
- `no-trademark`: keeps the trademarked name out of the spirit board app.
- `pit-stop`: manual hook that saves progress, commits and writes the next step.

## Property-based testing

- Aggregation is tested against a simple reference model (mean of each player's last tilt) over random input streams.
- Spam resistance, replay rejection and leave/rejoin are all properties, not examples.
### Bug caught: a reconnecting old tab silently lost its vote (2026-11-26)

**Property:** after any sequence of phones opening tabs, losing the network, reconnecting and sending tilt, every online phone counts exactly once, with the last value it sent (`test/reconnect.test.js`, model-based, real sockets).

**Shrunk counterexample from fast-check (6 steps):**

```
open tab for phone 0
tab 0 loses network
open tab for phone 0        <- the person rescans the QR code
tab 1 tilts to 0
tab 0 reconnects            <- they switch back to the first tab
tab 0 tilts to -0.01        -> crowd x is 0, expected -0.01
```

**Cause:** the phone page numbers its inputs from the time the page loaded, so the older tab's numbers are lower. The screen had already accepted a higher number from the newer tab, so it treated everything from the reconnected older tab as an old replay and dropped it. The phone showed "Connected" and had no influence at all.

**Why it matters:** in a real room people often rescan the QR code, which opens a second tab, and then switch back. That phone would sit in the crowd doing nothing, with no error anywhere.

**Fix:** the server gives each phone connection an increasing number. The screen orders inputs by connection first and message number second, so the newest connection always counts, while replays inside a connection are still rejected. The server also stops relaying input from a connection that has already been replaced.

**What the testing process taught us:** the first version of this test was a plain random array of actions and never found the bug in 80 runs, because most steps targeted tabs in the wrong state. Writing the suspected sequence by hand confirmed the bug. Switching to fast-check *model-based commands* (only valid steps run) and longer runs let it find and shrink the bug by itself. A property test that cannot find a known bug gives no protection against regressions, so we checked that it could before writing the fix.

## MCP, powers, Crew
- **2026-12-02, the Crew morning report failed twice, and the history said why.** `kirocrew cron history` showed both 10:30 runs failing with "none of 1 tool call(s) ran, all refused or not approved": the agent tried to read the reports with a shell command, and an unattended job has nobody to approve it. Rather than auto-approve every tool for the job, the report became a script cron (`backend/morning.py`), plain Python with no model call, tested with `kirocrew cron preview` before it was installed. The agent stays for questions in chat. Separately, the daily haunting's catch-up rule worked: the laptop was off at 02:00, and the haunting ran when it woke on both days.
- **2026-12-02, a preflight check found a firewall.** `npm run preflight` (a new script that checks the rules that can disqualify an entry, and the live site) reported the WebSocket refused with 403. The live distribution now rejects requests without a User-Agent. Browsers always send one, so real phones are unaffected, but the simulator and the check now send one too.
- **2026-11-30, the Crew app's own test found a hole.** A unit test of Poltergeist's address check expected `javascript:alert(1)` to be refused. It was accepted, because the check only looked for a host name and the parser read `javascript` as one. The target is now limited to a plain host name with an optional port, and one function is used by both the probe and the settings check.
- **2026-11-30, a test-only page found a design gap.** The try-it page puts several virtual phones in one browser. They all read the same stored player id, so each new phone would have replaced the last one (the kit's own "older tab" rule). The two-candle check in `test/browser/landing.mjs` is the test that depends on this. The fix is a small, validated `?as=a` option that gives each virtual phone its own id.
- **2026-11-26, MCP server without a new dependency.** The architecture steering limits runtime dependencies to `ws` and `qrcode`, and asks before adding any other. The usual route is the MCP SDK package, so the server was written by hand: MCP over stdio is one JSON-RPC message per line with `initialize`, `tools/list` and `tools/call`. A test starts the real server process and checks that every line on stdout is valid JSON, that a notification gets no reply, and that a parse error gets error -32700.
- **2026-11-26, the tools run the real kit.** `measure_fairness` and `simulate_crowd` call the real aggregator instead of a copy of its rules, so if someone breaks fairness in `kit/shared/aggregate.js` the tool reports it. `validate_app_manifest` takes its allowed input kinds and phone modes from `protocol.js` and `ui.js`, so it cannot drift from the kit. Both existing apps ship a manifest that the tool accepts, which the tests check.
- **2026-11-26, hooks.** Two hooks were added: one validates an app manifest with the MCP tool whenever it is saved, the other asks, whenever a requirements file changes, which test covers each changed requirement.

_(Pit Stops 5 and 6)_

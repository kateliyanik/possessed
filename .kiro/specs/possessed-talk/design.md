# Design: Possessed Talk

## Overview

```
apps/possessed-talk/public/
  index.html    presenter screen: slide, results, ghosts, candles, QR, question panel
  talk.css
  talk.js       screen controller: deck, slides, rendering, PossessionKit screen SDK
  logic.js      pure logic: deck validation, results, ghost limiter, question queue
  decks/demo.json   built-in demo deck
kit/shared/tilt-choice.js   pure: tilt direction -> option index (shared with Spirit Board later)
```

Phones use the generic kit phone page. The screen sets controls with the kit `ui` state, one mode per slide:

| Slide | Phone `ui` | Phone sends |
|---|---|---|
| `slide` | `tap`, prompt "Send a ghost" | `tap` inputs (ghosts) |
| `poll` | `choice`, options, round = slide number | `choice` inputs |
| `scale` | `choice`, five labelled levels, round = slide number | `choice` inputs |
| `ask` | `ask`, prompt | `ask` inputs (new kind) |

## Key decisions

| Decision | Choice | Reason |
|---|---|---|
| Tilt voting | Tilt only **highlights** an option; **holding** it 0.8 s casts a vote with the existing `choice` input | The room's tilt is a stream that goes stale when someone stops moving or lifts a finger. A latched `choice` vote is not stale-prone, is already one-vote-per-phone and order-independent in the aggregator, and needs no change to the server or aggregator. |
| Tilt layout | 2–4 options map to the compass directions (up, right, down, left); 5–8 options and the scale are touch only | Four directions are easy to tell apart on a phone held in the hand. More options would be guesswork. Touch is always available, so no rule is broken. |
| Questions | New input kind `ask` with a cleaned `text` field | Text must cross the trust boundary. It goes through `parseClientMessage` like everything else: tests first, then use. |
| Shared text cleaning | Move `cleanText` from `kit/shared/ui.js` into `kit/shared/text.js`; both `ui.js` and `protocol.js` use it | `ui.js` already imports `LIMITS` from `protocol.js`, so `protocol.js` cannot import `ui.js` without a cycle. |
| Ghost fairness | The screen keeps a per-phone cooldown of 400 ms and a cap of 40 ghosts | Messages above the cooldown are dropped, so a phone gains nothing by sending more. The server rate limit stays in place underneath. |
| Question fairness | Per phone: at most 3 waiting, one new per 10 s; duplicates merge with a count | Stops one phone filling the queue. A duplicate count shows what the room wants asked. |
| Anonymity | The screen keeps the phone id only inside `logic.js` for limits. Rendering functions never receive it. | A leak is then a type error in the data passed to the renderer, not a styling choice. |
| Deck source | JSON in `decks/`, chosen by `?deck=name` matching `^[a-z0-9-]+$` | No build step, no upload, and no way to point the page at another origin. |
| Slide memory | Current slide index in `sessionStorage` | A reload mid-talk returns to the same slide. |

## Tilt selection (kit/shared/tilt-choice.js)

```
tiltChoice(x, y, n, threshold = 0.45) -> option index, or -1 for none
  -1 when hypot(x, y) < threshold, or n is not 2, 3 or 4
  the largest axis picks the direction: up, right, down or left
  n = 2: left = 0, right = 1          (up and down give -1)
  n = 3: up = 0, right = 1, left = 2  (down gives -1)
  n = 4: up = 0, right = 1, down = 2, left = 3
```

The phone page keeps a hold timer: the highlighted option must stay the same for 0.8 s, then the phone sends one `choice` input and shows "Your vote: B". The same option does not re-send; changing the tilt to another option and holding again moves the vote.

## Results (logic.js)

- `pollResults(tally, online)`: counts per option, total, the leader (none on a tie) and "answered of online". Uses the kit's `tally(round, optionCount)`.
- `scaleResults(counts)`: counts per level, total and mean (null when no votes).
- `createGhostLimiter({ cooldownMs, maxLive })`: `accept(playerId, now)` returns true at most once per cooldown per phone; `live` is capped.
- `createQuestionQueue({ maxPerPhone, minGapMs })`: `submit(playerId, text, now)`, `approve(id)`, `reject(id)`, `clear()`, `list()` returning `{ id, text, count }` with no player id.

## Phases and the screen

Presenter controls: `←`/`→`/`Space` change slides, `Q` opens the question panel, `A` approves the first question, `R` rejects it. Buttons repeat all of these.

A poll slide shows the question, the options placed at their compass positions, bars that grow with votes and "N of M have answered". A scale slide shows five levels in a row. A slide shows its text with ghosts floating over it. The approved question appears as a large overlay.

The screen broadcasts the phone controls on slide change and in `onRoom` (kit steering rule).

## Testing

- **Property-based** (`test/talk.test.js`): `tiltChoice` always returns -1 or a valid index and is symmetric under rotation of the compass; poll results never exceed the number of voters; a ghost limiter never accepts two ghosts from one phone inside the cooldown; the question queue never holds more than 3 per phone, never exposes a phone id, and merges identical text; deck validation never throws and rejects every unknown kind.
- **Protocol** (`test/protocol.test.js`, `test/ask.test.js`): `ask` messages: over-long text is cut, control and bidi characters are removed, an empty or non-string text is rejected, `parseClientMessage` never throws on random input, and a screen may not send `ask`. Server integration over real sockets: the screen receives a phone's question and no one else does.
- **Browser** (`test/browser/possessed-talk.mjs`): a phone joins; poll vote by tap and by held tilt; the vote moves when the phone votes again; a ghost appears; a question reaches the panel without a phone id, is approved and shown; a reload keeps the slide.
- **Real room** (human): at least 5 people, one real poll, ghosts and a question.

## Decisions (made 26 Nov 2026)
1. **Scale tilt:** touch only. Five tilt levels would be hard to tell apart on real phones.
2. **Ghost kinds:** three kinds (cheer, laugh, scared), chosen with buttons on the phone. The `tap` input gains an optional integer `k` (0 to 2). An out-of-range `k` is rejected, not clamped, so a wrong value cannot become a different ghost. The `tap` ui mode keeps up to three button labels in `options`. The screen shows the room's mood as the mix of ghost kinds. The 400 ms per-phone cooldown applies to all kinds together.
3. **Sound:** short, original, generated sounds on an approved question, and once per poll or scale slide when its first vote arrives (the "reveal"). Audio starts on the speaker's first key or click (browser rule). Quiet by default level, and the `M` key mutes them. Reuse the approach in `apps/spirit-board/public/sound.js`; no audio files.
4. **Speaker remote:** keyboard on the screen laptop only. A phone remote would be a new host role and a new trust boundary.

5. **Shake sends a ghost (Req 4.4):** on a ghost slide, a phone with motion access sends one scared ghost (`k = 2`) when shaken, at most once per 600 ms. Phones without motion use the buttons.

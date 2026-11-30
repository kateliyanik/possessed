# Protocol quick reference

Source of truth: `kit/shared/protocol.js` (messages), `kit/shared/ui.js` (phone controls), `kit/shared/aggregate.js` (fair aggregation).

## Limits
- Message at most 2048 bytes; app state at most 1900 bytes. Binary and malformed JSON are rejected.
- Per connection: 60 messages per second, burst 90. Screens: 40 state messages per second.
- At most 200 phones per room. Room codes are 4 letters from `ABCDEFGHJKLMNPQRSTUVWXYZ` (no I or O).

## Who may send what
- Screen: `hello`, `state`, `ping`.
- Phone: `hello`, `input`, `stats`, `ping`.

## Input kinds (phone to screen)
Every input has `kind` and an increasing integer `seq`. The server adds the connection epoch `e` and the sender `id` when relaying.

| kind | fields | notes |
|---|---|---|
| `tilt` | `x`, `y` in -1..1 | clamped. Stale after 1.5 s without a new one |
| `shake` | `v` in 0..1 | clamped |
| `tap` | optional `k` integer 0..2 | `k` is a ghost kind in Possessed Talk. Out of range is rejected, not clamped |
| `choice` | `o` option index (0 to 7), `r` round | rejected when out of range. Latest choice per phone and round counts |
| `ask` | `text` | cleaned, at most 120 characters. An event, not state |

A new kind must be added to `parseInput` first, with tests.

## Phone controls: the `ui` object
The screen puts `{ ui: { mode, prompt, options, round } }` in its broadcast state.
- `mode`: `tilt`, `choice`, `tap`, `shake`, `ask` or `wait`.
- `prompt`: text, cleaned and cut to 140 characters.
- `options`: for `choice` (1 to 8 labels, an empty list becomes `wait`) and for `tap` (up to 3 ghost labels).
- `round`: integer. Votes carry the round, so votes from other questions are ignored.

## Screen SDK (`/kit/client/screen-sdk.js`)
`createScreen({ onRoom, onPlayers, onStatus, onInput })` returns `broadcast(data, { force })`, `tilt()`, `coherence()`, `influence()`, `shake(participants)`, `taps(windowMs)`, `tally(round, optionCount)`, `players()`, `online()` (a list), `qrUrl(app)`.

## Phone SDK (`/kit/client/phone-sdk.js`)
`createPhone({ room, onState, onStatus, onScreen })` returns `tilt(x, y)`, `release()`, `tap(k)`, `shake(v)`, `choice(o, r)`, `ask(text)`, `stats()`.

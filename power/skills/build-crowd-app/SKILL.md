---
name: build-crowd-app
description: Build a new app on PossessionKit, where a room of phones steers one shared screen. Use when asked to add a crowd, audience or room interaction (tilt, shake, tap, vote, typed question) to a shared screen, or to scaffold a new folder under apps/.
---

# Build a crowd app on PossessionKit

PossessionKit is a small kit: a room server, a validated message protocol, fair aggregation, and phone and screen SDKs. An app is a screen page that decides what phones show and what the crowd's input means. Follow these steps in order. Do not skip the spec or the manifest check.

Read these first (they are short):
- `references/architecture-rules.md` for the rules that must not break.
- `references/protocol.md` for message kinds, limits and the `ui` object.
- `references/reference-apps.md` for the two finished apps to copy from.

## Step 1: Write the spec before any code

Create `.kiro/specs/<app-name>/` with `requirements.md` (numbered requirements in "THE app SHALL" form), `design.md` and `tasks.md`. For each input the app uses, write the fairness requirement: one phone has one vote, and sending more messages or reconnecting gives no extra influence. Say what the touch alternative is for every motion control.

## Step 2: Write and validate the manifest

Write `apps/<app-name>/manifest.json` using `references/manifest-format.md`. Then call the MCP tool `validate_app_manifest` with the manifest as `manifest`. Fix every error it returns before writing code. Warnings are advice.

If the app needs a message kind that does not exist, stop. Add it to `parseClientMessage` in `kit/shared/protocol.js` first, with unit tests and a property test in `test/protocol.test.js`. Never read a message anywhere else.

## Step 3: Put the logic in a pure module

Create `apps/<app-name>/public/logic.js` with no DOM and no Node APIs, and test it with fast-check property tests in `test/<app-name>.test.js`. Examples to follow: `apps/spirit-board/public/spirit.js` and `apps/possessed-talk/public/logic.js`. Test the properties that matter: results never exceed their bounds, one phone never counts twice, limits hold for any input.

## Step 4: Build the screen page

Create `apps/<app-name>/public/index.html`, a CSS file and a screen script. The script:
1. imports `createScreen` from `/kit/client/screen-sdk.js`;
2. broadcasts the current `ui` in `onRoom`, and again whenever the app state changes (a screen reload must not leave phones on stale controls);
3. reads crowd input from the SDK (`tilt()`, `shake()`, `taps()`, `tally()`) or from `onInput`;
4. renders every string that came from a phone with `textContent`;
5. shows real system state (who is connected, balance of influence, reconnects), not decoration, for example one candle per phone.

Do not add a build step or a runtime dependency. Do not edit anything under `kit/` except through the protocol-first rule above.

## Step 5: Check fairness and the crowd

- Call `measure_fairness` and confirm every check passes.
- Call `simulate_crowd` with scenarios `agree`, `split`, `noise` and `spam`, and check the result matches what the app should do (for example, `split` should give a tilt near zero).
- Run `npm test`.
- Write a browser test modelled on `test/browser/possessed-talk.mjs` and run it. Use at least two simulated phones, one touch and one tilt.

## Step 6: Finish

Tick the tasks in `tasks.md`. Note any bug the property tests caught in `docs/kiro-usage-log.md`. Never use the trademarked board name; say "spirit board".

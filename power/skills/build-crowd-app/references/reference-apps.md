# Reference apps

Copy structure and habits from these two finished apps.

## Spirit Board (`apps/spirit-board/`)
The room's combined tilt moves one planchette across an original spirit board. Good example of: continuous tilt input, pure physics and dwell logic with property tests (`spirit.js`), phases (practice, séance, reveal), one candle per phone, generated sound (`sound.js`), URL tuning parameters.

## Possessed Talk (`apps/possessed-talk/`)
An audience steers a talk. Good example of: choices and rounds (poll and scale), held-tilt voting, ghost reactions with a per-phone cooldown, an anonymous question queue with approval, deck loading with validation, slide memory, and a screen that sets different phone controls per slide.

## Where the tests are
- `test/spirit.test.js`, `test/talk.test.js`: property tests for each app's pure logic.
- `test/browser/spirit-board.mjs`, `test/browser/possessed-talk.mjs`: real pages in headless Chrome, using emulated tilt and touch. Copy the harness at the top of either file.
- `test/protocol.test.js`, `test/aggregate.test.js`, `test/reconnect.test.js`: the kit's own tests.

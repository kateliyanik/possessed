# Requirements: Possessed Talk

## Introduction

Possessed Talk is the second app built on PossessionKit. A speaker presents slides on a shared screen. The audience joins from their phones by QR code, with no install and no account. They vote by tilting, rate their confidence, send anonymous ghost reactions that float over the slide, and ask anonymous questions that the speaker approves before anyone sees them. The quiet people in the room take part too.

Never use the trademarked board name anywhere. All art and sound are original, drawn and generated in code.

## Requirement 1: The deck

**User story:** As a speaker, I want to put my talk on the screen from a simple file, so I can run it without a build step.

1. THE app SHALL load a deck from a JSON file in the app's `decks/` folder and fall back to a built-in demo deck when none is given.
2. A deck SHALL be a list of slides of four kinds: `slide` (title and text), `poll` (question and 2–8 options), `scale` (question and a 5-point scale) and `ask` (a prompt that opens the question box).
3. THE app SHALL reject a deck with an unknown slide kind, too many slides (more than 60), or text longer than its limit, and show a clear message instead of a blank page.
4. WHEN a deck name comes from the URL THE app SHALL accept only letters, digits and hyphens, and load only from `decks/`.
5. ALL deck text SHALL be rendered as plain text.
6. THE speaker SHALL move between slides with the arrow keys, Space and on-screen buttons. Reloading the screen SHALL keep the current slide.

## Requirement 2: Voting on a poll

**User story:** As an audience member, I want to answer by tilting or tapping, so my answer counts the same way whichever I choose.

1. ON a poll slide THE phones SHALL show the options as buttons, and tapping a button SHALL cast that phone's vote.
2. WITH 2–4 options a phone's tilt SHALL also select an option: tilting towards a button highlights it, and holding the tilt for 0.8 seconds casts the vote. Tilting back and forth changes the highlight; only a held tilt votes.
3. EVERY motion control SHALL have a touch alternative: the buttons, and the touch pad where the phone page offers it.
4. ONE phone SHALL have one vote. THE latest vote from a phone SHALL replace its earlier vote; reconnecting or sending more messages SHALL NOT add votes. Votes from other slides SHALL be ignored.
5. THE screen SHALL show live results as bars and how many phones have voted out of how many are connected.
6. WHEN the options tie THE screen SHALL show no leader.

## Requirement 3: Confidence scale

1. ON a scale slide THE phones SHALL offer five levels from "not at all sure" to "completely sure".
2. THE screen SHALL show how many phones chose each level, and the room's average.
3. A phone SHALL be able to change its level, and only its latest level SHALL count.
4. THE scale SHALL follow the same one-phone-one-vote rule and the same tilt and touch alternatives as a poll (Requirement 2).

## Requirement 4: Ghost reactions

1. ON slides without a vote THE phones SHALL offer three "send a ghost" buttons (cheer, laugh, scared): one tap sends one ghost of that kind.
2. WHEN a ghost arrives THE screen SHALL float a ghost over the slide. Ghosts SHALL be anonymous: no name, no phone id on the screen.
3. EACH phone SHALL send at most one visible ghost per 400 ms, so sending faster gives no extra presence. The screen SHALL show at most 40 ghosts at once and drop the oldest first.
4. THE phone SHALL show shake as a touch-friendly alternative: shaking sends a ghost, and tapping fast does the same.
5. THE screen SHALL show a running count of ghosts this slide, the number of phones that sent one, and the mix of ghost kinds as the room's mood.
6. THE screen SHALL play a short generated sound on an approved question and on a poll reveal, and the `M` key SHALL mute it.

## Requirement 5: Anonymous questions with approval

**User story:** As a speaker, I want to see questions before the room does, so nothing off-topic or rude reaches the screen.

1. ON an ask slide, and whenever the speaker opens the question box, THE phones SHALL show a text box of up to 120 characters and a send button.
2. THE question SHALL travel through the kit protocol as a new input kind that is validated and cleaned at the trust boundary, like every other message (see the kit architecture rules).
3. EACH phone SHALL have at most 3 questions waiting, and at most one new question per 10 seconds. THE screen SHALL drop the rest.
4. THE presenter's panel SHALL list waiting questions. The speaker approves, rejects or clears a question; only approved questions appear on the shared screen. The panel SHALL never show who sent a question.
5. THE screen SHALL show an approved question as plain text, large, until the speaker dismisses it or approves the next one.
6. Identical questions from different phones SHALL be shown once in the queue with a count.

## Requirement 6: Phones

1. THE screen SHALL choose the phone controls for each slide through the kit `ui` state: `choice` for poll and scale, `tap` for ghosts, `ask` for questions and `wait` between votes.
2. Phones that join late, and phones after a screen reload, SHALL show the controls for the current slide (kit Requirement 6.3).
3. THE phone SHALL render every prompt and option as plain text with bounded length.
4. THE phone SHALL confirm what it sent ("Your vote: B", "Ghost sent", "Question sent for approval").

## Requirement 7: The design shows real state

1. THE screen SHALL show one candle per connected phone, brighter while that phone is active, and flickering when a phone rejoins (as in Spirit Board).
2. ON a vote slide THE screen SHALL show participation as "N of M have answered".
3. THE screen SHALL show the room code and QR code throughout, small enough not to cover the slide.
4. NOTHING on the screen SHALL identify a person: a phone is a candle or a ghost, never a name.

## Requirement 8: Abuse limits

1. EVERY message from a phone, including questions, SHALL pass `parseClientMessage` and the existing size and rate limits.
2. THE screen SHALL treat any text from a phone as untrusted and render it with `textContent`.
3. A phone SHALL NOT gain influence on any slide by sending more messages or by reconnecting.

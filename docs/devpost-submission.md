# Devpost submission text (copy each block into the form)

Items in **[brackets]** need your input before you paste.

## Name and tagline
**POSSESSED**
A room of phones becomes one controller for a shared screen. No app, no account.

## Category and bonus prizes
- **Category:** Skeleton Crew. The skeleton is PossessionKit (`kit/`); the two distinct applications are `apps/spirit-board/` and `apps/possessed-talk/`, in separate folders.
- **Bonus prizes to tick (only the ones that are true):**
  - Bonus Blog Prize: **[blog URL, must say it is written for the Kiroween 2026 hackathon]**
  - Social Blitz: tick it. Post: https://x.com/kateliyanik/status/2128107540626239872 (on X, starts with #KiroweenHackathon26, posted 2 Dec 2026)
  - Best Kiro Crew App: tick it. Repository: https://github.com/kateliyanik/possessed-poltergeist (public, MIT, created 30 Nov 2026). Description for the form is in the section "Kiro Crew app" below.
  - Ghost of Kiroween Past: only if you registered for Kiroween 2025.
  - Startup and Student prizes: only if they apply to you.

## Links
- Live app: **https://d3ffw8vtppnzj9.cloudfront.net/**
- Code: https://github.com/kateliyanik/possessed (public, MIT licence, `.kiro/` included)
- Demo video (YouTube, public, under 3 minutes): **[URL]**

## Short description (about 200 characters)
PossessionKit turns a room of phones into one fair, collective controller for a shared screen. Two apps on it: a spirit board the whole room moves together, and a talk the audience steers.

## Project description

### What it does
People scan a QR code. There is no install and no account. Their phones' tilt, taps, votes and typed questions are combined, fairly, to steer one shared screen.

PossessionKit is the skeleton: a room server, a validated message protocol, fair aggregation, and phone and screen SDKs. Two very different apps are built on it.

- **Spirit Board.** The room's combined tilt moves one planchette across an original spirit board. It only spells a word when people pull the same way, and an agreement meter and one candle per phone show what the room is doing.
- **Possessed Talk.** An audience steers a presentation. Tilt toward an answer and hold to vote, or tap. Rate confidence on a five-level scale. Send ghost reactions (cheer, laugh, scared) that float over the slide, and shake a phone to send one. Type anonymous questions that the speaker approves before anyone sees them.

### Fair by construction
One phone has one vote. Sending more messages, or reconnecting, gives no extra influence. The result is exactly the same whatever order phones join in. Every motion control also works by touch. Nothing on the screen names a person: a phone is a candle, never a name.

### How we built it with Kiro
Spec first: three specs with 21 requirements drove the design. Four steering files kept every change inside the product and architecture rules. Six hooks checked those rules whenever a file was saved. More than 50 property-based tests covered the fairness rules and found two real bugs that example tests had missed. A custom MCP server and a Kiro power let Kiro validate a new app's manifest, simulate a crowd and measure fairness, so a third app can be added from a spec. Details are in the Kiro write-up (`docs/kiro-writeup.md`).

### Challenges
- **Fairness with reconnecting phones.** A property test found that a phone that reopened an older tab silently lost its vote. We fixed it with per-connection epochs and wrote the reason into the spec.
- **Tilt on iPhones** works only over HTTPS and after a tap, so the start screen asks for motion permission and every control has a touch alternative.
- **A phone held still** sends no sensor readings, which broke a held-tilt vote until the hold also advanced on a timer.

### Accomplishments
- A real-phone test on an iPhone and an Android phone passed before either app was built.
- 137 unit, property and integration tests and four headless-browser suites, no extra test dependency.
- A "Try it on this computer" page that opens a screen and virtual phones side by side, so a judge can test alone.
- All art and sound are original: drawn in code, with sound generated in the browser. No images, fonts or audio files.

### What we learned
Writing "one phone, one vote" as a requirement first changed the design before any code existed. Property tests found bugs that came from real-world behaviour (rescanning a QR code, a phone held still) that no example test had listed.

### What's next
More apps on the same skeleton: a tug of war for shake, a shared canvas, a crowd-controlled game. The power is built to make each one a spec and a manifest check away.

## Kiro Crew app: Poltergeist (for the Best Kiro Crew App prize)
Repository: https://github.com/kateliyanik/possessed-poltergeist

Poltergeist is a Kiro Crew app that haunts a PossessionKit server every night. It connects one simulated screen and dozens of simulated phones to the real deployed server, makes them join, steer, flood, reconnect and misbehave, and a Crew agent tells you each morning whether anything got worse.

Why it is useful: PossessionKit's promise is fairness (one phone, one vote, and no phone can drown the room). Those promises break quietly, for example when a proxy drops WebSocket upgrades, a refactor loosens a rate limit, or a deploy makes the join link say http. Poltergeist checks them every night against the deployed server, the way a crowd would, with ten named checks: health, join link, joins, relay delivery and latency, flood rate limit, flood isolation, reconnect, hostile input and cleanup.

How it uses the Crew App Kit: a backend process runs and stores the hauntings, a dashboard page shows the verdict, latency, loss and every check with its numbers, a skill (the haunting playbook) maps each failure to the likely cause and the PossessionKit file to look at, an agent reads the latest and previous reports and explains only what changed, and a cron job delivers that report every morning. The probe has its own small WebSocket client and uses only the Python standard library.

Technical notes: it measures latency by timing each input from the phone to the screen, so the numbers are end to end. It found a real bug in its own input check during testing (an address such as `javascript:alert(1)` was accepted as a target); the target is now limited to a plain host name with an optional port. Verified: 16 tests, a run against a local server and against the deployed AWS server (all ten checks passed), and the app installs cleanly into a running Kiro Crew gateway.

## Built with
JavaScript (ES modules, no build step), Node.js, WebSockets (`ws`), `qrcode`, Web Audio, SVG, fast-check, Kiro (specs, steering, hooks, MCP, powers) and Kiro Crew (App Kit), AWS (EC2, CloudFront, CloudFormation), Python (standard library) for the Crew app.

## Disclosure of pre-existing work
Everything in the repository was written during the Submission Period (the first commit is 26 November 2026). The only third-party code is the runtime packages `ws` and `qrcode` and the test library `fast-check`, all open source. See `docs/third-party.md`.

## Testing instructions for judges
Paste the contents of `docs/judge-instructions.md`.

## Images to upload (from `docs/screenshots/`)
Landing page, Spirit Board with candles, Possessed Talk poll, Possessed Talk ghosts, the try-it page, and for the Crew prize `crew-dashboard.png` (the Poltergeist page running inside Kiro Crew).

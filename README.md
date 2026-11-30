# POSSESSED

**A room of phones becomes one collective controller for a shared screen.**

People scan a QR code. There is no app and no account. Each phone's tilt (or a finger on a touch pad) is combined fairly, one phone one vote, and the whole room moves one thing together.

Built for Kiroween 2026 (Skeleton Crew) with Kiro.

**Skeleton Crew entry.** The skeleton is PossessionKit (`kit/`). The two distinct applications are in separate folders: [`apps/spirit-board/`](apps/spirit-board/) and [`apps/possessed-talk/`](apps/possessed-talk/).

| For judges | |
|---|---|
| **Live app** (no login) | https://d3ffw8vtppnzj9.cloudfront.net/ |
| How to test it (one minute, no login) | [docs/judge-instructions.md](docs/judge-instructions.md) |
| How Kiro was used | [docs/kiro-writeup.md](docs/kiro-writeup.md), with the raw notes in [docs/kiro-usage-log.md](docs/kiro-usage-log.md) |
| Kiro specs, steering and hooks | [`.kiro/`](.kiro/) |
| Kiro power and MCP server | [`power/`](power/) |
| Kiro Crew app (own repository) | [Poltergeist](https://github.com/kateliyanik/possessed-poltergeist) |
| Third-party code and assets | [docs/third-party.md](docs/third-party.md) |
| Screenshots | [docs/screenshots/](docs/screenshots/) |

## Repository layout

| Path | What it is |
|---|---|
| `kit/` | **PossessionKit**, the skeleton: room server, protocol, fair aggregation, phone and screen SDKs |
| `apps/spirit-board/` | App 1: the room moves one planchette across a spirit board |
| `apps/possessed-talk/` | App 2: an audience steers a presentation |
| `docs/deploy.md`, `Dockerfile` | How to host it (one instance, HTTPS, WebSockets) |
| `power/` | The **PossessionKit Kiro power**: manifest, a generator skill, and a dependency-free MCP server with tools to validate an app manifest, simulate a crowd and measure fairness |
| `.kiro/` | Specs, steering and hooks used to build this with Kiro |
| `test/` | Property-based, integration and load tests |

## Run it

Requires Node.js 20 or newer.

```bash
npm install
npm start          # http://localhost:8787
npm test           # property-based, integration and load tests
npm run test:browser   # real pages in headless Chrome (needs Chrome installed)
npm run test:browser:spirit && npm run test:browser:talk && npm run test:browser:landing
```

Open `http://localhost:8787/` for the landing page. **Try it on this computer** (`/try/`) opens a screen and virtual phones side by side, so you can test either app alone. The feasibility test is at `/demo/`.

Phones only share tilt over **HTTPS**. To test with real phones, expose the server with any HTTPS tunnel, for example:

```bash
cloudflared tunnel --url http://localhost:8787
```

Open the `https://…` address it prints, go to `/demo/`, and scan the QR code. Phones without motion sensors, or people who prefer not to tilt, can use the touch pad.

No phones nearby? Open the join link in a second browser tab and use the touch pad, or run the crowd simulator:

```bash
npm run sim -- --room ABCD --phones 50
```

## How fairness works

- Only each phone's latest input counts, so sending faster gives no extra influence.
- Inputs carry increasing sequence numbers; replays and out-of-order messages are ignored.
- Phones that go quiet drop out after 1.5 seconds; phones that disconnect drop out at once.
- A phone that reconnects, or switches back to an older tab, keeps exactly one vote.
- Multiple-choice votes count once per phone, per question.
- The combined result is exactly the same whatever order phones join in.

These rules are checked with property-based tests in `test/aggregate.test.js` and `test/reconnect.test.js`. The reconnect test runs random sequences of tabs opening, dropping and reconnecting over real sockets. It found a real bug during development; see `docs/kiro-usage-log.md`.

## Phone controls

The screen picks what every phone shows, by putting a `ui` object in the state it broadcasts:

```js
screen.broadcast({ ui: { mode: 'choice', prompt: 'Pick one', options: ['Yes', 'No'], round: 1 } });
```

Modes: `tilt`, `choice`, `tap`, `shake`, `ask`, `wait`. Every motion control has a touch alternative: drag a pad instead of tilting, tap fast instead of shaking.

## License

MIT. See [LICENSE](LICENSE).

# How Kiro was used: POSSESSED (Skeleton Crew)

POSSESSED is PossessionKit, a small template that turns a room of phones into one controller for a shared screen, plus two apps built on it (`apps/spirit-board/` and `apps/possessed-talk/`). Everything below is taken from the repository and from `docs/kiro-usage-log.md`, which was written as the work happened.

> **Check before pasting into Devpost** (facts only the builder knows):
> - Which Kiro apps were used. This draft says Kiro IDE was used for the whole build and that the CLI, Web and Crew were not used for building. Change it if that is wrong.
> - Poltergeist (the Kiro Crew app) is built, enabled in your Crew and has run a haunting from the dashboard (your screenshot). The morning-report agent (08:30) has not been seen yet; check it tomorrow and adjust the Crew wording if it misbehaves.
> - Whether the PossessionKit power imported cleanly in Kiro's Powers panel. This draft says it was built and tested outside Kiro; update it with the real result.

## At a glance

| Kiro feature | What we did | Where to look |
|---|---|---|
| Kiro IDE | Built the whole project in the IDE, one session per "pit stop" (a saved checkpoint), resumed across days from a file the steering makes Kiro read first | `PIT-STOPS.md`, `.kiro/steering/pit-stops.md` |
| Spec-driven development | Three specs, 21 requirements and 79 completed tasks. Every app started as a spec | `.kiro/specs/` |
| Steering | Four steering files: product rules, architecture rules, and the pit-stop workflow | `.kiro/steering/` |
| Agent hooks | Six hooks that check the rules when a file is saved | `.kiro/hooks/` |
| Property-based testing | More than 50 property tests with fast-check. They found two real bugs that example tests missed | `test/*.test.js` |
| MCP | A custom MCP server with three tools that run the real kit | `power/mcp/` |
| Powers | A PossessionKit power: manifest, a generator skill, four references and the MCP server | `power/` |
| Kiro Crew | Built a Crew app, Poltergeist: a backend, a dashboard page, an agent, a skill and a nightly cron that haunt a deployed PossessionKit server. Scaffolded with `kirocrew app init`, installed into a running gateway | https://github.com/kateliyanik/possessed-poltergeist |
| Custom agents | One Crew agent (`poltergeist`) inside that app; none for the main build | `agents/poltergeist.json` in the Crew app repo |

## Spec-driven development

Each of the three pieces started as `requirements.md` (numbered "THE system SHALL" statements), then `design.md`, then `tasks.md`, and tasks were ticked as they were finished.

What the specs changed in practice:
- **Requirement 3.8** ("a player who sends more messages, or reconnects, shall not gain more influence") forced the main design decision before any code: only each phone's latest input counts. The obvious design, averaging every message, would let one phone outvote the room by sending faster.
- **Requirement 3.7** asked for results that are exactly independent of arrival order. Floating-point addition is not associative, so the design sums in sorted phone-id order. That is what let the property test use exact equality.
- **Requirement 3.9 was added after a bug**, not before. The spec was updated first and the code second, so the spec records why the rule exists.
- **Possessed Talk's design chose a latched vote over a live tilt stream** for tilt voting. A stream goes stale when someone stops moving. A latched `choice` vote reuses the existing one-phone-one-vote code and needed no server change. This was decided in `design.md` before any page was built.

Compared with vibe coding: the specs gave Kiro a checkable target. The same requirement text became the test names, the hook prompts and the manifest rules, so a change that broke a requirement was found by something other than a reviewer reading the diff.

## Steering

- `product.md`: product rules that apply to every change: no trademarked board name, a touch alternative for every motion control, one phone one vote, and a design that shows real state instead of decorating.
- `architecture.md`: layout, protocol and trust-boundary rules. The rule with the most effect was "all client messages go through `parseClientMessage`; add a new message type there first, with tests, then use it." Both new input features (`ask`, and a ghost kind on `tap`) followed it: protocol and tests first, then the page.
- `pit-stops.md` (always on): every session begins by reading `PIT-STOPS.md`, reporting the current pit stop and the next unchecked item. This made the work resumable across days without re-explaining. A manual `pit-stop.md` steering file and a matching hook run the stop procedure: run the tests, tick the checklist, log what to put in this write-up, commit.

## Agent hooks

Six hooks, all in `.kiro/hooks/`:
- `protocol-guard`: when anything in `kit/shared/` is saved, check fairness and trust-boundary rules, check that a new message type has a property test, and run `npm test`.
- `untrusted-text`: when browser code is saved, block rendering phone-supplied text as HTML.
- `no-trademark`: keep the trademarked board name out of the app and all user-facing text.
- `manifest-check`: when an app manifest is saved, call the MCP tool `validate_app_manifest` and `measure_fairness`.
- `spec-to-tests`: when a requirements file changes, name the test that covers each new or changed requirement and run the tests.
- `pit-stop` (manual): the checkpoint procedure above.

A concrete case: when the `ask` input kind was added in `kit/shared/aggregate.js`, `protocol-guard` ran. Its check found that Requirement 3.1 still listed only `tilt`, `tap` and `shake`, although `choice` and `ask` already existed. The requirement was updated to match.

## Property-based testing

We used fast-check on the parts where a missed case would hurt the room: the aggregator, the protocol parser, the planchette physics, the question queue and ghost limiter, the tilt-to-option mapping, and the MCP tools. Requirements enabled for property tests include "one phone one vote", "results are independent of arrival order", "an input never moves a value out of its range" and "text from a phone is always clean and bounded".

Bugs found that example tests had not:
1. **A reconnecting old tab lost its vote.** A model-based test over real sockets (random sequences of tabs opening, dropping and reconnecting) found it and shrank it to a six-step counterexample. The original rule ("ignore any input whose number is not higher than the last") silenced a phone whose page numbered its inputs from a lower starting point. Fixed with a per-connection epoch, written into Requirement 3.9, and checked by a regression test that fails without the fix. The first version of the test was a plain random array and never found the bug in 80 runs; switching to model-based commands did.
2. **`tiltChoice` threw on unusual input.** With arbitrary values, using the option count as an object key called its `toString`, which can throw. It appeared in only some runs because the random seed changes. Fixed by checking the value is an integer first.

Headless-browser checks (`npm run test:browser*`, driven through Chrome's DevTools protocol with no extra dependency) found two more that unit tests could not: a tilt vote that never fired when the phone was held perfectly still, and a participation count that read "0 of 0" because an SDK call returns a list, not a number.

## MCP

A custom MCP server (`power/mcp/server.js`) offers three tools:
- `validate_app_manifest`: checks a new app's manifest against the kit rules (valid input kinds and phone modes, a touch alternative for every motion input, one phone one vote, ui broadcast on room, phone text rendered as text, allowed dependencies, no trademarked name).
- `simulate_crowd`: virtual phones through the real aggregator on a virtual clock, with scenarios agree, split, noise and spam.
- `measure_fairness`: seven fairness checks against the real aggregator.

The tools call the real kit code, so if someone breaks fairness in `kit/shared/aggregate.js` the tool reports it. The server is written by hand over stdio with no new dependency, because the architecture steering allows only `ws` and `qrcode` at runtime. A test starts the real server process and checks that every line on stdout is valid JSON-RPC.

## Kiro powers

The PossessionKit power (`power/`) packages the architecture rules, a generator skill (`build-crowd-app`: spec, manifest check, pure logic with property tests, screen page, fairness check), four reference files and the MCP server, so Kiro can add a third crowd experience from a spec without guessing the protocol. We built a power rather than using third-party ones; no third-party power or integration is part of the build.

## Custom agents, Kiro Crew and the other Kiro apps

The PossessionKit repository was built in Kiro IDE. We did not use Kiro Web to build it.

Kiro Crew was used for a second, separate repository: [Poltergeist](https://github.com/kateliyanik/possessed-poltergeist), a Crew app. Crew's App Kit differs from the IDE in what it lets you ship: not just code but an agent, a skill, a scheduled job, a backend process and a dashboard page, packaged so the same agent that reads the report can also be told what each failure means. Poltergeist's one custom agent reads the latest and the previous nightly report and explains only what got worse. The app was checked by installing it into a running Crew gateway, which validated the manifest; it was then enabled in the Crew dashboard, where it ran a haunting of the deployed server (all ten checks passed; see `docs/screenshots/crew-dashboard.png`).

## Numbers

- 137 unit, property and integration tests, plus four headless-browser suites (28, 30, 71 and 12 checks).
- Three specs, 21 requirements, 79 completed spec tasks.
- All code and art are original; all sound is generated in the browser; runtime dependencies are `ws` and `qrcode` only.

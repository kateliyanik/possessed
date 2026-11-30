# PossessionKit power

A Kiro power that lets Kiro build a new crowd experience on PossessionKit from a spec, without guessing the protocol.

| Part | What it does |
|---|---|
| `plugin.json` | Names the power and lists the keywords that activate it (`crowd`, `audience`, `phones`, `shared screen`, `tilt`, `shake` and so on). |
| `skills/build-crowd-app/` | The generator skill: write a spec, write and validate a manifest, build pure logic with property tests, build the screen, check fairness. `references/` holds the architecture rules, the protocol, the manifest format and the two reference apps. |
| `mcp.json` and `mcp/` | An MCP server over stdio with no dependencies. Tools: `validate_app_manifest`, `simulate_crowd`, `measure_fairness`. |

## Install in Kiro
1. Open the `Kiroween 2026` repository as the workspace (the server runs with `node power/mcp/server.js` from the repository root).
2. Kiro, Powers panel, **Add Custom Power**, **Import power from a folder**, choose `power/`.
3. Say something like "add a tug of war where the room shakes their phones". The power activates on its keywords.

## Try the tools without Kiro
```bash
npm run mcp     # waits for JSON-RPC messages on stdin; press Ctrl+D to stop
```
```bash
printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"measure_fairness","arguments":{}}}' | node power/mcp/server.js
```

## The tools
- **`validate_app_manifest`**: checks `apps/<name>/manifest.json` (format in `skills/build-crowd-app/references/manifest-format.md`). Rejects an unknown input kind or phone mode, a motion control without a touch alternative, an app that does not keep only each phone's latest input, a missing ui broadcast on room, phone text not rendered as text, a runtime dependency other than `ws` and `qrcode`, and the trademarked board name.
- **`simulate_crowd`**: virtual phones through the real aggregator on a virtual clock, scenarios `agree`, `split`, `noise` and `spam`, deterministic for a seed.
- **`measure_fairness`**: seven checks against the real aggregator: flooding gains nothing, replays are ignored, a reconnected tab counts, arrival order does not matter, one phone has one vote, stale input expires, and a leaving phone stops counting.

The tests are in `test/mcp.test.js`, including one that starts the real server and talks to it over stdio.

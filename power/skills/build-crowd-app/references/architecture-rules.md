# Architecture rules

- `kit/shared/`: pure ES modules used by both the server and browsers. No Node or DOM APIs.
- `kit/server/`: the room server (HTTP and WebSocket at `/ws`). It relays and validates; it does not run app logic.
- `kit/client/`: browser SDKs (`socket.js`, `phone-sdk.js`, `screen-sdk.js`, `motion.js`) and the generic phone page.
- `apps/<name>/public/`: each app's static files, served at `/apps/<name>/`. Apps import the kit; the kit never imports an app.

## Protocol
- All client messages go through `parseClientMessage` in `kit/shared/protocol.js`. Add a new message type there first, with tests, then use it.
- The screen is authoritative for app state. Phones send inputs; the screen aggregates and broadcasts `state`.
- Inputs carry a per-phone increasing `seq`; the server adds a per-connection epoch `e`. Aggregation orders by (`e`, `seq`) and keeps only the latest input per player. Never compare `seq` alone: an older tab that reconnects has lower `seq` values.
- The server only relays input from a player's current connection.
- Phone controls are chosen by the screen: put a `ui` object in broadcast state. Phones validate it with `parseUi`.
- Every app must broadcast its current `ui` in its `onRoom` callback.

## Trust boundary
- Treat every WebSocket message and query parameter as untrusted. Validate type, range and size; clamp numbers.
- Render any text that came from a phone with `textContent`, never `innerHTML`.
- Keep the per-connection rate limits and the message size limit.
- Static file serving must stay inside its root folder.

## Dependencies and tests
- Runtime dependencies are limited to `ws` and `qrcode`. Ask before adding any other.
- No front-end build step. Browsers load ES modules directly.
- `npm test` runs `node --test`. Pure logic gets property-based tests with `fast-check`. Server behaviour gets integration tests over real sockets.

## Product rules
- Never use the trademark "Ouija". Say "spirit board".
- All audio and art must be original or properly licensed. No third-party logos.
- Every motion control must have a touch alternative.
- The design must show real system state, not just decorate.
- One phone has one vote. No device may gain influence by sending more messages or reconnecting.

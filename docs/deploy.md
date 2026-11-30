# Deploying PossessionKit

**On AWS:** follow [deploy-aws.md](deploy-aws.md) (one instance behind CloudFront, with a ready CloudFormation template). The notes below apply to any host.

The server is one Node process with no database. It serves the landing page, the apps and the WebSocket at `/ws`. Judges and players only need its HTTPS address.

## Rules for any host
- **One instance only.** Rooms live in memory. Two instances would put a screen and its phones in different rooms.
- **HTTPS is required** for tilt on iPhones. Most hosts give it automatically.
- **WebSockets must be allowed** through the host's proxy (most are by default).
- Set `PORT` if the host tells you to. The server listens on `0.0.0.0`.
- Set `PUBLIC_URL=https://your-address` if the join link and QR code show the wrong host. Behind a proxy that sends `X-Forwarded-Proto` it usually works without.
- Health check: `GET /healthz`.

## With the Dockerfile (any container host)
```bash
docker build -t possessed .
docker run --rm -p 8787:8787 possessed
```
Then open `http://localhost:8787/`. On a host, point it at this repository, choose the Dockerfile, expose port 8787, and keep it at one instance with no scaling.

## Without Docker
```bash
npm ci --omit=dev
PORT=8787 node kit/server/index.js
```

## Check it worked
1. Open the address in a browser: the landing page appears.
2. Click **Try it on this computer**: the screen shows a room code and a virtual phone joins it.
3. Scan the QR code on the screen with a real phone: the phone shows controls, with tilt on iPhone over HTTPS.
4. `GET /healthz` returns `{"ok":true,...}`.

## Before the judging period
The project must stay available free of charge until judging ends (29 Jan 2027). Put the address in the Devpost testing instructions: "Open the address, click Try it on this computer." Rooms are cleared when the server restarts, which is fine because a new room opens on page load.

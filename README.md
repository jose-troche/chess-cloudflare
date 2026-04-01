# Cloud Chess on Cloudflare

A realtime two-player chess app built for Cloudflare's free tier with:

- Cloudflare Worker for HTTP routing and UI delivery
- Durable Objects for one-room-per-game authoritative state
- WebSockets for realtime move sync
- Durable Object storage persistence so the same player URL works across devices
- Private white, black, and spectator URLs per game
- Draw offers, draw acceptance/decline, and resign support
- Automatic cleanup after inactivity or shortly after a finished game

## Architecture

- `src/index.ts`: Worker entrypoint, route handling, and the browser UI shell
- `src/room.ts`: Durable Object game room with persistence, websocket sessions, and cleanup alarms
- `src/chess.ts`: TypeScript chess rules engine and legal move generation
- `src/types.ts`: shared app types

## Local development

```bash
npm install
npm run check
npm test
npm run dev
```

Then open the local Worker URL from Wrangler.

## Deploy

```bash
npm run deploy
```

Before deploying:

1. Log in to Cloudflare with `npx wrangler login`
2. Keep the `GameRoom` Durable Object migration in `wrangler.jsonc`
3. Deploy with `npm run deploy`

## Game flow

1. Start a game from `/`
2. The initiator lands on a setup URL and chooses White or Black
3. The app generates private player URLs for both sides
4. It also generates a spectator URL for read-only access
5. Share the opposing side's URL with the opponent
6. Both players reconnect from any device using their own URL

## Resource cleanup

- Active but idle games expire after 2 days
- Finished games expire after 6 hours

This keeps storage usage small enough for free-tier usage patterns.

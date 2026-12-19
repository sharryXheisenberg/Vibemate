# Vibemate 🎧

**One stranger, one playlist.** Vibemate pairs you with a random person and you build a playlist together in real time. Paste YouTube links, vote songs up or down, press play and chat, with no account or sign-up.

**Live:** https://collaborative-playlist.saurabhstuff.workers.dev

## Features

- Anonymous 1-to-1 matching: no accounts, no email
- Shared playlist: add by YouTube link, remove your own tracks, one vote per person per track
- Songs sorted by score; either person can press Play and the video syncs on both screens
- Live chat with a typing indicator and partner country flag
- Share the whole playlist as a single YouTube link (up to 50 songs)
- Online counter, report and leave, and automatic recovery after a short disconnect
- Rooms and chat are deleted when the session ends

## How it works

1. Everyone waiting joins one **Lobby**, which pairs people in arrival order.
2. Each pair gets a private **Room**, protected by a one-time token, that holds the playlist, votes and chat and keeps both screens in sync.
3. When either person leaves, or after 15 seconds disconnected or 30 minutes idle, the room and its data are deleted.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React, Vite, Tailwind CSS |
| Realtime backend | Cloudflare Workers, Durable Objects (PartyServer), WebSockets |
| Validation | zod |
| Playback | YouTube IFrame Player API |
| Hosting | Cloudflare free tier |

## Run locally

Requires Node.js 22 or later.

```bash
npm ci
npm run dev
```

Open http://localhost:8787 in a normal window and a private window to try both sides.

## Test

Stop `npm run dev` first. The tests start their own servers.

```bash
npm run typecheck
npm test            # features and edge cases
npm run test:extra  # restart, idle expiry, 100-room load
```

## Deploy

```bash
npx wrangler login
npm run deploy
```

To deploy with an API token instead, put `CLOUDFLARE_API_TOKEN=...` in a `.env` file. Never commit it. See [DEPLOY.md](DEPLOY.md) for the launch checklist.

## Project structure

```
src/client/   React UI
src/server/   Lobby and Room Durable Objects
src/shared/   Shared types and validation
test/         Smoke, edge-case and load tests
```

## Privacy and limits

- Chat and playlists are never saved after a room ends. Only anonymous totals are kept.
- Cloudflare and YouTube process visitor data under their own policies.
- Reports are counted but don't ban anyone. Extend the blocklist in `src/server/room.ts` before a public launch.
- The shared playlist link is an unofficial YouTube feature and may change.
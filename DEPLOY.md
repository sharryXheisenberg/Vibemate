# Deploy and launch

## Deploy
1. Create a free Cloudflare account.
2. `npm ci && npx wrangler login && npm run deploy`. Note the workers.dev URL.
3. Optional auto-deploy: create an API token ("Edit Cloudflare Workers" template) and save it as the GitHub secret `CLOUDFLARE_API_TOKEN`.

## Check on the live URL (two real devices)
- [ ] Match, chat, typing indicator
- [ ] Add several real YouTube links; Play on both; try one that blocks embedding
- [ ] Votes, remove, copy playlist links
- [ ] Refresh, then 10 s offline: room survives. 30 s offline: partner sees "Partner left"
- [ ] Leave idle 10+ minutes, then send a message
- [ ] iPhone Safari and Android Chrome layout
- [ ] /health shows 0 rooms after everyone leaves
- [ ] Correct country flag

## Before sharing publicly
- [ ] Extend BLOCKED in src/server/room.ts
- [ ] Decide how abuse reports reach you (today they are only counted)
- [ ] Check Workers and Durable Objects usage in the dashboard weekly

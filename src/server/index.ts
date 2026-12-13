import { routePartykitRequest, getServerByName } from "partyserver";
import type { Env } from "./env";
export { Lobby } from "./lobby";
export { Room } from "./room";

const sameOrigin = (req: Request) => {
  const origin = req.headers.get("Origin");
  if (!origin || new URL(origin).host !== new URL(req.url).host) return new Response("Forbidden", { status: 403 });
};
export default {
  async fetch(req: Request, env: Env) {
    if (new URL(req.url).pathname === "/health") return Response.json(await (await getServerByName(env.Lobby, "main")).health());
    return (await routePartykitRequest(req, env as never, { onBeforeConnect: sameOrigin, onBeforeRequest: () => new Response("Not found", { status: 404 }) }))
      ?? new Response("Not found", { status: 404 });
  },
};

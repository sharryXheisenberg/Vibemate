import {
  Server,
  getServerByName,
  type Connection,
  type ConnectionContext,
} from "partyserver";
import { LobbyIn, parse, type LobbyOut } from "../shared/schemas";
import type { Env } from "./env";

type S = {
  clientId: string;
  tag: string;
  blocked: readonly string[];
  since: number | null;
};
export type RoomStats = {
  long: number;
  tracks: number;
  messages: number;
  ended: "user" | "disconnect" | "idle" | "report";
};
const MAX_ROOMS = 100;
export const sha256 = async (s: string) =>
  [
    ...new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
  ]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

export class Lobby extends Server<Env> {
  static options = { hibernate: true };

  private async rooms() {
    return (await this.ctx.storage.get<number>("rooms")) ?? 0;
  }
  private async presence(gone?: string) {
    const online =
      [...this.getConnections()].filter((c) => c.id !== gone).length +
      2 * (await this.rooms());
    this.broadcast(
      JSON.stringify({ type: "presence", online } satisfies LobbyOut),
      gone ? [gone] : [],
    );
  }
  async health() {
    return { rooms: await this.rooms() };
  }
  async record(r: RoomStats) {
    const t =
      (await this.ctx.storage.get<Record<string, number>>("stats")) ?? {};
    for (const [k, v] of Object.entries({
      total: 1,
      long: r.long,
      tracks: r.tracks,
      messages: r.messages,
      [r.ended]: 1,
    }))
      t[k] = (t[k] ?? 0) + v;
    await this.ctx.storage.put({
      stats: t,
      rooms: Math.max(0, (await this.rooms()) - 1),
    });
    console.log("stats", JSON.stringify(t));
    await this.presence();
  }

  async onConnect(conn: Connection<S>, ctx: ConnectionContext) {
    const q = new URL(ctx.request.url).searchParams;
    const clientId = q.get("clientId")?.slice(0, 64) || conn.id;
    conn.setState({
      clientId,
      tag: (await sha256(clientId)).slice(0, 16),
      blocked: (q.get("blocked") ?? "").split(",").slice(0, 20),
      since: null,
    });
    await this.presence();
  }
  async onClose(conn: Connection) {
    await this.presence(conn.id);
  }

  async onMessage(conn: Connection<S>, raw: string | ArrayBuffer) {
    const msg = parse(LobbyIn, raw);
    if (!msg || !conn.state) return;
    const me = conn.state;
    if (msg.type === "cancel_queue")
      return void conn.setState({ ...me, since: null });
    if (me.since !== null) return;

    // Everything up to the first await is synchronous, so a join, a cancel or another
    // user's join can never slip in half-way. The queue lives on the sockets themselves,
    // so it survives hibernation.
    const partner = [...this.getConnections<S>()]
      .filter(
        (c) =>
          c.id !== conn.id &&
          c.state?.since != null &&
          c.state.clientId !== me.clientId &&
          !me.blocked.includes(c.state.tag) &&
          !c.state.blocked.includes(me.tag),
      )
      .sort((a, b) => a.state!.since! - b.state!.since!)[0];
    const since = Date.now(),
      partnerBefore = partner?.state;
    conn.setState({ ...me, since: partner ? null : since });
    partner?.setState({ ...partner.state!, since: null });

    if ((await this.rooms()) >= MAX_ROOMS) {
      if (partner && partnerBefore) partner.setState(partnerBefore);
      if (conn.state?.since === since || partner)
        conn.setState({ ...conn.state!, since: null });
      return void conn.send(
        JSON.stringify({
          type: "error",
          message: "High traffic. Try again later.",
        } satisfies LobbyOut),
      );
    }
    if (!partner) return;

    partner.setState({ ...partner.state!, since: null });
    await this.ctx.storage.put("rooms", (await this.rooms()) + 1);
    const roomId = crypto.randomUUID();
    const tokens = [crypto.randomUUID(), crypto.randomUUID()];
    const room = await getServerByName(this.env.Room, roomId);
    await room.init(await Promise.all(tokens.map(sha256)));
    [partner, conn].forEach((c, i) =>
      c.send(
        JSON.stringify({
          type: "matched",
          roomId,
          token: tokens[i],
          partnerTag: (i ? partner : conn).state!.tag,
        } satisfies LobbyOut),
      ),
    );
  }
}

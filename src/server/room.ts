import { Server, getServerByName, type Connection, type ConnectionContext } from "partyserver";
import { RoomIn, parse, youtubeId, type Message, type RoomOut } from "../shared/schemas";
import { sha256, type RoomStats } from "./lobby";
import type { Env } from "./env";

const GRACE = 15_000, IDLE = 30 * 60_000;
type Data = { hashes: string[]; messages: Message[]; away: Record<number, number>; last: number;
  created: number; sent: number; added: number; country: string[]; nowPlaying: { youtubeId: string; startedAt: number } | null;
  tracks: { id: string; youtubeId: string; title: string; thumbnail: string; by: number; votes: Record<number, number> }[] };
const LIMITS = { chat_message: [3, 1000], add_track: [5, 60_000], vote: [5, 1000], set_now_playing: [2, 1000], typing: [1, 1500] } as const;
const BLOCKED = ["kys", "free crypto", "t.me/"]; // extend as needed
type S = { user: number; country: string; hits: Partial<Record<keyof typeof LIMITS, readonly number[]>> };

export class Room extends Server<Env> {
  static options = { hibernate: true };
  private load() { return this.ctx.storage.get<Data>("room"); }
  private async save(d: Data) {
    await this.ctx.storage.put("room", d);
    await this.ctx.storage.setAlarm(Math.min(d.last + Number(this.env.IDLE_MS ?? IDLE), ...Object.values(d.away)));
  }
  private out(c: Connection, m: RoomOut) { c.send(JSON.stringify(m)); }
  private members() { return [...this.getConnections<S>()].filter(c => c.state); }
  private others(user: number) { return this.members().filter(c => c.state!.user !== user); }

  async init(hashes: string[]) {
    const now = Date.now();
    // Both start as "away": a user who never arrives ends the room.
    await this.save({ hashes, messages: [], away: { 0: now + GRACE, 1: now + GRACE }, last: now,
      created: now, sent: 0, added: 0, country: [], nowPlaying: null, tracks: [] });
  }
  private sync(c: Connection<S>, d: Data) {
    const u = c.state!.user, score = (v: Record<number, number>) => Object.values(v).reduce((a, b) => a + b, 0);
    this.out(c, { type: "state_sync", you: u, messages: d.messages, nowPlaying: d.nowPlaying, now: Date.now(), partnerCountry: d.country[1 - u] ?? "",
      tracks: d.tracks.map(t => ({ id: t.id, youtubeId: t.youtubeId, title: t.title, thumbnail: t.thumbnail, score: score(t.votes), myVote: t.votes[u] ?? 0, mine: t.by === u }))
        .sort((a, b) => b.score - a.score) });
  }
  private async commit(d: Data) {
    d.last = Date.now();
    await this.save(d);
    for (const c of this.members()) this.sync(c, d);
  }

  async onConnect(conn: Connection<S>, ctx: ConnectionContext) {
    const hash = await sha256(new URL(ctx.request.url).searchParams.get("token") ?? "");
    const d = await this.load();
    const user = d?.hashes.indexOf(hash) ?? -1;
    if (!d || user < 0) return conn.close(4001, "Room not available");
    for (const c of this.members()) if (c.id !== conn.id && c.state!.user === user) c.close(4002, "Replaced");
    const country = String(ctx.request.cf?.country ?? "");
    conn.setState({ user, country, hits: {} });
    d.country[user] = country;
    delete d.away[user];
    await this.save(d);
    for (const c of this.members()) this.sync(c, d);
    for (const c of this.others(user)) this.out(c, { type: "partner_status", status: "back" });
    if (d.away[1 - user]) this.out(conn, { type: "partner_status", status: "away" });
  }

  async onMessage(conn: Connection<S>, raw: string | ArrayBuffer) {
    const msg = parse(RoomIn, raw), me = conn.state;
    if (!me) return;
    if (!msg) return this.out(conn, { type: "error", message: "That message could not be sent." });
    if (msg.type === "next" || msg.type === "leave") return this.end(me.user, "user");
    if (msg.type === "report") return this.end(me.user, "report");
    const fail = (message: string) => this.out(conn, { type: "error", message });
    if (msg.type !== "remove_track") {
      const [max, window] = LIMITS[msg.type], now = Date.now();
      const hits = (me.hits[msg.type] ?? []).filter(t => now - t < window);
      if (hits.length >= max) return msg.type === "typing" ? undefined : fail("Slow down a little.");
      conn.setState({ ...me, hits: { ...me.hits, [msg.type]: [...hits, now] } });
    }
    if (msg.type === "typing") return void this.others(me.user).forEach(c => this.out(c, { type: "typing" }));

    let meta: { youtubeId: string; title: string; thumbnail: string } | undefined;
    if (msg.type === "add_track") {
      const id = youtubeId(msg.url);
      if (!id) return fail("Paste a valid YouTube video URL.");
      const api = this.env.OEMBED_URL ?? "https://www.youtube.com/oembed";
      const res = await fetch(`${api}?format=json&url=${encodeURIComponent("https://www.youtube.com/watch?v=" + id)}`).catch(() => null);
      if (!res?.ok) return fail("That video is private, unavailable or can't be embedded.");
      const info = await res.json<{ title: string; thumbnail_url: string }>();
      meta = { youtubeId: id, title: info.title, thumbnail: info.thumbnail_url };
    }
    // Load after the network call: the room may have changed or ended while waiting.
    const d = await this.load();
    if (!d) return;
    if (msg.type === "chat_message") {
      if (BLOCKED.some(w => msg.text.toLowerCase().includes(w))) return fail("That message isn't allowed.");
      d.messages = [...d.messages, { id: crypto.randomUUID(), from: me.user, text: msg.text, ts: Date.now() }].slice(-50);
      d.sent++;
    } else if (msg.type === "add_track") {
      if (d.tracks.some(t => t.youtubeId === meta!.youtubeId)) return fail("Already in playlist.");
      if (d.tracks.length >= 50) return fail("The playlist is full.");
      d.tracks.push({ id: crypto.randomUUID(), ...meta!, by: me.user, votes: {} });
      d.added++;
    } else {
      const t = d.tracks.find(x => x.id === msg.id);
      if (!t) return;
      if (msg.type === "vote") t.votes[me.user] = msg.value;
      else if (msg.type === "set_now_playing") d.nowPlaying = { youtubeId: t.youtubeId, startedAt: Date.now() };
      else if (t.by !== me.user) return fail("You can only remove your own tracks.");
      else {
        d.tracks = d.tracks.filter(x => x !== t);
        if (d.nowPlaying?.youtubeId === t.youtubeId) d.nowPlaying = null;
      }
    }
    await this.commit(d);
  }

  async onClose(conn: Connection<S>) {
    const me = conn.state, d = await this.load();
    if (!me || !d) return;
    if (this.members().some(c => c.id !== conn.id && c.state!.user === me.user)) return;
    d.away[me.user] = Date.now() + GRACE;
    await this.save(d);
    for (const c of this.others(me.user)) this.out(c, { type: "partner_status", status: "away" });
  }

  async onAlarm() {
    const d = await this.load();
    if (!d) return;
    const now = Date.now();
    const gone = Object.entries(d.away).find(([, t]) => t <= now);
    if (gone) return this.end(Number(gone[0]), "disconnect");
    if (now - d.last >= Number(this.env.IDLE_MS ?? IDLE)) return this.end(-1, "idle");
    await this.save(d);
  }

  private async end(by: number, ended: RoomStats["ended"]) {
    const d = await this.load();
    if (!d) return;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    for (const c of this.members()) {
      if (c.state!.user !== by) this.out(c, { type: "partner_status", status: "left" });
      c.close(4000, "Room ended");
    }
    const lobby = await getServerByName(this.env.Lobby, "main");
    await lobby.record({ long: Number(Date.now() - d.created > 120_000), tracks: d.added, messages: d.sent, ended });
  }
}

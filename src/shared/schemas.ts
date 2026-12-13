import { z } from "zod";
export const LobbyIn = z.discriminatedUnion("type", [
  z.object({ type: z.literal("join_queue") }),
  z.object({ type: z.literal("cancel_queue") }),
]);
export const RoomIn = z.discriminatedUnion("type", [
  z.object({ type: z.literal("chat_message"), text: z.string().trim().min(1).max(500) }),
  z.object({ type: z.literal("add_track"), url: z.string().max(300) }),
  z.object({ type: z.literal("remove_track"), id: z.string() }),
  z.object({ type: z.literal("vote"), id: z.string(), value: z.union([z.literal(1), z.literal(0), z.literal(-1)]) }),
  z.object({ type: z.literal("set_now_playing"), id: z.string() }),
  z.object({ type: z.literal("typing") }),
  z.object({ type: z.literal("report") }),
  z.object({ type: z.literal("next") }),
  z.object({ type: z.literal("leave") }),
]);
export type Message = { id: string; from: number; text: string; ts: number };
export type LobbyOut =
  | { type: "matched"; roomId: string; token: string; partnerTag: string }
  | { type: "presence"; online: number }
  | { type: "error"; message: string };
export type Track = { id: string; youtubeId: string; title: string; thumbnail: string; score: number; myVote: number; mine: boolean };
export type RoomOut =
  | { type: "state_sync"; you: number; messages: Message[]; tracks: Track[]; nowPlaying: { youtubeId: string; startedAt: number } | null; now: number; partnerCountry: string }
  | { type: "typing" }
  | { type: "partner_status"; status: "away" | "back" | "left" }
  | { type: "error"; message: string };
export function parse<T>(schema: z.ZodType<T>, raw: unknown): T | null {
  if (typeof raw !== "string" || raw.length > 4096) return null;
  try { return schema.parse(JSON.parse(raw)); } catch { return null; }
}
export function youtubeId(input: string) {
  try {
    const u = new URL(input.trim()), host = u.hostname.replace(/^(www|m|music)\./, "");
    const id = host === "youtu.be" ? u.pathname.slice(1) : host !== "youtube.com" ? null
      : u.searchParams.get("v") ?? u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1];
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch { return null; }
}

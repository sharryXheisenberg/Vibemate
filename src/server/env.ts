import type { Lobby } from "./lobby";
import type { Room } from "./room";
export type Env = { Lobby: DurableObjectNamespace<Lobby>; Room: DurableObjectNamespace<Room>; OEMBED_URL?: string; IDLE_MS?: string };

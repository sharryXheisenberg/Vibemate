import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import PartySocket from "partysocket";
import type { LobbyOut, RoomOut } from "../shared/schemas";
import { Player } from "./player";
import "./style.css";

const clientId = (() => {
  try {
    const id = localStorage.getItem("clientId") ?? crypto.randomUUID();
    localStorage.setItem("clientId", id);
    return id;
  } catch { return crypto.randomUUID(); }
})();
type Match = { roomId: string; token: string; partnerTag: string };
type Sync = Extract<RoomOut, { type: "state_sync" }>;
const store = {
  get: <T,>(k: string, d: T): T => { try { return JSON.parse(sessionStorage.getItem(k)!) ?? d; } catch { return d; } },
  set: (k: string, v: unknown) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const flag = (c: string) => /^[A-Z]{2}$/.test(c) ? String.fromCodePoint(...[...c].map(x => 127397 + x.charCodeAt(0))) : "";

const Confetti = () => <div aria-hidden>{["🎵","✨","🎧","💿","🔥","🎶","✨","🎵","💿","🎧","🎶","✨"].map((e, i) =>
  <span key={i} className="confetti" style={{ left: `${i * 8 + 3}%`, animationDelay: `${(i % 4) * 0.15}s` }}>{e}</span>)}</div>;

function Lobby({ waiting, onStart, onMatch, onCancel }: { waiting: boolean; onStart: () => void; onMatch: (m: Match) => void; onCancel: () => void }) {
  const ws = useRef<PartySocket | null>(null);
  const [online, setOnline] = useState<number>();
  const [problem, setProblem] = useState("");
  const want = useRef(waiting);
  want.current = waiting;
  const send = (type: string) => ws.current?.readyState === 1 && ws.current.send(JSON.stringify({ type }));
  useEffect(() => {
    let fails = 0;
    const s = new PartySocket({ host: location.host, party: "lobby", room: "main", query: { clientId, blocked: store.get<string[]>("blocked", []).join(",") } });
    ws.current = s;
    s.onopen = () => { fails = 0; setProblem(""); if (want.current) send("join_queue"); };
    s.onclose = () => { if (++fails >= 3) setProblem("Can't reach the server. It may be busy, so try again later."); };
    s.onmessage = e => {
      const m = JSON.parse(e.data) as LobbyOut;
      if (m.type === "presence") setOnline(m.online);
      else if (m.type === "error") setProblem(m.message);
      else onMatch(m);
    };
    return () => s.close();
  }, []);
  useEffect(() => { send(waiting ? "join_queue" : "cancel_queue"); }, [waiting]);
  return <>
    {online !== undefined && <p className="card px-3 py-1 text-sm font-bold">🟢 {online} online</p>}
    {problem && <p role="alert">{problem}</p>}
    {waiting ? <><div className="vinyl my-4" aria-hidden /><p className="text-2xl font-black">Finding your music twin…</p><button onClick={onCancel}>Cancel</button></> : <>
      <p className="card enter max-w-md p-5 text-center">Chat and share music with a stranger. For ages 18 and over. Be respectful and share nothing personal.</p>
      <p className="text-sm opacity-70">Privacy: chat and playlist are deleted when the room ends. Only anonymous totals are kept. Cloudflare and YouTube process visitor data under their own policies.</p>
      <button className="primary enter text-lg" onClick={onStart}>I’m 18+, start session</button></>}
  </>;
}

function Room({ match, onNext, onLeave }: { match: Match; onNext: () => void; onLeave: () => void }) {
  const ws = useRef<PartySocket | null>(null);
  const [data, setData] = useState<Sync>();
  const [url, setUrl] = useState("");
  const [typing, setTyping] = useState(false);
  const skew = useRef(0), typingTimer = useRef(0), sentTyping = useRef(0);
  const [status, setStatus] = useState("Connecting…");
  const [ended, setEnded] = useState(false);
  const [text, setText] = useState("");
  useEffect(() => {
    const s = new PartySocket({ host: location.host, party: "room", room: match.roomId, query: { token: match.token } });
    ws.current = s;
    s.onmessage = e => {
      const m = JSON.parse(e.data) as RoomOut;
      if (m.type === "state_sync") { skew.current = m.now - Date.now(); setData(m); setStatus(v => (v === "Connecting…" ? "Connected" : v)); }
      else if (m.type === "typing") { setTyping(true); clearTimeout(typingTimer.current); typingTimer.current = window.setTimeout(() => setTyping(false), 2000); }
      else if (m.type === "error") setStatus(m.message);
      else setStatus({ away: "Partner is away…", back: "Connected", left: "Partner left" }[m.status]);
    };
    s.onclose = e => { if (e.code >= 4000) { s.close(); setEnded(true); setStatus(v => (v === "Partner left" ? v : "This room has ended")); } };
    return () => s.close();
  }, [match]);
  const send = (m: object) => ws.current?.send(JSON.stringify(m));
  const [shared, setShared] = useState("");
  const tracks = data?.tracks ?? [], np = data?.nowPlaying;
  const share = async () => {
    const url = "https://www.youtube.com/watch_videos?video_ids=" + tracks.slice(0, 50).map(t => t.youtubeId).join(",");
    try {
      if (navigator.share) await navigator.share({ title: "Our playlist 🎧", url });
      else { await navigator.clipboard.writeText(url); setShared("Link copied ✨"); }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setShared(url);
    }
  };
  const report = () => { store.set("blocked", [...store.get<string[]>("blocked", []), match.partnerTag].slice(-20)); send({ type: "report" }); onLeave(); };
  const small = "px-3 py-1";
  return <>
    <Confetti />
    <p className="card px-4 py-1 font-bold" role="status">{flag(data?.partnerCountry ?? "")} {status}</p>
    <div className="grid w-full gap-4 md:grid-cols-5">
      <section className="flex min-w-0 flex-col gap-2 md:col-span-3">
        {np ? <><p className="font-black">💿 Now playing: {tracks.find(t => t.youtubeId === np.youtubeId)?.title}</p><Player videoId={np.youtubeId} startedAt={np.startedAt} skew={skew.current} /></>
          : <p className="card p-6 text-center font-bold">{tracks.length ? "Press play on a track ▶" : "Drop the first banger 🎶"}</p>}
        <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (url.trim()) send({ type: "add_track", url }); setUrl(""); }}>
          <input aria-label="YouTube URL" placeholder="Paste a YouTube URL" value={url} onChange={e => setUrl(e.target.value)} disabled={ended} />
          <button className="primary" disabled={ended}>Add</button>
        </form>
        <ul className="flex flex-col gap-2">
          {tracks.map(t => <li key={t.id} className="card enter flex flex-wrap items-center gap-2 p-2">
            <img src={t.thumbnail} alt="" className="h-12 w-16 rounded-lg object-cover" />
            <span className="min-w-0 flex-1 break-words">{t.title}</span>
            <button className={small} disabled={ended} onClick={() => send({ type: "set_now_playing", id: t.id })}>Play</button>
            {([1, -1] as const).map(v => <button key={v} className={small + (t.myVote === v ? " on" : "")} disabled={ended} aria-pressed={t.myVote === v}
              aria-label={v === 1 ? "Upvote" : "Downvote"} onClick={() => send({ type: "vote", id: t.id, value: t.myVote === v ? 0 : v })}>{v === 1 ? "🔥" : "👎"}</button>)}
            <b>{t.score}</b>
            {t.mine && <button className={small} disabled={ended} onClick={() => send({ type: "remove_track", id: t.id })}>Remove</button>}
          </li>)}
        </ul>
        {tracks.length > 0 && <button className="primary" onClick={share}>Share playlist 🔗</button>}
        {shared && <p role="status" className="break-all text-sm">{shared}</p>}
      </section>
      <section className="flex min-w-0 flex-col gap-2 md:col-span-2">
        <ul className="card h-80 overflow-y-auto p-4">
          {data?.messages.map(m => <li key={m.id} className={"bubble enter" + (m.from === data.you ? " mine" : "")}><span className="sr-only">{m.from === data.you ? "You" : "Partner"}: </span>{m.text}</li>)}
        </ul>
        <p className="h-5 text-sm">{typing && "Partner is typing…"}</p>
        <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (text.trim()) send({ type: "chat_message", text }); setText(""); }}>
          <input aria-label="Message" maxLength={500} value={text} disabled={ended}
            onChange={e => { setText(e.target.value); if (Date.now() - sentTyping.current > 1500) { sentTyping.current = Date.now(); send({ type: "typing" }); } }} />
          <button disabled={ended}>Send</button>
        </form>
      </section>
    </div>
    <div className="flex flex-wrap gap-2">
      <button onClick={() => { send({ type: "next" }); onNext(); }}>Next partner</button>
      <button onClick={() => { send({ type: "leave" }); onLeave(); }}>Leave</button>
      <button disabled={ended} onClick={report}>Report and leave</button>
    </div>
  </>;
}

function App() {
  const [view, setView] = useState<"home" | "waiting" | Match>(() => store.get("match", "home"));
  useEffect(() => store.set("match", typeof view === "string" ? "home" : view), [view]);
  const home = () => setView("home"), wait = () => setView("waiting");
  return <main className="mx-auto flex max-w-5xl flex-col items-center gap-4 p-4">
    <h1 className="text-4xl sm:text-5xl">Live Collaborative Playlist 🎧</h1>
    {typeof view === "string"
      ? <Lobby waiting={view === "waiting"} onStart={wait} onMatch={setView} onCancel={home} />
      : <Room key={view.roomId} match={view} onNext={wait} onLeave={home} />}
  </main>;
}
const root = createRoot(document.getElementById("root")!);
// One active tab per browser. The lock is held until the tab closes.
if (!navigator.locks) root.render(<App />);
else navigator.locks.request("playlist-tab", { ifAvailable: true }, lock => {
  root.render(lock ? <App /> : <p className="p-6">This app is already open in another tab. Close it, then reload.</p>);
  return lock ? new Promise(() => {}) : undefined;
});

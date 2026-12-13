import { useEffect, useRef, useState } from "react";
declare global { interface Window { YT?: any; onYouTubeIframeAPIReady?: () => void } }
const api = () => new Promise<void>(done => {
  if (window.YT?.Player) return done();
  window.onYouTubeIframeAPIReady = () => done();
  if (!document.getElementById("yt")) document.head.appendChild(Object.assign(document.createElement("script"), { id: "yt", src: "https://www.youtube.com/iframe_api" }));
});
export function Player({ videoId, startedAt, skew }: { videoId: string; startedAt: number; skew: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let player: any, dead = false;
    setFailed(false);
    api().then(() => {
      if (dead || !box.current) return;
      const el = box.current.appendChild(document.createElement("div"));
      player = new window.YT.Player(el, { videoId, width: "100%", height: "100%", host: "https://www.youtube-nocookie.com",
        playerVars: { autoplay: 1, start: Math.max(0, Math.floor((Date.now() + skew - startedAt) / 1000)) },
        events: { onError: () => setFailed(true) } });
    });
    return () => { dead = true; player?.destroy(); };
  }, [videoId, startedAt]);
  return <div className="w-full">
    <div ref={box} className="aspect-video min-h-52 w-full" />
    {failed && <a className="underline" target="_blank" rel="noreferrer" href={`https://youtu.be/${videoId}`}>Can't play here. Open on YouTube</a>}
  </div>;
}

// Matching edge cases, restart persistence, idle expiry, 100-room load and the capacity cap.
import WebSocket from "ws";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";

const origin = "http://localhost:8787", sleep = ms => new Promise(r => setTimeout(r, ms));
let server;
async function start(dir, idle = 1_800_000) {
  server = spawn("npx", ["wrangler", "dev", "--port", "8787", "--persist-to", dir, "--var", `IDLE_MS:${idle}`], { stdio: "ignore", detached: true });
  for (let i = 0; i < 80; i++) { await sleep(500); if ((await fetch(origin + "/health").catch(() => null))?.ok) return; }
  throw new Error("server did not start");
}
const stop = async () => { try { process.kill(-server.pid, "SIGKILL"); } catch {} await sleep(1500); };
function open(path) {
  const ws = new WebSocket("ws://localhost:8787/parties" + path, { origin }), seen = [];
  ws.on("message", d => seen.push(JSON.parse(d)));
  ws.on("error", () => {});
  ws.until = async (f, ms = 8000) => { for (let t = 0; t < ms; t += 5) { const m = seen.find(f); if (m) return m; await sleep(5); } return null; };
  ws.say = m => ws.send(JSON.stringify(m));
  ws.ready = new Promise(r => ws.on("open", r));
  return ws;
}
const user = async id => { const w = open(`/lobby/main?clientId=${id}`); await w.ready; return w; };
const isMatch = m => m.type === "matched", synced = m => m.type === "state_sync";
async function pair(x, y) {
  const a = await user(x), b = await user(y);
  a.say({ type: "join_queue" }); b.say({ type: "join_queue" });
  const m = [await a.until(isMatch), await b.until(isMatch)];
  a.close(); b.close();
  const rooms = m.map(v => open(`/room/${v.roomId}?token=${v.token}`));
  await Promise.all(rooms.map(r => r.until(synced)));
  return { m, rooms };
}

try {
  let dir = mkdtempSync("/tmp/cp-");
  await start(dir);
  const a = await user("a"), b = await user("b"), c = await user("c");
  a.say({ type: "join_queue" }); a.say({ type: "cancel_queue" }); await sleep(200);
  b.say({ type: "join_queue" }); b.say({ type: "join_queue" });
  assert.equal(await b.until(isMatch, 800), null); console.log("ok cancel and duplicate join");
  c.say({ type: "join_queue" }); a.say({ type: "join_queue" });
  assert.ok(await c.until(isMatch)); assert.equal(await a.until(isMatch, 800), null); console.log("ok third user waits");
  [a, b, c].forEach(w => w.close()); await sleep(16_000);

  const p = await pair("r1", "r2");
  p.rooms[0].say({ type: "chat_message", text: "before restart" });
  await p.rooms[1].until(m => m.messages?.length === 1);
  await stop(); await start(dir);
  const again = open(`/room/${p.m[0].roomId}?token=${p.m[0].token}`);
  assert.equal((await again.until(synced))?.messages[0].text, "before restart"); console.log("ok room survives restart");
  await stop();

  dir = mkdtempSync("/tmp/cp-"); await start(dir, 3000);
  const q = await pair("i1", "i2");
  assert.ok(await q.rooms[0].until(m => m.status === "left", 8000)); console.log("ok idle expiry");
  await stop();

  dir = mkdtempSync("/tmp/cp-"); await start(dir);
  const all = [];
  for (let i = 0; i < 100; i++) all.push(await pair(`x${i}`, `y${i}`));
  const times = await Promise.all(all.map(async ({ rooms }) => {
    const t = performance.now(); rooms[0].say({ type: "chat_message", text: "ping" });
    assert.ok(await rooms[1].until(m => m.messages?.length === 1));
    return performance.now() - t;
  }));
  times.sort((x, y) => x - y);
  console.log(`ok 100 rooms, local P95 ${Math.round(times[94])} ms`);
  const e = await user("e"), f = await user("f");
  e.say({ type: "join_queue" });
  assert.ok(await e.until(m => m.type === "error")); console.log("ok capacity cap");
} catch (e) { console.log("FAIL", e.message); process.exitCode = 1; } finally { await stop(); }
process.exit();

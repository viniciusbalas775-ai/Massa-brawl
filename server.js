const http = require("http");
const fs = require("fs");
const path = require("path");
const WebSocket = require("ws");

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const MAX_PLAYERS = 8;
const players = new Map();

const server = http.createServer((req, res) => {
  let pathname = decodeURIComponent((req.url || "/").split("?")[0]);
  if (pathname === "/") pathname = "/index.html";
  const file = path.join(ROOT, pathname);
  if (!file.startsWith(ROOT)) {
    res.writeHead(403); return res.end("Forbidden");
  }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end("Not found"); }
    const ext = path.extname(file);
    const types = { ".html":"text/html; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".css":"text/css; charset=utf-8" };
    res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream" });
    res.end(data);
  });
});

const wss = new WebSocket.Server({ server });
const randColor = () => ["#ff6b6b","#ffd166","#06d6a0","#4cc9f0","#b388ff","#ff8fab","#f4a261","#a3e635"][Math.floor(Math.random()*8)];
const safeSend = (ws, obj) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj)); };
const broadcast = (obj, except) => {
  for (const p of players.values()) if (p.ws !== except) safeSend(p.ws, obj);
};
const publicPlayers = () => [...players.values()].map(({id,name,color,x,y,z,rot,score}) => ({id,name,color,x,y,z,rot,score}));

wss.on("connection", (ws) => {
  if (players.size >= MAX_PLAYERS) { safeSend(ws, {type:"full"}); ws.close(); return; }
  const id = Math.random().toString(36).slice(2, 10);
  const p = { ws, id, name:"Massinha", color:randColor(), x:(Math.random()-.5)*5, y:1.2, z:(Math.random()-.5)*5, rot:0, score:0, lastAction:0 };
  players.set(id, p);
  safeSend(ws, {type:"welcome", id, color:p.color, players:publicPlayers()});
  broadcast({type:"join", player:{id,name:p.name,color:p.color,x:p.x,y:p.y,z:p.z,rot:p.rot,score:p.score}}, ws);

  ws.on("message", raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    const me = players.get(id); if (!me) return;
    if (m.type === "hello") {
      const name = String(m.name || "Massinha").replace(/[<>]/g,"").slice(0,16);
      me.name = name || "Massinha";
      broadcast({type:"rename", id, name:me.name});
    }
    if (m.type === "move") {
      for (const k of ["x","y","z","rot"]) if (Number.isFinite(m[k])) me[k] = Math.max(-100, Math.min(100, m[k]));
      broadcast({type:"move", id, x:me.x,y:me.y,z:me.z,rot:me.rot}, ws);
    }
    if (m.type === "action") {
      const now = Date.now();
      if (now - me.lastAction < 300) return;
      me.lastAction = now;
      let target = null, best = 3.0;
      for (const other of players.values()) {
        if (other.id === id) continue;
        const d = Math.hypot(other.x-me.x, other.z-me.z);
        if (d < best && Math.abs(other.y-me.y) < 2.5) { best=d; target=other; }
      }
      if (m.action === "punch" && target) {
        target.score = target.score;
        safeSend(target.ws, {type:"hit", from:id, power:7});
        safeSend(ws, {type:"bonk"});
        broadcast({type:"score", players:publicPlayers()});
      } else if (m.action === "grab" && target) {
        safeSend(target.ws, {type:"grabbed", by:id});
        safeSend(ws, {type:"grabbedTarget", target:target.id});
      } else if (m.action === "throw") {
        broadcast({type:"throw", from:id, target:m.target || null});
      } else {
        safeSend(ws, {type:"action", action:m.action});
      }
    }
  });

  ws.on("close", () => {
    players.delete(id);
    broadcast({type:"leave", id});
  });
});

setInterval(() => {
  const packet = {type:"count", count:players.size, max:MAX_PLAYERS};
  for (const p of players.values()) safeSend(p.ws, packet);
}, 3000);

server.listen(PORT, () => console.log(`Massa Brawl rodando em http://localhost:${PORT}`));

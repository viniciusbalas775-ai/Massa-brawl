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
  const p = { ws, id, name:"Massinha", color:randColor(), x:(Math.random()-.5)*5, y:1.2, z:(Math.random()-.5)*5, rot:0, score:0, lastAction:0, holding:null, grabbedBy:null, hits:0, knockoutUntil:0 };
  players.set(id, p);
  safeSend(ws, {type:"welcome", id, color:p.color, players:publicPlayers()});
  broadcast({type:"join", player:{id,name:p.name,color:p.color,x:p.x,y:p.y,z:p.z,rot:p.rot,score:p.score}}, ws);

  const isKnockedOut = (player, now = Date.now()) => player.knockoutUntil > now;
  const findTarget = (attacker, range, cone) => {
    let target = null;
    let closest = range;
    const now = Date.now();
    const forwardX = Math.sin(attacker.rot);
    const forwardZ = Math.cos(attacker.rot);
    for (const other of players.values()) {
      if (other.id === attacker.id || other.grabbedBy || other.holding || isKnockedOut(other, now)) continue;
      const dx = other.x - attacker.x;
      const dz = other.z - attacker.z;
      const distance = Math.hypot(dx, dz);
      if (distance >= closest || Math.abs(other.y - attacker.y) >= 2.5) continue;
      const facing = (dx * forwardX + dz * forwardZ) / Math.max(distance, 0.001);
      if (facing < Math.cos(cone)) continue;
      closest = distance;
      target = other;
    }
    return target;
  };
  const broadcastMove = (player) => broadcast({type:"move", id:player.id, x:player.x, y:player.y, z:player.z, rot:player.rot});
  const knockOut = (target, attacker, duration) => {
    const until = Date.now() + duration;
    target.knockoutUntil = until;
    target.hits = 0;
    broadcast({type:"knockout", id:target.id, from:attacker.id, duration});
    setTimeout(() => {
      if (players.get(target.id) !== target || target.knockoutUntil !== until) return;
      target.knockoutUntil = 0;
      broadcast({type:"recover", id:target.id});
    }, duration);
  };

  ws.on("message", raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    const me = players.get(id); if (!me) return;
    if (m.type === "hello") {
      const name = String(m.name || "Massinha").replace(/[<>]/g,"").slice(0,16);
      me.name = name || "Massinha";
      broadcast({type:"rename", id, name:me.name});
    }
    if (m.type === "move") {
      if (me.grabbedBy) {
        const holder = players.get(me.grabbedBy);
        if (holder && holder.holding === me.id) {
          me.x = holder.x + Math.sin(holder.rot) * 1.05;
          me.y = holder.y;
          me.z = holder.z + Math.cos(holder.rot) * 1.05;
          me.rot = holder.rot;
        } else {
          me.grabbedBy = null;
        }
      } else {
        for (const k of ["x","y","z","rot"]) if (Number.isFinite(m[k])) me[k] = Math.max(-100, Math.min(100, m[k]));
      }
      broadcastMove(me);
      if (me.holding) {
        const held = players.get(me.holding);
        if (held && held.grabbedBy === me.id) {
          held.x = me.x + Math.sin(me.rot) * 1.05;
          held.y = me.y;
          held.z = me.z + Math.cos(me.rot) * 1.05;
          held.rot = me.rot;
          broadcastMove(held);
        } else {
          me.holding = null;
        }
      }
    }
    if (m.type === "action") {
      const now = Date.now();
      if (now - me.lastAction < 300) return;
      me.lastAction = now;
      if (isKnockedOut(me, now) || me.grabbedBy) return;
      if (m.action === "punch") {
        if (me.holding) return;
        const target = findTarget(me, 2.2, Math.PI / 3);
        broadcast({type:"action", id, action:"punch", target:target && target.id});
        if (target) {
          const dx = target.x - me.x;
          const dz = target.z - me.z;
          const distance = Math.max(Math.hypot(dx, dz), 0.001);
          target.hits++;
          safeSend(target.ws, {type:"hit", from:id, vx:dx / distance * 6, vz:dz / distance * 6, vy:4.5});
          safeSend(ws, {type:"bonk"});
          if (target.hits >= 3) knockOut(target, me, 2800);
        }
      } else if (m.action === "grab") {
        if (me.holding) return;
        const target = findTarget(me, 1.65, Math.PI / 2.5);
        broadcast({type:"action", id, action:"grab", target:target && target.id});
        if (!target) return;
        me.holding = target.id;
        target.grabbedBy = me.id;
        target.x = me.x + Math.sin(me.rot) * 1.05;
        target.y = me.y;
        target.z = me.z + Math.cos(me.rot) * 1.05;
        target.rot = me.rot;
        safeSend(target.ws, {type:"grabbed", by:id});
        safeSend(ws, {type:"grabbedTarget", target:target.id});
        broadcastMove(target);
      } else if (m.action === "throw") {
        const target = players.get(me.holding);
        if (!target || target.grabbedBy !== me.id) {
          me.holding = null;
          return;
        }
        me.holding = null;
        target.grabbedBy = null;
        const vx = Math.sin(me.rot) * 8;
        const vz = Math.cos(me.rot) * 8;
        broadcast({type:"throw", from:id, target:target.id, vx, vz, vy:7});
        knockOut(target, me, 1800);
      } else {
        return;
      }
    }
  });

  ws.on("close", () => {
    if (p.holding) {
      const target = players.get(p.holding);
      if (target) {
        target.grabbedBy = null;
        broadcast({type:"released", id:target.id});
      }
    }
    if (p.grabbedBy) {
      const holder = players.get(p.grabbedBy);
      if (holder) holder.holding = null;
      broadcast({type:"released", id:p.id});
    }
    players.delete(id);
    broadcast({type:"leave", id});
  });
});

setInterval(() => {
  const packet = {type:"count", count:players.size, max:MAX_PLAYERS};
  for (const p of players.values()) safeSend(p.ws, packet);
}, 3000);

server.listen(PORT, () => console.log(`Massa Brawl rodando em http://localhost:${PORT}`));

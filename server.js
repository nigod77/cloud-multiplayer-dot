const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = Number(process.env.PORT) || 3000;
const publicDir = path.join(__dirname, 'public');
const players = new Map();
const DAY_SPEED = 60; // 60 game seconds per real second: one day lasts 24 minutes.
const DAY_SECONDS = 24 * 60 * 60;
const events = [
  { minute: 7 * 60 + 20, title: '早读铃响了', description: '教学楼的灯一盏盏亮起，走廊里传来模糊的读书声。', kind: 'morning' },
  { minute: 12 * 60, title: '午间广播', description: '操场广播响起一段断续的通知，声音停在了最后一句。', kind: 'noon' },
  { minute: 18 * 60 + 30, title: '天色暗了下来', description: '校园路灯开始闪烁，西侧教学楼传来关门声。', kind: 'dusk' },
  { minute: 22 * 60, title: '晚自习结束', description: '下课铃响过之后，空荡的走廊里似乎还有脚步声。', kind: 'night' },
  { minute: 0, title: '午夜巡游', description: '操场边出现了一个模糊的人影。别让它靠近。', kind: 'midnight' },
  { minute: 4 * 60 + 30, title: '清晨的广播', description: '广播室自己打开了，扬声器里只有一阵长长的电流声。', kind: 'dawn' }
].sort((a, b) => a.minute - b.minute);

function worldTime() {
  const total = Math.floor(Date.now() / 1000 * DAY_SPEED);
  const seconds = ((total % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS;
  return { seconds, day: Math.floor(total / DAY_SECONDS) };
}

function currentEvent() {
  const { seconds } = worldTime();
  const minute = Math.floor(seconds / 60);
  const today = events.filter((event) => event.minute <= minute).at(-1);
  const last = today || events.at(-1);
  const elapsed = today ? minute - last.minute : minute + 1440 - last.minute;
  return { ...last, active: elapsed < 60 };
}

function snapshot() {
  return [...players.values()].map(({ id, x, z, yaw, color, name }) => ({ id, x, z, yaw, color, name }));
}

function broadcast(message) {
  const encoded = JSON.stringify(message);
  for (const socket of wss.clients) {
    if (socket.readyState === WebSocket.OPEN) socket.send(encoded);
  }
}

function contentType(filePath) {
  return {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.ico': 'image/x-icon'
  }[path.extname(filePath)] || 'application/octet-stream';
}

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const requestPath = pathname === '/' ? '/index.html' : decodeURIComponent(pathname);
  const filePath = path.resolve(publicDir, `.${requestPath}`);
  if (!filePath.startsWith(`${publicDir}${path.sep}`)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  fs.readFile(filePath, (error, data) => {
    if (error) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType(filePath), 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server });
wss.on('connection', (socket) => {
  const id = crypto.randomUUID();
  const index = players.size;
  const player = {
    id,
    x: -9 + (index % 4) * 3,
    z: 19 + Math.floor(index / 4) * 3,
    yaw: 0,
    color: ['#f1c27d', '#b5d8ff', '#e7b4ef', '#c4e6ad'][index % 4],
    name: `同学${index + 1}`
  };
  players.set(id, player);
  socket.playerId = id;
  socket.send(JSON.stringify({ type: 'welcome', self: player, players: snapshot(), clock: worldTime(), event: currentEvent() }));
  broadcast({ type: 'players', players: snapshot() });

  socket.on('message', (raw) => {
    let message;
    try { message = JSON.parse(raw.toString()); } catch { return; }
    const current = players.get(id);
    if (!current || message.type !== 'move') return;
    const x = Number(message.x);
    const z = Number(message.z);
    const yaw = Number(message.yaw);
    if (![x, z, yaw].every(Number.isFinite)) return;
    current.x = Math.max(-42, Math.min(42, x));
    current.z = Math.max(-18, Math.min(54, z));
    current.yaw = yaw;
    broadcast({ type: 'players', players: snapshot() });
  });

  socket.on('close', () => {
    players.delete(id);
    broadcast({ type: 'players', players: snapshot() });
  });
});

setInterval(() => {
  const { seconds, day } = worldTime();
  broadcast({ type: 'clock', seconds, day });
  const minute = Math.floor(seconds / 60);
  const event = events.find((item) => item.minute === minute);
  if (event) broadcast({ type: 'event', event, day });
}, 1000);

server.listen(PORT, () => {
  console.log(`Qujiang School online at http://localhost:${PORT}`);
});

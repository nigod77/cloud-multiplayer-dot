const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = Number(process.env.PORT) || 3000;
const publicDir = path.join(__dirname, 'public');
const players = new Map();
const colors = ['#ff6b6b', '#4dabf7', '#ffd43b', '#69db7c', '#da77f2', '#ffa94d'];

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function contentType(filePath) {
  return {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.ico': 'image/x-icon'
  }[path.extname(filePath)] || 'application/octet-stream';
}

const server = http.createServer((req, res) => {
  const requestPath = req.url === '/' ? '/index.html' : req.url.split('?')[0];
  const filePath = path.resolve(publicDir, `.${requestPath}`);
  if (!filePath.startsWith(publicDir)) return json(res, 403, { error: 'Forbidden' });
  fs.readFile(filePath, (error, data) => {
    if (error) return json(res, 404, { error: 'Not found' });
    res.writeHead(200, { 'Content-Type': contentType(filePath), 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server });

function snapshot() {
  return [...players.values()].map(({ id, x, y, color, name }) => ({ id, x, y, color, name }));
}

function broadcast(message) {
  const encoded = JSON.stringify(message);
  for (const socket of wss.clients) {
    if (socket.readyState === WebSocket.OPEN) socket.send(encoded);
  }
}

wss.on('connection', (socket) => {
  const id = crypto.randomUUID();
  const index = players.size;
  const player = {
    id,
    x: 80 + ((index * 137) % 560),
    y: 80 + ((index * 89) % 320),
    color: colors[index % colors.length],
    name: `玩家${index + 1}`
  };
  players.set(id, player);
  socket.playerId = id;
  socket.send(JSON.stringify({ type: 'welcome', self: player, players: snapshot() }));
  broadcast({ type: 'players', players: snapshot() });

  socket.on('message', (raw) => {
    let message;
    try { message = JSON.parse(raw.toString()); } catch { return; }
    const current = players.get(id);
    if (!current || message.type !== 'move') return;
    const x = Number(message.x);
    const y = Number(message.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    current.x = Math.max(20, Math.min(620, x));
    current.y = Math.max(20, Math.min(380, y));
    broadcast({ type: 'players', players: snapshot() });
  });

  socket.on('close', () => {
    players.delete(id);
    broadcast({ type: 'players', players: snapshot() });
  });
});

server.listen(PORT, () => {
  console.log(`Cloud multiplayer game running at http://localhost:${PORT}`);
});

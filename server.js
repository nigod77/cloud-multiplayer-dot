const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Pool } = require('pg');
const { WebSocketServer, WebSocket } = require('ws');
const accounts = require('./server/accounts');
const campus = require('./public/campus-layout.json');

const PORT = Number(process.env.PORT) || 3000;
const publicDir = path.join(__dirname, 'public');
const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL, max: 8, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000 })
  : null;
const players = new Map();
const rateLimits = new Map();
const DAY_SPEED = 60;
const DAY_SECONDS = 24 * 60 * 60;
const AVATAR_OPTIONS = {
  hat: ['none', 'cap', 'bucket'], top: ['uniform', 'hoodie', 'coat'], pants: ['uniform', 'jeans', 'cargo'],
  shoes: ['sneakers', 'boots', 'quiet'], hand: ['none', 'flashlight', 'bat', 'book']
};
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
  return [...players.values()].map(({ id, x, z, yaw, color, name, avatar }) => ({ id, x, z, yaw, color, name, avatar }));
}

function validateAvatar(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const avatar = {};
  for (const [slot, options] of Object.entries(AVATAR_OPTIONS)) {
    if (!options.includes(input[slot])) return null;
    avatar[slot] = input[slot];
  }
  return avatar;
}

function broadcast(message) {
  const encoded = JSON.stringify(message);
  for (const socket of wss.clients) if (socket.readyState === WebSocket.OPEN) socket.send(encoded);
}

function json(res, status, body, extraHeaders = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders });
  res.end(JSON.stringify(body));
}

function secureRequest(req) {
  if (req.socket.encrypted) return true;
  if (process.env.TRUST_PROXY === 'true') return req.headers['x-forwarded-proto'] === 'https';
  return process.env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1', '::1'].includes(req.socket.remoteAddress);
}

function requestIp(req) {
  if (process.env.TRUST_PROXY === 'true' && req.headers['x-forwarded-for']) return req.headers['x-forwarded-for'].split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function limited(req, key, limit = 12, windowMs = 60_000) {
  const now = Date.now();
  const id = `${requestIp(req)}:${key}`;
  const record = rateLimits.get(id);
  if (!record || record.until <= now) { rateLimits.set(id, { count: 1, until: now + windowMs }); return false; }
  record.count += 1;
  return record.count > limit;
}

async function readJson(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 12_000) throw Object.assign(new Error('Request too large.'), { status: 413 });
  }
  try { return JSON.parse(body || '{}'); } catch { throw Object.assign(new Error('Invalid JSON.'), { status: 400 }); }
}

async function sessionUser(req) {
  if (!pool) return null;
  return accounts.findSessionUser(pool, req.headers.cookie);
}

function requireTls(req) {
  return process.env.REQUIRE_HTTPS !== 'true' || secureRequest(req);
}

function contentType(filePath) {
  return {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
    '.ico': 'image/x-icon'
  }[path.extname(filePath)] || 'application/octet-stream';
}

async function handleApi(req, res, pathname) {
  if (!pool) return json(res, 503, { error: 'Account storage is not configured.' });
  if (pathname === '/api/auth/register' && req.method === 'POST') {
    if (!requireTls(req)) return json(res, 426, { error: '请使用 HTTPS 登录或注册。' });
    if (limited(req, 'auth', 8)) return json(res, 429, { error: '尝试次数较多，请稍后再试。' });
    const input = await readJson(req);
    const nickname = accounts.normalizeNickname(input.nickname);
    if (!nickname) return json(res, 400, { error: '昵称需为 2–20 位字母、数字、汉字、下划线或短横线。' });
    if (!accounts.validatePassword(input.password)) return json(res, 400, { error: '密码长度需为 6–128 位。' });
    if (input.password !== input.confirmPassword) return json(res, 400, { error: '两次输入的密码不一致。' });
    try {
      const passwordHash = await accounts.hashPassword(input.password);
      const created = await pool.query(
        'INSERT INTO users (nickname, nickname_key, password_hash, last_login_at) VALUES ($1, $2, $3, now()) RETURNING id, nickname, role, created_at, disabled',
        [nickname, nickname.toLocaleLowerCase('en-US'), passwordHash]
      );
      const user = created.rows[0];
      const token = await accounts.createSession(pool, user.id);
      return json(res, 201, { user: accounts.publicUser(user) }, { 'Set-Cookie': accounts.sessionCookie(token, secureRequest(req)) });
    } catch (error) {
      if (error.code === '23505') return json(res, 409, { error: '这个昵称已经被使用。' });
      throw error;
    }
  }

  if (pathname === '/api/auth/login' && req.method === 'POST') {
    if (!requireTls(req)) return json(res, 426, { error: '请使用 HTTPS 登录或注册。' });
    if (limited(req, 'auth', 8)) return json(res, 429, { error: '尝试次数较多，请稍后再试。' });
    const input = await readJson(req);
    const nickname = accounts.normalizeNickname(input.nickname);
    if (!nickname || typeof input.password !== 'string' || input.password.length > 128) return json(res, 401, { error: '昵称或密码不正确。' });
    const result = await pool.query('SELECT * FROM users WHERE nickname_key = $1', [nickname.toLocaleLowerCase('en-US')]);
    const user = result.rows[0];
    if (!user || user.disabled || !(await accounts.verifyPassword(user.password_hash, input.password))) return json(res, 401, { error: '昵称或密码不正确。' });
    await pool.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
    const token = await accounts.createSession(pool, user.id);
    return json(res, 200, { user: accounts.publicUser(user) }, { 'Set-Cookie': accounts.sessionCookie(token, secureRequest(req)) });
  }

  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    const token = accounts.parseCookies(req.headers.cookie)[accounts.COOKIE_NAME];
    if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [accounts.tokenHash(token)]);
    return json(res, 200, { ok: true }, { 'Set-Cookie': accounts.clearSessionCookie(secureRequest(req)) });
  }

  if (pathname === '/api/me' && req.method === 'GET') {
    const user = await sessionUser(req);
    return json(res, 200, { user: user ? accounts.publicUser(user) : null });
  }

  if (pathname === '/api/me/avatar' && req.method === 'PUT') {
    const user = await sessionUser(req);
    if (!user) return json(res, 401, { error: '请先登录。' });
    const input = await readJson(req);
    const avatar = validateAvatar(input.avatar);
    if (!avatar) return json(res, 400, { error: '角色形象选择无效，请重新选择。' });
    const result = await pool.query(
      'UPDATE users SET character_appearance = $1::jsonb, updated_at = now() WHERE id = $2 RETURNING id, nickname, role, created_at, disabled, character_appearance',
      [JSON.stringify(avatar), user.id]
    );
    for (const player of players.values()) if (player.userId === String(user.id)) player.avatar = avatar;
    broadcast({ type: 'players', players: snapshot() });
    return json(res, 200, { user: accounts.publicUser(result.rows[0]) });
  }

  if (pathname.startsWith('/api/admin/')) {
    const user = await sessionUser(req);
    if (!user) return json(res, 401, { error: '请先登录。' });
    if (user.role !== 'admin') return json(res, 403, { error: '此页面仅供管理员使用。' });
    if (pathname === '/api/admin/overview' && req.method === 'GET') {
      const [counts, recent] = await Promise.all([
        pool.query('SELECT count(*)::int AS total, count(*) FILTER (WHERE disabled = false)::int AS active FROM users'),
        pool.query('SELECT id, nickname, role, disabled, created_at, last_login_at FROM users ORDER BY created_at DESC LIMIT 8')
      ]);
      return json(res, 200, { users: counts.rows[0], online: players.size, recent: recent.rows.map((row) => ({ ...row, online: [...players.values()].some((player) => player.userId === String(row.id)) })) });
    }
    if (pathname === '/api/admin/users' && req.method === 'GET') {
      const query = String(new URL(req.url, 'http://localhost').searchParams.get('q') || '').trim().slice(0, 80);
      const result = await pool.query(
        `SELECT id, nickname, role, disabled, created_at, last_login_at FROM users
          WHERE ($1 = '' OR nickname ILIKE '%' || $1 || '%')
          ORDER BY created_at DESC LIMIT 100`, [query]
      );
      const onlineIds = new Set([...players.values()].map((player) => player.userId));
      return json(res, 200, { users: result.rows.map((row) => ({ ...row, online: onlineIds.has(String(row.id)) })) });
    }
    const userMatch = pathname.match(/^\/api\/admin\/users\/(\d+)$/);
    if (userMatch && req.method === 'PATCH') {
      const targetId = userMatch[1];
      if (targetId === String(user.id)) return json(res, 400, { error: '不能停用当前管理员账号。' });
      const input = await readJson(req);
      if (typeof input.disabled !== 'boolean') return json(res, 400, { error: '请求内容不正确。' });
      const updated = await pool.query(
        `UPDATE users SET disabled = $1, updated_at = now() WHERE id = $2 AND role = 'player'
         RETURNING id, nickname, role, disabled, created_at, last_login_at`, [input.disabled, targetId]
      );
      if (!updated.rowCount) return json(res, 404, { error: '没有找到可管理的普通用户。' });
      if (input.disabled) {
        await pool.query('DELETE FROM sessions WHERE user_id = $1', [targetId]);
        for (const socket of wss.clients) if (socket.userId === String(targetId)) socket.close(4003, 'account disabled');
      }
      return json(res, 200, { user: updated.rows[0] });
    }
    return json(res, 404, { error: '管理接口不存在。' });
  }
  return json(res, 404, { error: '接口不存在。' });
}

const server = http.createServer(async (req, res) => {
  try {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname.startsWith('/api/')) return await handleApi(req, res, pathname);
    const requestPath = pathname === '/' ? '/index.html' : decodeURIComponent(pathname);
    const filePath = path.resolve(publicDir, `.${requestPath}`);
    if (!filePath.startsWith(`${publicDir}${path.sep}`)) return res.writeHead(403).end('Forbidden');
    fs.readFile(filePath, (error, data) => {
      if (error) return res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
      res.writeHead(200, { 'Content-Type': contentType(filePath), 'Cache-Control': 'no-cache' });
      res.end(data);
    });
  } catch (error) {
    console.error('request failed:', error.message);
    if (!res.headersSent) json(res, error.status || 500, { error: error.status ? error.message : '服务器暂时不可用。' });
    else res.end();
  }
});

const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', async (req, socket, head) => {
  if (!req.url || new URL(req.url, 'http://localhost').pathname !== '/') return socket.destroy();
  try {
    const user = await sessionUser(req);
    if (!user) { socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); return socket.destroy(); }
    wss.handleUpgrade(req, socket, head, (ws) => { ws.userId = String(user.id); wss.emit('connection', ws, req, user); });
  } catch { socket.destroy(); }
});

wss.on('connection', (socket, _request, user) => {
  const id = crypto.randomUUID();
  const index = players.size;
  const player = { id, userId: String(user.id), x: campus.spawn.x + ((index % 5) - 2) * 2.5, z: campus.spawn.z + Math.floor(index / 5) * 2.5, yaw: campus.spawn.yaw, avatar: validateAvatar(user.character_appearance) || { hat: 'none', top: 'uniform', pants: 'uniform', shoes: 'sneakers', hand: 'none' },
    color: ['#f1c27d', '#b5d8ff', '#e7b4ef', '#c4e6ad'][index % 4], name: user.nickname };
  players.set(id, player);
  socket.playerId = id;
  socket.send(JSON.stringify({ type: 'welcome', self: player, players: snapshot(), clock: worldTime(), event: currentEvent() }));
  broadcast({ type: 'players', players: snapshot() });
  socket.on('message', (raw) => {
    let message;
    try { message = JSON.parse(raw.toString()); } catch { return; }
    const current = players.get(id);
    if (!current) return;
    if (message.type === 'appearance') {
      const avatar = validateAvatar(message.avatar);
      if (!avatar) return;
      current.avatar = avatar;
      broadcast({ type: 'players', players: snapshot() });
      return;
    }
    if (message.type !== 'move') return;
    const x = Number(message.x); const z = Number(message.z); const yaw = Number(message.yaw);
    if (![x, z, yaw].every(Number.isFinite)) return;
    current.x = Math.max(campus.bounds.minX, Math.min(campus.bounds.maxX, x)); current.z = Math.max(campus.bounds.minZ, Math.min(campus.bounds.maxZ, z)); current.yaw = yaw;
    broadcast({ type: 'players', players: snapshot() });
  });
  socket.on('close', () => { players.delete(id); broadcast({ type: 'players', players: snapshot() }); });
});

setInterval(() => {
  const { seconds, day } = worldTime();
  broadcast({ type: 'clock', seconds, day });
  const event = events.find((item) => item.minute === Math.floor(seconds / 60));
  if (event) broadcast({ type: 'event', event, day });
}, 1000);

setInterval(() => {
  for (const [key, value] of rateLimits) if (value.until < Date.now()) rateLimits.delete(key);
  if (pool) pool.query('DELETE FROM sessions WHERE expires_at < now()').catch((error) => console.error('session cleanup failed:', error.message));
}, 60 * 60 * 1000).unref();

server.listen(PORT, () => console.log(`Qujiang School online at http://localhost:${PORT}`));

const crypto = require('node:crypto');
const argon2 = require('argon2');

const SESSION_DAYS = 30;
const COOKIE_NAME = 'qw_session';

function normalizeNickname(value) {
  if (typeof value !== 'string') return null;
  const nickname = value.normalize('NFKC').trim();
  if ([...nickname].length < 2 || [...nickname].length > 20) return null;
  if (!/^[\p{L}\p{N}_-]+$/u.test(nickname)) return null;
  return nickname;
}

function validatePassword(value) {
  return typeof value === 'string' && value.length >= 6 && value.length <= 128;
}

async function hashPassword(password) {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1
  });
}

async function verifyPassword(hash, password) {
  try { return await argon2.verify(hash, password); } catch { return false; }
}

function publicUser(user) {
  return { id: user.id, nickname: user.nickname, role: user.role, createdAt: user.created_at, disabled: user.disabled, avatar: user.character_appearance || null };
}

function sessionToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function tokenHash(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseCookies(header = '') {
  const cookies = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (name) cookies[name] = value;
  }
  return cookies;
}

function sessionCookie(token, secure) {
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure ? '; Secure' : ''}`;
}

function clearSessionCookie(secure) {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;
}

async function createSession(pool, userId) {
  const token = sessionToken();
  await pool.query(
    'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + ($3 * interval \'1 day\'))',
    [tokenHash(token), userId, SESSION_DAYS]
  );
  return token;
}

async function findSessionUser(pool, cookieHeader) {
  const token = parseCookies(cookieHeader)[COOKIE_NAME];
  if (!token || token.length > 128) return null;
  const result = await pool.query(
    `SELECT u.id, u.nickname, u.role, u.created_at, u.disabled, u.character_appearance
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND u.disabled = false`,
    [tokenHash(token)]
  );
  return result.rows[0] || null;
}

module.exports = {
  COOKIE_NAME,
  clearSessionCookie,
  createSession,
  findSessionUser,
  hashPassword,
  normalizeNickname,
  parseCookies,
  publicUser,
  sessionCookie,
  tokenHash,
  validatePassword,
  verifyPassword
};

const test = require('node:test');
const assert = require('node:assert/strict');
const accounts = require('../server/accounts');

test('nickname validation normalizes visible whitespace and supports Chinese names', () => {
  assert.equal(accounts.normalizeNickname('  曲江玩家  '), '曲江玩家');
  assert.equal(accounts.normalizeNickname('a'), null);
  assert.equal(accounts.normalizeNickname('bad name'), null);
  assert.equal(accounts.normalizeNickname('x'.repeat(21)), null);
});

test('password validation accepts the requested six-character minimum', () => {
  assert.equal(accounts.validatePassword('123456'), true);
  assert.equal(accounts.validatePassword('12345'), false);
  assert.equal(accounts.validatePassword('x'.repeat(129)), false);
});

test('passwords are stored as Argon2id hashes and can be verified', async () => {
  const hash = await accounts.hashPassword('correct horse battery staple');
  assert.match(hash, /^\$argon2id\$/);
  assert.equal(await accounts.verifyPassword(hash, 'correct horse battery staple'), true);
  assert.equal(await accounts.verifyPassword(hash, 'not the password'), false);
});

test('session cookies are HttpOnly and token values are stored as hashes', () => {
  const token = 'test-session-token';
  assert.match(accounts.sessionCookie(token, true), /HttpOnly/);
  assert.match(accounts.sessionCookie(token, true), /Secure/);
  assert.equal(accounts.parseCookies(`other=x; qw_session=${token}`).qw_session, token);
  assert.equal(accounts.tokenHash(token).length, 64);
  assert.notEqual(accounts.tokenHash(token), token);
});

test('public user profiles include the saved character appearance when available', () => {
  const user = { id: '7', nickname: '学生', role: 'player', created_at: new Date(0), disabled: false, character_appearance: { top: 'hoodie' } };
  assert.deepEqual(accounts.publicUser(user).avatar, { top: 'hoodie' });
  assert.equal(accounts.publicUser({ ...user, character_appearance: null }).avatar, null);
});

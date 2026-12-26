const test = require('node:test');
const assert = require('node:assert/strict');

async function loadCharacterState() {
  return import('../public/character-state.mjs');
}

test('avatar normalization only accepts defined equipment choices', async () => {
  const { normalizeAvatar, DEFAULT_AVATAR } = await loadCharacterState();
  assert.deepEqual(normalizeAvatar({ hat: 'unknown', top: 'coat', hand: 'bat' }), {
    ...DEFAULT_AVATAR, top: 'coat', hand: 'bat'
  });
});

test('equipment stats include defense and stagger resistance bonuses', async () => {
  const { calculateCharacterStats, DEFAULT_AVATAR } = await loadCharacterState();
  const stats = calculateCharacterStats({ ...DEFAULT_AVATAR, top: 'coat', shoes: 'boots' });
  assert.equal(stats.defense, 27);
  assert.equal(stats.staggerResistance, 22);
  assert.equal(stats.speed, 87);
});

test('stamina stays within its configured bounds', async () => {
  const { createCharacterState, updateStamina } = await loadCharacterState();
  const state = createCharacterState();
  updateStamina(state, 10, true);
  assert.equal(state.stamina, 0);
  updateStamina(state, 10, false);
  assert.equal(state.stamina, state.maxStamina);
});

test('hit resolution applies defense, resistance and clamps health', async () => {
  const { applyCharacterHit, createCharacterState } = await loadCharacterState();
  const state = createCharacterState();
  const result = applyCharacterHit(state, { defense: 0, staggerResistance: 50 }, 30, 'left');
  assert.equal(result.damage, 30);
  assert.equal(result.direction, 'left');
  assert.ok(result.impulse < 0.7);
  applyCharacterHit(state, { defense: 0, staggerResistance: 0 }, 500, 'front');
  assert.equal(state.health, 0);
});

test('player and NPC entities share the same character contract', async () => {
  const { createCharacterEntity } = await import('../public/character-entity.mjs');
  const player = createCharacterEntity({ id: 'p1', role: 'player' });
  const npc = createCharacterEntity({ id: 'n1', role: 'npc' });
  for (const field of ['avatar', 'stats', 'health', 'maxHealth', 'stamina', 'maxStamina', 'position', 'yaw']) {
    assert.ok(Object.hasOwn(player, field), `player is missing ${field}`);
    assert.ok(Object.hasOwn(npc, field), `npc is missing ${field}`);
  }
  assert.throws(() => createCharacterEntity({ role: 'boss' }), /role must be player or npc/i);
});

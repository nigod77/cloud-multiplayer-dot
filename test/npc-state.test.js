const test = require('node:test');
const assert = require('node:assert/strict');

test('NPCs share player attributes and vitals while adding behavior fields', async () => {
  const { createNpcState } = await import('../public/npc-state.mjs');
  const npc = createNpcState({ id: 'teacher-1', name: '值夜老师', kind: 'teacher-monster' });
  assert.equal(npc.health, 100);
  assert.equal(npc.maxHealth, 100);
  assert.equal(npc.stamina, 100);
  assert.equal(npc.stats.attack, 10);
  assert.equal(npc.stats.defense, 10);
  assert.equal(npc.role, 'npc');
  assert.equal(npc.mode, 'inactive');
  assert.equal(npc.kind, 'teacher-monster');
});

test('NPC patrol advances along its route and rejects unknown modes', async () => {
  const { createNpcState, setNpcMode, stepNpcPatrol } = await import('../public/npc-state.mjs');
  const npc = createNpcState({ position: { x: 0, z: 0 }, patrolRoute: [{ x: 0, z: 0 }, { x: 10, z: 0 }] });
  assert.equal(setNpcMode(npc, 'patrol'), true);
  assert.equal(setNpcMode(npc, 'teleport'), false);
  npc.routeIndex = 1;
  assert.equal(stepNpcPatrol(npc, 1, 2), true);
  assert.equal(npc.position.x, 2);
  assert.equal(npc.position.z, 0);
});

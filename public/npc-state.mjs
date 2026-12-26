import { createCharacterEntity } from './character-entity.mjs';
import { DEFAULT_AVATAR } from './character-state.mjs';

export const NPC_MODES = Object.freeze(['inactive', 'patrol', 'alert', 'chase', 'attack', 'stunned', 'defeated']);

// NPCs share the player's core stats and vitals, with behavior data kept alongside them.
export function createNpcState({ id, name, kind = 'teacher', avatar = DEFAULT_AVATAR, position = { x: 0, z: 0 }, patrolRoute = [] } = {}) {
  return {
    ...createCharacterEntity({ id: id || 'npc', name: name || '校园 NPC', role: 'npc', kind, avatar, position }),
    mode: 'inactive', patrolRoute: patrolRoute.map(({ x, z }) => ({ x, z })), routeIndex: 0,
    perceptionRadius: 12, attackRange: 1.8
  };
}

export function setNpcMode(npc, mode) {
  if (!NPC_MODES.includes(mode)) return false;
  npc.mode = mode;
  return true;
}

// Small deterministic patrol step for previews and local prototypes. Combat decisions stay elsewhere.
export function stepNpcPatrol(npc, deltaSeconds, moveSpeed = 1.2) {
  if (npc.mode !== 'patrol' || npc.patrolRoute.length < 2 || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return false;
  const target = npc.patrolRoute[npc.routeIndex % npc.patrolRoute.length];
  const dx = target.x - npc.position.x;
  const dz = target.z - npc.position.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 0.2) {
    npc.routeIndex = (npc.routeIndex + 1) % npc.patrolRoute.length;
    return true;
  }
  const step = Math.min(distance, moveSpeed * (npc.stats.speed / 100) * deltaSeconds);
  npc.position.x += dx / distance * step;
  npc.position.z += dz / distance * step;
  npc.yaw = Math.atan2(-dx, -dz);
  return true;
}

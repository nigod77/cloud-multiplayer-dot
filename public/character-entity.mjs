import { calculateCharacterStats, createCharacterState, normalizeAvatar } from './character-state.mjs';

export const CHARACTER_ROLES = Object.freeze(['player', 'npc']);

// Shared character contract. Player input and NPC behavior are optional role-specific extensions.
export function createCharacterEntity({ id, name, role, kind = 'human', avatar, position = { x: 0, z: 0 } } = {}) {
  if (!CHARACTER_ROLES.includes(role)) throw new TypeError('Character role must be player or npc.');
  const normalizedAvatar = normalizeAvatar(avatar);
  const vitals = createCharacterState();
  return {
    id: String(id || `${role}-character`), name: String(name || (role === 'player' ? '玩家' : 'NPC')),
    role, kind, avatar: normalizedAvatar, stats: calculateCharacterStats(normalizedAvatar),
    health: vitals.health, maxHealth: vitals.maxHealth,
    stamina: vitals.stamina, maxStamina: vitals.maxStamina,
    position: { x: Number(position.x) || 0, z: Number(position.z) || 0 }, yaw: 0
  };
}

export function updateCharacterAppearance(character, avatar) {
  character.avatar = normalizeAvatar(avatar);
  character.stats = calculateCharacterStats(character.avatar);
  return character;
}

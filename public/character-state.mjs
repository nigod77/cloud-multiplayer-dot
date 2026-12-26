// Player-domain state and calculations. Keep this module independent of Three.js and the DOM.
export const DEFAULT_AVATAR = Object.freeze({ hat: 'none', top: 'uniform', pants: 'uniform', shoes: 'sneakers', hand: 'none' });

export const AVATAR_OPTIONS = Object.freeze({
  hat: ['none', 'cap', 'bucket'],
  top: ['uniform', 'hoodie', 'coat'],
  pants: ['uniform', 'jeans', 'cargo'],
  shoes: ['sneakers', 'boots', 'quiet'],
  hand: ['none', 'flashlight', 'bat', 'book']
});

export function normalizeAvatar(value) {
  const avatar = {};
  for (const [slot, options] of Object.entries(AVATAR_OPTIONS)) {
    avatar[slot] = options.includes(value?.[slot]) ? value[slot] : DEFAULT_AVATAR[slot];
  }
  return avatar;
}

export function createCharacterState() {
  return { health: 100, maxHealth: 100, stamina: 100, maxStamina: 100 };
}

export function calculateCharacterStats(avatar) {
  const stats = { speed: 100, health: 100, stamina: 100, attack: 10, defense: 10, staggerResistance: 0, stealth: 30, carry: 20, perception: 40 };
  if (avatar.top === 'coat') { stats.speed -= 5; stats.defense += 12; stats.staggerResistance += 18; }
  if (avatar.top === 'hoodie') stats.stealth += 8;
  if (avatar.pants === 'cargo') stats.carry += 15;
  if (avatar.shoes === 'boots') { stats.speed -= 8; stats.defense += 5; stats.staggerResistance += 4; }
  if (avatar.shoes === 'quiet') { stats.stealth += 18; stats.speed -= 3; }
  if (avatar.hand === 'bat') { stats.attack += 25; stats.speed -= 4; stats.carry -= 2; }
  if (avatar.hand === 'flashlight') stats.perception += 15;
  if (avatar.hand === 'book') { stats.perception += 10; stats.carry -= 1; }
  if (avatar.hat === 'bucket') stats.stealth += 3;
  return stats;
}

export function updateStamina(state, elapsedSeconds, sprinting) {
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) return state.stamina;
  const rate = sprinting ? -18 : 11;
  state.stamina = Math.max(0, Math.min(state.maxStamina, state.stamina + rate * elapsedSeconds));
  return state.stamina;
}

// Call only after a trusted game rule has confirmed a hit. This module does not decide who hit whom.
export function applyCharacterHit(state, stats, amount, direction = 'front') {
  const rawDamage = Number(amount);
  if (!Number.isFinite(rawDamage) || rawDamage <= 0) return { damage: 0, health: state.health, impulse: 0, direction: 'front' };
  const safeDirection = ['front', 'back', 'left', 'right'].includes(direction) ? direction : 'front';
  const damage = Math.max(1, rawDamage * (100 / (100 + Math.max(0, stats.defense))));
  state.health = Math.max(0, state.health - damage);
  const resistance = Math.max(0, Math.min(0.75, stats.staggerResistance / 100));
  const impulse = (0.34 + Math.min(0.66, rawDamage / 45)) * (1 - resistance);
  return { damage, health: state.health, impulse, direction: safeDirection };
}

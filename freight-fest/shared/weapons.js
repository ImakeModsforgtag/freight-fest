// Owner custom weapons: the parts you can build with, the presets, and the hit effects.
// The server validates every spec with cleanWeapon() before it is saved, equipped or used.

export const WEAPON_KINDS = {
  sword: { name: 'Sword', melee: true, range: 2.6, cooldown: 550 },
  katana: { name: 'Katana', melee: true, range: 2.8, cooldown: 450 },
  axe: { name: 'Axe', melee: true, range: 2.4, cooldown: 700 },
  hammer: { name: 'War Hammer', melee: true, range: 2.6, cooldown: 800 },
  scythe: { name: 'Scythe', melee: true, range: 3.0, cooldown: 750 },
  pistol: { name: 'Pistol', melee: false, range: 40, cooldown: 320 },
  rifle: { name: 'Rifle', melee: false, range: 55, cooldown: 600 },
  blaster: { name: 'Plasma Blaster', melee: false, range: 45, cooldown: 420 },
};
export const WEAPON_SIZES = { S: 0.8, M: 1.0, L: 1.3 };
export const WEAPON_COLORS = [0xc8ccd4, 0x1a1a1e, 0xd4a537, 0xb01818, 0x1e5ad8, 0x18a048, 0x8a2be2, 0xf2f2f2];
export const GLOW_COLORS = [0x30ff70, 0x3a8cff, 0xff3030, 0xffd020, 0xff40d0, 0x40fff0, 0xffffff, 0xff7a10];
export const WEAPON_EFFECTS = {
  knockback: 'Knockback (shoves them back)',
  freeze: 'Freeze (cannot move for 2.5s)',
  banish: 'Banish (sent back to spawn)',
  confetti: 'Confetti (harmless party mode)',
};

export const WEAPON_PRESETS = [
  { id: 'preset:neon_katana', name: 'Neon Katana', kind: 'katana', size: 'M', color: 0x1a1a1e, glow: 0x30ff70 },
  { id: 'preset:plasma_rifle', name: 'Plasma Rifle', kind: 'rifle', size: 'M', color: 0x1e5ad8, glow: 0x40fff0 },
  { id: 'preset:thunder_hammer', name: 'Thunder Hammer', kind: 'hammer', size: 'L', color: 0xc8ccd4, glow: 0xffd020 },
  { id: 'preset:blood_scythe', name: 'Blood Scythe', kind: 'scythe', size: 'L', color: 0x1a1a1e, glow: 0xff3030 },
];

const isColor = (v) => Number.isInteger(v) && v >= 0 && v <= 0xffffff;

// Returns a clean spec or null.
export function cleanWeapon(spec) {
  if (!spec || typeof spec !== 'object') return null;
  const kind = String(spec.kind || '');
  if (!WEAPON_KINDS[kind]) return null;
  const size = WEAPON_SIZES[spec.size] ? spec.size : 'M';
  const color = isColor(spec.color) ? spec.color : WEAPON_COLORS[0];
  const glow = isColor(spec.glow) ? spec.glow : GLOW_COLORS[0];
  const name = String(spec.name || WEAPON_KINDS[kind].name).replace(/[^\w '!-]/g, '').trim().slice(0, 24) || WEAPON_KINDS[kind].name;
  return { kind, size, color, glow, name };
}

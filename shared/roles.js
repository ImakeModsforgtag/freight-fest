// Shared role + permission definitions. The SERVER is the only place these are enforced;
// the client uses them purely to decide which buttons to show.
export const ROLES = ['PLAYER', 'STAFF', 'MODERATOR', 'ADMIN', 'OWNER'];
export const ROLE_RANK = { PLAYER: 0, STAFF: 1, MODERATOR: 2, ADMIN: 3, OWNER: 4 };
export const ROLE_COLORS = {
  OWNER: '#ffc83d',
  ADMIN: '#ff4646',
  MODERATOR: '#4a8dff',
  STAFF: '#38e070',
  PLAYER: '#d9d4c7',
};

// Minimum role required for each permission.
export const PERMS = {
  staffRoom: 'STAFF',
  staffPanel: 'STAFF',
  kickHammer: 'STAFF',
  staffItems: 'STAFF',
  kick: 'MODERATOR',
  mute: 'MODERATOR',
  reports: 'MODERATOR',
  investigate: 'MODERATOR',
  logs: 'MODERATOR',
  ban: 'ADMIN',
  currency: 'ADMIN',
  monsters: 'ADMIN',
  server: 'ADMIN',
  events: 'ADMIN',
  announce: 'ADMIN',
  vault: 'ADMIN',
  roles: 'OWNER',
  settings: 'OWNER',
  ownerMenu: 'OWNER',
};

// The Owner is always player ID 0 (enforced by the database). Owner-only powers check both.
export function isOwner(id, role) {
  return id === 0 && role === 'OWNER';
}

export function rank(role) {
  return ROLE_RANK[role] ?? 0;
}

export function can(role, perm) {
  const need = PERMS[perm];
  if (!need) return false;
  return rank(role) >= rank(need);
}

// A staff member may only act on players ranked strictly below them. Nobody acts on the Owner.
export function canActOn(actorRole, targetRole) {
  if (targetRole === 'OWNER') return false;
  if (actorRole === 'OWNER') return true;
  return rank(actorRole) > rank(targetRole);
}

export const ASSIGNABLE_ROLES = ['PLAYER', 'STAFF', 'MODERATOR', 'ADMIN'];

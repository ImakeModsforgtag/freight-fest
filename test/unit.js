// Unit tests for server-side game logic that depends on the clock or geometry.
import { isFredrickAwakeAt, localMinutes, Fredrick } from '../server/game/fredrick.js';
import { blocked, reachFraction, zoneAt, SOLID, DOORS, INTERACTABLES, PROPS, propColliders, COLLECTIBLES, TRINKET_SPOTS, GARY_NODES, GARY_EDGES, LEVELS } from '../shared/world.js';
import { levelForXp, xpForLevel } from '../shared/levels.js';
import { dailyChallengeIds } from '../shared/achievements.js';
import { can, canActOn, isOwner } from '../shared/roles.js';
import { findPath, navStep } from '../shared/nav.js';
import { cleanWeapon, WEAPON_PRESETS } from '../shared/weapons.js';
import { Gary } from '../server/game/gary.js';
import { DOOR_MAP, TELEPORTS } from '../shared/world.js';
let pass = 0, fail = 0;
const check = (n, c, d = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${d ? '  (' + d + ')' : ''}`); };
const hm = (h, m) => h * 60 + m;

check('Fredrick asleep at 7:29 PM', !isFredrickAwakeAt(hm(19, 29)));
check('Fredrick wakes at 7:30 PM', isFredrickAwakeAt(hm(19, 30)));
check('Fredrick awake at midnight', isFredrickAwakeAt(hm(0, 0)));
check('Fredrick awake at 7:59 AM', isFredrickAwakeAt(hm(7, 59)));
check('Fredrick asleep at 8:00 AM', !isFredrickAwakeAt(hm(8, 0)));
check('Fredrick asleep at noon', !isFredrickAwakeAt(hm(12, 0)));
const la = localMinutes(new Date('2026-07-01T02:30:00Z'), 'America/Los_Angeles');
check('Server clock converts to game timezone (02:30 UTC = 7:30 PM Pacific in July)', la === hm(19, 30), String(la));

// Drive a Fredrick instance through a simulated day using a fake room + fake clock.
const fakeRoom = { emit() {}, activePlayers: () => [], award() {}, daily() {}, isLooking: () => false, catchPlayer: () => false };
const f = new Fredrick(fakeRoom);
let clock = hm(19, 29);
f.clock = () => clock;
for (let i = 0; i < 24; i++) f.update(1 / 12);
check('Schedule: still sleeping under the trampoline at 7:29 PM', f.state === 'sleeping');
clock = hm(19, 30);
f.update(1 / 12);
check('Schedule: crawls out from under the trampoline at 7:30 PM', f.state === 'emerging');
for (let i = 0; i < 12 * 6; i++) f.update(1 / 12);
check('Schedule: active in the backyard after emerging', ['wander', 'search'].includes(f.state), f.state);
check('Fredrick stays inside the backyard bounds', f.z >= 14.6 && f.z <= 78.5 && Math.abs(f.x) <= 38.5);
clock = hm(8, 0);
for (let i = 0; i < 12 * 60; i++) f.update(1 / 12);
check('Schedule: returns under the trampoline and sleeps at 8:00 AM', f.state === 'sleeping', f.state);

// Geometry sanity: every interactable must be reachable (inside a zone) and not inside a wall.
const badI = INTERACTABLES.filter((i) => !zoneAt(i.lv, i.x, i.z, 0.6));
check('Every interactable is inside a playable zone', badI.length === 0, badI.map((i) => i.id).join(','));
const cols = propColliders();
const inProp = (lv, x, z) => cols[lv].some((b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ);
const badC = COLLECTIBLES.filter((c) => !zoneAt(c.lv, c.x, c.z));
check('Every collectible is inside a zone', badC.length === 0, badC.map((c) => c.id).join(','));
const badT = TRINKET_SPOTS.filter(([lv, x, z]) => !zoneAt(lv, x, z) || inProp(lv, x, z));
check('Every trinket spot is reachable (in a zone, not inside furniture)', badT.length === 0, JSON.stringify(badT));
const badN = GARY_EDGES.filter(([a, b]) => blocked('basement', GARY_NODES[a][0], GARY_NODES[a][2], GARY_NODES[b][0], GARY_NODES[b][2], {}, { pad: 0.1 }));
check('Gary\'s waypoint graph never passes through walls', badN.length === 0, JSON.stringify(badN));
check('Walls block line of sight (main room to library through the wall)', blocked('surface', 0, -10, -14, -10, {}));
check('Open doorway allows line of sight (main room to library through arch)', !blocked('surface', -3, -7, -12, -7, {}));
check('Closed staff door blocks movement', blocked('surface', -6, 7, -10, 7, { staff: false }));
check('Open staff door allows movement', !blocked('surface', -6, 7, -10, 7, { staff: true }));
check('Windows block movement but not sight', blocked('surface', 5.5, -11, 5.5, -14, {}) && !blocked('surface', 5.5, -11, 5.5, -14, {}, { opaque: true }));
check('Spawn points are in the main room', zoneAt('surface', 0, -6).id === 'main_room');
check('Level math: level 1 at 0 XP, level 2 at 100 XP, level 3 at 300 XP', levelForXp(0) === 1 && levelForXp(100) === 2 && levelForXp(299) === 2 && levelForXp(300) === 3);
check('Daily challenges: three picked deterministically per day', dailyChallengeIds('2026-11-14').length === 3 && dailyChallengeIds('2026-11-14').join() === dailyChallengeIds('2026-11-14').join());
check('Permissions: moderator can kick, cannot give coins', can('MODERATOR', 'kick') && !can('MODERATOR', 'currency'));
check('Permissions: admin opens vault, cannot change roles', can('ADMIN', 'vault') && !can('ADMIN', 'roles'));
check('Permissions: staff cannot act on staff; nobody acts on owner', !canActOn('STAFF', 'STAFF') && !canActOn('ADMIN', 'OWNER') && canActOn('OWNER', 'ADMIN'));
// VR hands stop at walls: main room (x=0) reaching west into the library wall at x=-8
const reachWall = reachFraction('surface', -7.5, -10, -8.6, -10, {}, 0.055);
check('Hand reach stops at a wall', reachWall < 1 && -7.5 + (-1.1 * reachWall) > -8.0, reachWall.toFixed(3));
check('Hand reach in open space is not clamped', reachFraction('surface', 0, -6, 0.6, -6.5, {}, 0.055) === 1);
check('Hand reach stops at a closed door, passes an open one', reachFraction('surface', -7.4, 7, -8.6, 7, { staff: false }, 0.055) < 1 && reachFraction('surface', -7.4, 7, -8.6, 7, { staff: true }, 0.055) === 1);
check('Hand reach stops at window glass', reachFraction('surface', 5.5, -11.4, 5.5, -12.6, {}, 0.055) < 1);

// ---------- Owner annex, mod menu and monster controls ----------
check('Owner check needs ID 0 AND the OWNER role', isOwner(0, 'OWNER') && !isOwner(1, 'OWNER') && !isOwner(0, 'ADMIN') && !isOwner('0', 'OWNER'));
check('Only the Owner has the ownerMenu permission', can('OWNER', 'ownerMenu') && !can('ADMIN', 'ownerMenu') && !can('PLAYER', 'ownerMenu'));
check('Owner room sits behind the staff room wall', zoneAt('surface', -10.5, 14)?.id === 'owner_room' && zoneAt('surface', -10.5, 11)?.id === 'staff_room');
check('Owner panel is a scan door with no click-to-open interactable', DOOR_MAP.owner?.type === 'scan' && !INTERACTABLES.some((i) => i.id === 'door:owner'));
check('Closed owner panel blocks movement', blocked('surface', -10, 11.5, -10, 12.6, { owner: false }) && !blocked('surface', -10, 11.5, -10, 12.6, { owner: true }));
check('Owner eject point is inside the staff room', zoneAt('surface', TELEPORTS.owner_eject.x, TELEPORTS.owner_eject.z)?.id === 'staff_room');
const scanIt = INTERACTABLES.find((i) => i.id === 'owner_scanner');
check('Face scanner is reachable from the staff room', !!scanIt && zoneAt('surface', scanIt.x, scanIt.z)?.id === 'staff_room');
const yardToHouse = findPath('surface', 0, 30, 0, -4, { backyard: false }, true);
check('Nav: RUN monsters path from the yard into the house through the back door', !!yardToHouse && yardToHouse.doors.includes('backyard'), yardToHouse && yardToHouse.doors.join(','));
check('Nav: without RUN a closed back door stops the path', !findPath('surface', 0, 30, 0, -4, { backyard: false }, false));
check('Nav: nothing paths through the Owner panel', !findPath('surface', -10.5, 10, -10.5, 14.5, { staff: true }, true));
const agent = { x: 0, z: 30, ry: 0 };
let opened = [];
for (let i = 0; i < 400; i++) navStep(agent, 0, -4, 3, 0.05, { lv: 'surface', doors: Object.fromEntries(opened.map((d) => [d, true])), canOpen: true, onDoor: (d) => opened.push(d) });
check('Nav: a RUN monster walks into the house and opens the door on the way', Math.hypot(agent.x, agent.z + 4) < 1.2 && opened.includes('backyard'), `${agent.x.toFixed(1)},${agent.z.toFixed(1)} ${opened}`);
check('Weapons: a valid custom spec is cleaned', JSON.stringify(cleanWeapon({ kind: 'katana', size: 'L', color: 0xff0000, glow: 0x00ff00, name: 'Goat <b>Buster</b>' })) === JSON.stringify({ kind: 'katana', size: 'L', color: 0xff0000, glow: 0x00ff00, name: 'Goat bBusterb' }));
check('Weapons: unknown kinds and bad colors are rejected or fixed', cleanWeapon({ kind: 'nuke' }) === null && cleanWeapon({ kind: 'sword', color: -5, size: 'XXL' }).size === 'M');
check('Weapons: every preset is valid', WEAPON_PRESETS.every((w) => cleanWeapon(w)));

// Monster controls with a fake room
const mkRoom = () => {
  const players = new Map();
  const room = {
    players, doors: {}, emitted: [], caught: [], opened: [],
    emit(e, d) { this.emitted.push([e, d]); }, activePlayers: () => [...players.values()], award() {},
    isLooking: () => false, isAnyoneLooking: () => false,
    nearestPlayer(lv, x, z, max, filter) { let b = null, bd = max; for (const p of players.values()) { const d = Math.hypot(p.x - x, p.z - z); if (p.lv === lv && filter(p) && d < bd) { bd = d; b = p; } } return b; },
    catchPlayer(p, m) { this.caught.push([p.id, m]); p.caught = true; return true; },
    teleport(p, dest) { p.lv = dest.lv; p.x = dest.x; p.z = dest.z; },
    monsterOpenDoor(id) { this.opened.push(id); this.doors[id] = true; },
  };
  return room;
};
{
  const r = mkRoom();
  const gary = new Gary(r);
  gary.spawnAt(null);
  const p = { id: 5, lv: 'basement', x: gary.x + 2, z: gary.z, caught: false, invisible: false, away: false };
  r.players.set(5, p);
  gary.ctl.freeze = true;
  const before = [gary.x, gary.z];
  for (let i = 0; i < 40; i++) gary.update(0.05);
  check('Monster control: a frozen Gary does not move or catch', gary.x === before[0] && gary.z === before[1] && r.caught.length === 0);
  gary.ctl.freeze = false;
  gary.ctl.blind = true;
  p.x = gary.x + 0.6;
  for (let i = 0; i < 40; i++) gary.update(0.05);
  check('Monster control: a blind Gary cannot catch anyone', r.caught.length === 0);
  gary.ctl.blind = false;
  const sx = gary.x, sz = gary.z;
  const q = { id: 6, lv: 'surface', x: 0, z: -6, caught: false, invisible: false, away: false };
  r.players.set(6, q);
  gary.switchWith(q);
  check('Monster control: Switch swaps Gary and the player', gary.lv === 'surface' && gary.x === 0 && q.lv === 'basement' && q.x === sx && q.z === sz);
  gary.possess(true);
  check('Shapeshifter: a possessed Gary is hidden from everyone', gary.state().s === 0);
  gary.possess(false);
}
{
  const r = mkRoom();
  const fred = new Fredrick(r);
  fred.clock = () => hm(12, 0); // daytime: normally asleep
  const victim = { id: 7, lv: 'surface', x: 0, z: -6, caught: false, invisible: false, away: false };
  r.players.set(7, victim);
  fred.ctl.target = 7;
  fred.ctl.run = true;
  fred.wakeForOwner();
  let caughtAt = -1;
  for (let i = 0; i < 20 * 60 && caughtAt < 0; i++) { fred.update(0.05); if (r.caught.length) caughtAt = i; }
  check('Monster control: Target + RUN sends Fredrick into the house after the player', caughtAt >= 0 && r.caught[0][0] === 7, `step ${caughtAt}, at ${fred.x.toFixed(1)},${fred.z.toFixed(1)} ${fred.state}`);
  check('Monster control: RUN opened the back door on the way', r.opened.includes('backyard'), r.opened.join(','));
  fred.possess(true);
  check('Shapeshifter: a possessed Fredrick is inactive', !fred.active && fred.state_().st === 'possessed');
}

console.log(`\n${pass}/${pass + fail} unit checks passed`);
process.exit(fail ? 1 : 0);

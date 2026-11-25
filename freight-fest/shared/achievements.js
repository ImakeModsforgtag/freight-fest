// Achievements and daily challenges. Unlock logic lives on the server only.
export const ACHIEVEMENTS = [
  { id: 'welcome_home', name: 'Welcome Home', desc: 'Join your first room.', xp: 25, coins: 25 },
  { id: 'explore_backyard', name: 'Fresh Air', desc: 'Step into the backyard.', xp: 40, coins: 30 },
  { id: 'visit_shed', name: 'Shed Happens', desc: 'Visit the old shed.', xp: 50, coins: 40 },
  { id: 'explore_basement', name: 'Down Below', desc: 'Explore the basement.', xp: 50, coins: 40 },
  { id: 'night_owl', name: 'Night Owl', desc: 'Be in the backyard while Fredrick is awake.', xp: 75, coins: 60 },
  { id: 'survive_fredrick', name: 'Outran the Goat', desc: 'Escape a Fredrick chase.', xp: 150, coins: 120 },
  { id: 'caught_fredrick', name: 'Goat Food', desc: 'Get caught by Fredrick.', xp: 30, coins: 0, secret: true },
  { id: 'caught_gary', name: 'Hugged by Gary', desc: 'Get caught by Gary.', xp: 30, coins: 0, secret: true },
  { id: 'witness_watcher', name: 'Something Is Watching', desc: 'Witness the Watcher.', xp: 120, coins: 100, reward: 'watcher_eyes' },
  { id: 'discover_bookshelf', name: 'Between the Books', desc: 'Discover the secret bookshelf room.', xp: 150, coins: 150, secret: true },
  { id: 'open_cabinet', name: 'Locked Away', desc: 'Open the locked cabinet in the secret room.', xp: 120, coins: 150, secret: true, reward: 'bookworm_glasses' },
  { id: 'find_bunker', name: 'Deep Secrets', desc: 'Find the underground bunker.', xp: 250, coins: 250, secret: true },
  { id: 'bunker_vault', name: 'Specimen Vault', desc: 'Open the bunker\'s secret vault.', xp: 300, coins: 400, secret: true, reward: 'goat_skull_mask' },
  { id: 'gary_revenge_survivor', name: 'Gary\'s Revenge Survivor', desc: 'Survive Gary\'s Revenge without being caught.', xp: 200, coins: 200, reward: 'golden_koala' },
  { id: 'gary_spotter', name: 'I See You, Gary', desc: 'Spot Gary up close during Gary\'s Revenge.', xp: 100, coins: 80, secret: true },
  { id: 'collector_5', name: 'Pack Rat', desc: 'Find 5 hidden collectibles.', xp: 100, coins: 100 },
  { id: 'collector_all', name: 'Curator of Curiosities', desc: 'Find all 12 hidden collectibles.', xp: 400, coins: 500 },
  { id: 'secret_drawing', name: 'Crayon Prophecy', desc: 'Find a secret drawing in the basement.', xp: 80, coins: 60, secret: true },
  { id: 'lore_hunter', name: 'Lore Hunter', desc: 'Read 8 different notes.', xp: 150, coins: 120 },
  { id: 'generous', name: 'Make It Rain', desc: 'Hit another player with the Gold Blaster.', xp: 30, coins: 0 },
  { id: 'first_purchase', name: 'Retail Therapy', desc: 'Buy something from the Shop.', xp: 30, coins: 0 },
  { id: 'blackout', name: 'Lights Out', desc: 'Experience a power outage.', xp: 40, coins: 30 },
  { id: 'photographer', name: 'Photographic Evidence', desc: 'Photograph a monster with the camera.', xp: 120, coins: 100 },
  { id: 'level_5', name: 'Settling In', desc: 'Reach level 5.', xp: 0, coins: 200 },
  { id: 'level_10', name: 'House Regular', desc: 'Reach level 10.', xp: 0, coins: 500 },
  { id: 'staff_vault', name: 'Keys to the Vault', desc: 'Open the staff vault.', xp: 100, coins: 0, secret: true },
];

export const ACH_MAP = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));

// Daily challenge pool. Three are picked each day (same for everyone, seeded by date).
export const CHALLENGES = [
  { id: 'trinkets', name: 'Find 5 hidden trinkets', goal: 5 },
  { id: 'basement', name: 'Explore the basement', goal: 1 },
  { id: 'shed', name: 'Visit the shed', goal: 1 },
  { id: 'survive_fredrick', name: 'Survive a Fredrick chase', goal: 1 },
  { id: 'secret_drawing', name: 'Find a secret drawing', goal: 1 },
  { id: 'bookshelf', name: 'Discover the bookshelf room', goal: 1 },
  { id: 'bunker', name: 'Enter the underground bunker', goal: 1 },
  { id: 'watcher', name: 'Witness the Watcher', goal: 1 },
  { id: 'notes', name: 'Read 3 notes', goal: 3 },
  { id: 'backyard_trips', name: 'Enter the backyard 3 times', goal: 3 },
];
export const CHALLENGE_MAP = Object.fromEntries(CHALLENGES.map((c) => [c.id, c]));
export const CHALLENGE_REWARD = { xp: 100, coins: 150 };
export const DAILY_COUNT = 3;

// Deterministic per-day pick so every player gets the same three challenges.
export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function dailyChallengeIds(dayKey) {
  const rnd = seededRandom(hashString('challenges:' + dayKey));
  const pool = CHALLENGES.map((c) => c.id);
  const out = [];
  while (out.length < DAILY_COUNT && pool.length) {
    out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  }
  return out;
}

// Progression math shared by server (authoritative) and client (display only).
export const MAX_LEVEL = 100;

// Total XP needed to REACH level L. Level 2 = 100xp, level 3 = 300xp, level 4 = 600xp ...
export function xpForLevel(L) {
  return 50 * (L - 1) * L;
}

export function levelForXp(xp) {
  let L = 1;
  while (L < MAX_LEVEL && xpForLevel(L + 1) <= xp) L++;
  return L;
}

export const TITLES = [
  [1, 'Newcomer'],
  [3, 'Wanderer'],
  [5, 'Explorer'],
  [8, 'Ghost Hunter'],
  [12, 'Night Stalker'],
  [16, 'Veteran'],
  [20, 'Legend of Freight Fest'],
];

export function titleForLevel(L) {
  let t = TITLES[0][1];
  for (const [lv, name] of TITLES) if (L >= lv) t = name;
  return t;
}

// Exclusive reward cosmetics unlocked by reaching a level.
export const LEVEL_REWARDS = {
  5: 'explorer_hat',
  10: 'veteran_cape',
  15: 'night_stalker_mask',
  20: 'legend_crown',
};

export function levelUpCoins(L) {
  return 50 + 25 * L;
}

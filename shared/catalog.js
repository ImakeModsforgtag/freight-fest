// Every item in Freight Fest. The server seeds this into the `items` table on boot and
// validates every purchase / equip against it. Each item has a procedural 3D model on the
// client (public/js/cosmetics.js) keyed by `model`.
//
// slot: head | back | body | hands | aura | armor | tool
// shop: true  -> sold in the Shop for `price` gold
// minRole     -> staff-only item (server enforces)
// source      -> how a non-shop item is obtained

const I = (id, name, slot, price, desc, extra = {}) => ({
  id, name, slot, price, desc, shop: true, rarity: 'common', model: id, ...extra,
});

export const ITEMS = [
  // HEAD
  I('oversized_glasses', 'Oversized Glasses', 'head', 150, 'Comically huge round glasses. See the horror in high definition.'),
  I('bunny_ears', 'Bunny Ears', 'head', 200, 'Floppy pink bunny ears. Fredrick finds them insulting.'),
  I('devil_horns', 'Devil Horns', 'head', 300, 'Little red horns. Match the locals.', { rarity: 'rare' }),
  I('pumpkin_head', 'Pumpkin Head', 'head', 450, 'A carved jack-o-lantern with a flickering candle inside.', { rarity: 'rare' }),
  I('glowing_crown', 'Glowing Crown', 'head', 1200, 'A crown that glows with ghostly light.', { rarity: 'epic' }),
  I('top_hat', 'Top Hat', 'head', 350, 'A dusty top hat from the previous owner\'s closet.'),
  I('cat_ears', 'Cat Ears', 'head', 200, 'Black cat ears. Nine lives not included.'),
  I('ghost_hood', 'Ghost Hood', 'head', 400, 'A tattered white sheet hood with eye holes.', { rarity: 'rare' }),

  // BACK
  I('mini_backpack', 'Mini Backpack', 'back', 150, 'A tiny canvas backpack for tiny supplies.'),
  I('dragon_wings', 'Dragon Wings', 'back', 1500, 'Leathery wings that flap slowly when you move.', { rarity: 'epic' }),
  I('glowing_cape', 'Glowing Cape', 'back', 900, 'A cape lined with soft glowing thread.', { rarity: 'rare' }),
  I('skeleton_backpack', 'Skeleton Backpack', 'back', 500, 'A ribcage you wear as a backpack. Spooky AND practical.', { rarity: 'rare' }),
  I('tiny_stuffed_animal', 'Tiny Stuffed Koala', 'back', 250, 'A tiny plush koala that rides on your shoulder. It is NOT Gary. Probably.'),

  // BODY
  I('flannel_outfit', 'Flannel Outfit', 'body', 200, 'A worn red flannel shirt and jeans.'),
  I('explorer_outfit', 'Explorer Outfit', 'body', 300, 'Khaki jacket with many pockets.'),
  I('monster_costume', 'Monster Costume', 'body', 700, 'A furry green monster suit with claws.', { rarity: 'rare' }),
  I('halloween_costume', 'Skeleton Costume', 'body', 600, 'Classic glow-in-the-dark bones costume.', { rarity: 'rare' }),
  I('survivor_outfit', 'Survivor Outfit', 'body', 500, 'Patched jacket, straps, and a utility belt.'),
  I('neon_outfit', 'Neon Outfit', 'body', 800, 'Bright neon stripes. Impossible to hide in. Brave choice.', { rarity: 'rare' }),

  // HANDS
  I('glowing_gloves', 'Glowing Gloves', 'hands', 400, 'Gloves that glow a soft cyan.', { rarity: 'rare' }),
  I('skeleton_hands', 'Skeleton Hands', 'hands', 350, 'Bony white gloves.'),
  I('robot_hands', 'Robot Hands', 'hands', 600, 'Chrome robotic hands with glowing joints.', { rarity: 'rare' }),
  I('red_gloves', 'Red Gloves', 'hands', 100, 'Plain red gloves.'),
  I('blue_gloves', 'Blue Gloves', 'hands', 100, 'Plain blue gloves.'),
  I('purple_gloves', 'Purple Gloves', 'hands', 100, 'Plain purple gloves.'),
  I('yellow_gloves', 'Yellow Gloves', 'hands', 100, 'Plain yellow gloves.'),

  // TOOLS
  I('flashlight', 'Flashlight', 'tool', 100, 'A heavy metal flashlight. Fredrick hates it pointed at his eyes.'),
  I('lantern', 'Lantern', 'tool', 250, 'An old oil lantern that lights everything around you.'),
  I('toy_hammer', 'Toy Hammer', 'tool', 200, 'A squeaky toy hammer. Bonk your friends harmlessly.'),
  I('glow_stick', 'Glow Stick', 'tool', 50, 'A green glow stick. Cheap, cheerful light.'),
  I('noise_maker', 'Noise Maker', 'tool', 150, 'A party horn. Loud enough to lure Fredrick away from your friends.'),
  I('ghost_detector', 'Ghost Detector', 'tool', 500, 'Beeps faster as Gary or the Watcher get closer.', { rarity: 'rare' }),
  I('monster_radar', 'Monster Radar', 'tool', 800, 'A handheld radar showing monsters on your floor.', { rarity: 'epic' }),
  I('camera', 'Camera', 'tool', 400, 'An old instant camera. The flash startles Fredrick. Photograph a monster for an achievement.', { rarity: 'rare' }),
  I('gold_blaster', 'Gold Blaster', 'tool', 0, 'A harmless blaster that showers another player with 100 gold coins.', { shop: false, source: 'starter', rarity: 'epic' }),

  // STAFF EXCLUSIVE (free for staff, server-checked)
  I('staff_kick_hammer', 'Staff Kick Hammer', 'tool', 0, 'Black hammer with a glowing green head. Hit a player to kick them from the lobby.', { shop: false, minRole: 'STAFF', source: 'staff', rarity: 'staff' }),
  I('staff_hammer_skin', 'Neon Kick Hammer', 'tool', 0, 'Alternate staff hammer with neon violet energy. Same kick power.', { minRole: 'STAFF', rarity: 'staff' }),
  I('staff_suit', 'Staff Uniform', 'body', 0, 'Futuristic black suit with green glowing armor, gloves, boots, cape and a floating role label.', { minRole: 'STAFF', rarity: 'staff' }),
  I('staff_cape', 'Staff Cape', 'back', 0, 'Flowing black cape with a green glowing trim.', { minRole: 'STAFF', rarity: 'staff' }),
  I('golden_staff_crown', 'Golden Staff Crown', 'head', 0, 'A gold crown engraved with STAFF.', { minRole: 'STAFF', rarity: 'staff' }),
  I('staff_gloves', 'Futuristic Staff Gloves', 'hands', 0, 'Black gloves with green circuit lines.', { minRole: 'STAFF', rarity: 'staff' }),
  I('moderator_outfit', 'Moderator Outfit', 'body', 0, 'Blue tactical outfit for moderators.', { minRole: 'MODERATOR', rarity: 'staff' }),
  I('admin_aura', 'Admin Aura', 'aura', 0, 'A slowly rotating ring of red energy around you.', { minRole: 'ADMIN', rarity: 'staff' }),

  // VAULT ARMOR (Admin + Owner only, claimed in the vault)
  I('shadow_armor', 'Shadow Armor', 'armor', 0, 'Black armor with purple glow. Ability: become invisible for 8 seconds.', { shop: false, minRole: 'ADMIN', source: 'vault', rarity: 'legendary', ability: { id: 'invisible', duration: 8, cooldown: 60 } }),
  I('phantom_armor', 'Phantom Armor', 'armor', 0, 'Ghostly white armor with blue particles. Ability: phantom form for 10 seconds.', { shop: false, minRole: 'ADMIN', source: 'vault', rarity: 'legendary', ability: { id: 'phantom', duration: 10, cooldown: 45 } }),
  I('overlord_armor', 'Overlord Armor', 'armor', 0, 'Gold and black armor. Ability: victory celebration.', { shop: false, minRole: 'ADMIN', source: 'vault', rarity: 'legendary', ability: { id: 'victory', duration: 4, cooldown: 20 } }),
  I('void_armor', 'Void Armor', 'armor', 0, 'Cosmic dark purple armor. Ability: blink 6 meters forward.', { shop: false, minRole: 'ADMIN', source: 'vault', rarity: 'legendary', ability: { id: 'blink', duration: 1, cooldown: 30 } }),
  I('guardian_armor', 'Guardian Armor', 'armor', 0, 'Silver and green armor. Ability: protective shield for 10 seconds (monsters cannot catch you).', { shop: false, minRole: 'ADMIN', source: 'vault', rarity: 'legendary', ability: { id: 'shield', duration: 10, cooldown: 60 } }),

  // REWARDS (secrets, achievements, levels)
  I('bookworm_glasses', 'Bookworm Glasses', 'head', 0, 'Found in the locked cabinet of the secret room.', { shop: false, source: 'secret', rarity: 'epic' }),
  I('goat_skull_mask', 'Goat Skull Mask', 'head', 0, 'Taken from the bunker vault. It still feels warm.', { shop: false, source: 'secret', rarity: 'legendary' }),
  I('lab_coat', 'Bloodless Lab Coat', 'body', 0, 'Dr. Freight\'s spare lab coat from the bunker vault.', { shop: false, source: 'secret', rarity: 'epic' }),
  I('watcher_eyes', 'Watcher Eyes', 'head', 0, 'Two glowing eyes that float above your head. Earned by witnessing the Watcher.', { shop: false, source: 'achievement', rarity: 'epic' }),
  I('golden_koala', 'Golden Gary Plush', 'back', 0, 'A golden Gary plush. Earned by surviving Gary\'s Revenge.', { shop: false, source: 'achievement', rarity: 'legendary' }),
  I('explorer_hat', 'Explorer Hat', 'head', 0, 'Reach level 5.', { shop: false, source: 'level', rarity: 'rare' }),
  I('veteran_cape', 'Veteran Cape', 'back', 0, 'Reach level 10.', { shop: false, source: 'level', rarity: 'epic' }),
  I('night_stalker_mask', 'Night Stalker Mask', 'head', 0, 'Reach level 15.', { shop: false, source: 'level', rarity: 'epic' }),
  I('legend_crown', 'Legend Crown', 'head', 0, 'Reach level 20.', { shop: false, source: 'level', rarity: 'legendary' }),
];

export const ITEM_MAP = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
export const SLOTS = ['head', 'back', 'body', 'hands', 'aura', 'armor', 'tool'];
export const STARTER_ITEMS = ['gold_blaster'];
export const STAFF_GRANTS = ['staff_kick_hammer'];

export const RARITY_COLORS = {
  common: '#c9c3b5', rare: '#4aa3ff', epic: '#c05cff', legendary: '#ffb02e', staff: '#38e070',
};

// Every item in Freight Fest. The server seeds this into the `items` table on boot and
// validates every purchase / equip against it. Each item has a procedural 3D model on the
// client (public/js/cosmetics.js) keyed by `model`.
//
// slot: head | face | back | body | hands | aura | companion | trail | armor | tool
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
  I('miner_helmet', 'Miner Helmet', 'head', 150, 'A dented yellow hard hat with a working lamp on the front.'),
  I('vhs_head', 'VHS Head', 'head', 950, 'Your head is an old TV that only plays static. Please be kind, rewind.', { rarity: 'epic' }),
  I('conductor_cap', 'Conductor Cap', 'head', 180, 'Navy cap with a brass FREIGHT badge. All aboard.'),
  I('beanie', 'Night Shift Beanie', 'head', 120, 'A warm knit beanie for cold nights in the yard.'),
  I('cowboy_hat', 'Cowboy Hat', 'head', 260, 'A wide brimmed leather hat. Yeehaw, quietly.'),
  I('wizard_hat', 'Wizard Hat', 'head', 520, 'A tall starry hat. Spells not included.', { rarity: 'rare' }),
  I('traffic_cone', 'Traffic Cone', 'head', 90, 'Orange traffic cone. Fredrick will think you are road work.'),
  I('antlers', 'Antlers', 'head', 380, 'Big branching antlers. Mind the doorframes.', { rarity: 'rare' }),
  I('party_hat', 'Party Hat', 'head', 80, 'A striped paper cone hat. Every night is a party if you survive it.'),
  I('viking_helmet', 'Viking Helmet', 'head', 640, 'An iron helmet with curved horns.', { rarity: 'rare' }),
  I('astronaut_helmet', 'Astronaut Helmet', 'head', 900, 'A glass bubble helmet with a gold visor rim.', { rarity: 'epic' }),
  I('chef_hat', 'Chef Hat', 'head', 140, 'A tall white toque. Something smells good in the basement.'),

  // FACE
  I('plague_mask', 'Plague Mask', 'face', 520, 'A long beaked leather mask with brass goggles.', { rarity: 'rare' }),
  I('broken_doll', 'Broken Doll Face', 'face', 400, 'A cracked porcelain doll face with painted cheeks.', { rarity: 'rare' }),
  I('hockey_mask', 'Hockey Mask', 'face', 350, 'A scuffed white goalie mask with red marks.'),
  I('gas_mask', 'Gas Mask', 'face', 450, 'Rubber gas mask with round lenses and a filter can.', { rarity: 'rare' }),
  I('clown_nose', 'Clown Nose', 'face', 60, 'A squishy red nose. Honk.'),
  I('fake_mustache', 'Fake Mustache', 'face', 90, 'A magnificent fake mustache. Nobody will recognize you.'),
  I('cool_shades', 'Cool Shades', 'face', 160, 'Dark sunglasses. You can barely see the monsters, which helps.'),
  I('eye_patch', 'Eye Patch', 'face', 110, 'A black leather eye patch. Arr.'),
  I('bandit_mask', 'Bandit Mask', 'face', 140, 'A black domino mask, like a raccoon on a heist.'),
  I('goat_mask', 'Goat Mask', 'face', 1100, 'A furry goat face with little horns. Fredrick takes this very personally.', { rarity: 'epic' }),

  // BACK
  I('mini_backpack', 'Mini Backpack', 'back', 150, 'A tiny canvas backpack for tiny supplies.'),
  I('dragon_wings', 'Dragon Wings', 'back', 1500, 'Leathery wings that flap slowly when you move.', { rarity: 'epic' }),
  I('glowing_cape', 'Glowing Cape', 'back', 900, 'A cape lined with soft glowing thread.', { rarity: 'rare' }),
  I('skeleton_backpack', 'Skeleton Backpack', 'back', 500, 'A ribcage you wear as a backpack. Spooky AND practical.', { rarity: 'rare' }),
  I('tiny_stuffed_animal', 'Tiny Stuffed Koala', 'back', 250, 'A tiny plush koala that rides on your shoulder. It is NOT Gary. Probably.'),
  I('glowstick_pack', 'Glowstick Pack', 'back', 360, 'A backpack bristling with glowing sticks in every color.', { rarity: 'rare' }),
  I('rail_pack', 'Rail Pack', 'back', 180, 'Canvas rail worker pack with a coiled rope and a lantern hook.'),
  I('shadow_cloak', 'Shadow Cloak', 'back', 640, 'A long tattered black cloak that drifts behind you.', { rarity: 'rare' }),
  I('teddy_backpack', 'Teddy Backpack', 'back', 300, 'A worn teddy bear backpack with one button eye.'),
  I('angel_wings', 'Angel Wings', 'back', 1300, 'Soft white feathered wings with a faint glow.', { rarity: 'epic' }),
  I('bat_wings', 'Bat Wings', 'back', 700, 'Small leathery bat wings that twitch when you move.', { rarity: 'rare' }),
  I('jetpack', 'Broken Jetpack', 'back', 1100, 'Twin tank jetpack that sputters little flames. Does not fly. We checked.', { rarity: 'epic' }),
  I('guitar', 'Old Guitar', 'back', 450, 'An acoustic guitar slung on your back for campfire songs.'),

  // BODY
  I('flannel_outfit', 'Flannel Outfit', 'body', 200, 'A worn red flannel shirt and jeans.'),
  I('explorer_outfit', 'Explorer Outfit', 'body', 300, 'Khaki jacket with many pockets.'),
  I('monster_costume', 'Monster Costume', 'body', 700, 'A furry green monster suit with claws.', { rarity: 'rare' }),
  I('halloween_costume', 'Skeleton Costume', 'body', 600, 'Classic glow-in-the-dark bones costume.', { rarity: 'rare' }),
  I('survivor_outfit', 'Survivor Outfit', 'body', 500, 'Patched jacket, straps, and a utility belt.'),
  I('neon_outfit', 'Neon Outfit', 'body', 800, 'Bright neon stripes. Impossible to hide in. Brave choice.', { rarity: 'rare' }),
  I('freight_uniform', 'Freight Uniform', 'body', 200, 'Orange hi vis vest over a grey work shirt. Official Freight Fest night crew.'),
  I('ghost_hunter', 'Ghost Hunter', 'body', 480, 'Tan jumpsuit with a proton pack style harness and lots of gadgets.', { rarity: 'rare' }),
  I('hazmat_suit', 'Hazmat Suit', 'body', 680, 'A yellow full body hazmat suit with black boots and tape seams.', { rarity: 'rare' }),
  I('mascot_costume', 'Mascot Costume', 'body', 1050, 'A fuzzy purple mascot suit with a big belly and floppy feet. Creepy at night.', { rarity: 'epic' }),
  I('frozen_explorer', 'Frozen Explorer', 'body', 560, 'A frosty parka with a fur hood trim and icicles on the sleeves.', { rarity: 'rare' }),
  I('conductor_uniform', 'Conductor Uniform', 'body', 340, 'Navy double breasted coat with brass buttons and a pocket watch chain.'),
  I('night_janitor', 'Night Janitor', 'body', 260, 'Grey coveralls with a name tag, a key ring and a mop bucket attitude.'),
  I('scarecrow', 'Scarecrow', 'body', 520, 'Patched burlap and straw sticking out of every seam.', { rarity: 'rare' }),
  I('yellow_raincoat', 'Yellow Raincoat', 'body', 300, 'A shiny yellow raincoat and rubber boots. Very horror movie.'),
  I('plague_doctor', 'Plague Doctor Robe', 'body', 760, 'A long black waxed robe with a leather belt and pouches.', { rarity: 'rare' }),
  I('astronaut_suit', 'Astronaut Suit', 'body', 1200, 'A white space suit with patches, hoses and a chest control panel.', { rarity: 'epic' }),
  I('pajamas', 'Pajamas', 'body', 120, 'Blue striped pajamas. You were NOT ready for tonight.'),
  I('tuxedo', 'Tuxedo', 'body', 650, 'A sharp black tuxedo with a bow tie. Dressed for the end.', { rarity: 'rare' }),
  I('firefighter', 'Firefighter Gear', 'body', 580, 'Heavy tan turnout coat with reflective stripes.', { rarity: 'rare' }),
  I('creepy_clown', 'Creepy Clown', 'body', 900, 'A baggy polka dot clown suit with a ruffled collar and big buttons.', { rarity: 'epic' }),
  I('cowboy_outfit', 'Cowboy Outfit', 'body', 420, 'Leather vest, bandana, belt buckle and boots.'),
  I('ninja_suit', 'Ninja Suit', 'body', 600, 'All black wraps with a red sash. Perfect for hiding from Fredrick.', { rarity: 'rare' }),
  I('letterman_jacket', 'Letterman Jacket', 'body', 380, 'A varsity jacket with a big F on the chest.'),
  I('sweater_vest', 'Sweater Vest', 'body', 150, 'A cozy argyle sweater vest over a collared shirt.'),

  // HANDS
  I('glowing_gloves', 'Glowing Gloves', 'hands', 400, 'Gloves that glow a soft cyan.', { rarity: 'rare' }),
  I('skeleton_hands', 'Skeleton Hands', 'hands', 350, 'Bony white gloves.'),
  I('robot_hands', 'Robot Hands', 'hands', 600, 'Chrome robotic hands with glowing joints.', { rarity: 'rare' }),
  I('red_gloves', 'Red Gloves', 'hands', 100, 'Plain red gloves.'),
  I('blue_gloves', 'Blue Gloves', 'hands', 100, 'Plain blue gloves.'),
  I('purple_gloves', 'Purple Gloves', 'hands', 100, 'Plain purple gloves.'),
  I('yellow_gloves', 'Yellow Gloves', 'hands', 100, 'Plain yellow gloves.'),
  I('green_gloves', 'Green Gloves', 'hands', 100, 'Plain green gloves.'),
  I('white_gloves', 'White Gloves', 'hands', 150, 'Clean white cartoon gloves.'),
  I('work_gloves', 'Work Gloves', 'hands', 120, 'Tan leather work gloves, worn soft.'),
  I('claw_gloves', 'Claw Gloves', 'hands', 480, 'Furry monster gloves with long claws.', { rarity: 'rare' }),
  I('gold_gloves', 'Gold Gloves', 'hands', 900, 'Shiny solid gold gloves. Very heavy, very rich.', { rarity: 'epic' }),
  I('skeleton_gloves', 'Bone Gloves', 'hands', 260, 'Black gloves with glowing bone prints.'),

  // AURA
  I('flickering_halo', 'Flickering Halo', 'aura', 1500, 'A halo above your head that buzzes and flickers like an old fluorescent tube.', { rarity: 'legendary' }),
  I('firefly_swarm', 'Firefly Swarm', 'aura', 700, 'Little glowing fireflies drift around you.', { rarity: 'rare' }),
  I('rain_cloud', 'Rain Cloud', 'aura', 650, 'A small grey cloud that follows you and drizzles. Relatable.', { rarity: 'rare' }),
  I('ghost_orbs', 'Ghost Orbs', 'aura', 800, 'Pale orbs that orbit you slowly.', { rarity: 'epic' }),
  I('snow_aura', 'Snow Flurry', 'aura', 500, 'Snowflakes swirl around you all year.'),

  // COMPANIONS (float beside you)
  I('haunted_lantern', 'Haunted Lantern', 'companion', 700, 'A lantern that floats beside you with a little ghost flame inside.', { rarity: 'rare' }),
  I('ghost_buddy', 'Ghost Buddy', 'companion', 900, 'A tiny friendly ghost that bobs along with you.', { rarity: 'epic' }),
  I('crow_companion', 'Crow', 'companion', 600, 'A black crow that hovers by your shoulder and judges everyone.', { rarity: 'rare' }),
  I('bat_companion', 'Pet Bat', 'companion', 550, 'A small bat that flutters next to you.', { rarity: 'rare' }),
  I('pumpkin_spirit', 'Pumpkin Spirit', 'companion', 480, 'A little floating jack o lantern with a grin.'),
  I('glow_wisp', 'Glow Wisp', 'companion', 750, 'A drifting blue wisp of light.', { rarity: 'rare' }),
  I('rubber_duck', 'Rubber Duck', 'companion', 150, 'A floating rubber duck. Squeak.'),
  I('mini_ufo', 'Mini UFO', 'companion', 1250, 'A tiny flying saucer with a tractor beam. It is watching too.', { rarity: 'epic' }),

  // TRAILS (left behind as you walk)
  I('ghostly_trail', 'Ghostly Trail', 'trail', 600, 'Pale ghostly wisps trail behind you.', { rarity: 'rare' }),
  I('ember_trail', 'Ember Trail', 'trail', 700, 'Glowing embers drift up from your footsteps.', { rarity: 'rare' }),
  I('bubble_trail', 'Bubble Trail', 'trail', 300, 'Soap bubbles float behind you.'),
  I('muddy_footprints', 'Muddy Footprints', 'trail', 250, 'You leave muddy footprints everywhere. The house hates you.'),
  I('star_trail', 'Star Trail', 'trail', 800, 'Tiny golden stars sparkle behind you.', { rarity: 'epic' }),
  I('leaf_trail', 'Autumn Leaves', 'trail', 350, 'Orange and red leaves swirl behind you.'),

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
export const SLOTS = ['head', 'face', 'back', 'body', 'hands', 'aura', 'companion', 'trail', 'armor', 'tool'];
export const SLOT_NAMES = {
  head: 'Head', face: 'Face', back: 'Back', body: 'Outfit', hands: 'Hands', aura: 'Aura', companion: 'Pet', trail: 'Trail', armor: 'Armor', tool: 'Tool',
};
export const STARTER_ITEMS = ['gold_blaster'];
export const STAFF_GRANTS = ['staff_kick_hammer'];

export const RARITY_COLORS = {
  common: '#c9c3b5', rare: '#4aa3ff', epic: '#c05cff', legendary: '#ffb02e', staff: '#38e070',
};

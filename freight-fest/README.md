# FREIGHT FEST

A browser based VR multiplayer horror game. Desktop browsers and Meta Quest 3 (WebXR) play together in the same rooms, through one public link, with no app install and no Claude account needed.

- **Frontend:** Three.js + WebXR (served from `/public`, three.js served from `node_modules`)
- **Backend:** Node.js + Express + Socket.IO, fully server-authoritative (`/server`)
- **Database:** PostgreSQL (Render PostgreSQL in production) with migrations (`/server/migrations`)
- **Hosting:** one Render Web Service (game + multiplayer server on the same domain) + one Render PostgreSQL database, defined in `render.yaml`

---

## What is in the game

| Area | What you will find |
|---|---|
| Main room (spawn) | Fireplace, couches, broken TV, grandfather clock (real server time), bulletin board, large live leaderboard, the old computer |
| Old computer | Create public or private rooms, join by code, browse public rooms, quick play, friends (search, request, accept, invite, join), profile, leaderboard with report buttons |
| Library | A red book hidden on the bookshelf opens the **secret bookshelf room** (strange computer, locked cabinet, notes, collectible) |
| Staff Room | Heavy metal door with keypad, glowing STAFF sign, staff panel terminal, display cases, staff costume |
| Staff Vault | ADMIN and OWNER only. Five armor sets with abilities: Shadow (invisibility), Phantom (ghost form), Overlord (victory celebration), Void (blink teleport), Guardian (shield, monsters cannot catch you) |
| Shop ("Provisions, for the night shift") | Violet brick shop with neon signs, buzzing fluorescent tubes and a shopkeeper whose head only turns when you are not looking. 108 items for sale: 25 outfits on mannequins (complete looks), glass cases, a hat shelf, pets in jars, a tool rack and a featured stage. Walk up to any display and inspect it to open the shop on that item. Two fitting rooms where a double of you shows off whatever you have equipped |
| Playroom | Toys, toy chest note, music box collectible |
| Basement | Storage shelves (Gary's home), drawing storage (boxes of children's drawings, some secret), boiler room with a rusty panel keypad |
| Underground bunker | Behind the boiler room panel. Labs, storage, research rooms, control room with live security monitors, property map, specimen vault |
| Backyard | Dead grass, fog, dead trees, broken fence, rusty swing set, trampoline (Fredrick's lair), muddy path, old shed with a flashlight and clues |

**Monsters (all decided on the server, identical for everyone in a room):**
- **Gary** the stuffed koala moves only when nobody in the room is looking at him (server checks every player's view cone and line of sight). Freezes, animations stop, the moment anyone looks. Gets you if you never look back.
- **Fredrick** the half-goat demon (sculpted goat skull, slit-pupil eyes that glow in the dark, ridged horns, ribcage, shaggy fur, digitigrade legs with cloven hooves, full walk / stalk / chase / crawl animation) crawls out from under the trampoline at **7:30 PM** and goes back under at **8:00 AM** on the server clock (timezone set by `GAME_TIMEZONE`, default Pacific). Wanders, investigates noises, stares, chases, searches the shed, flinches from flashlights and camera flashes.
- **The Watcher** appears rarely: outside windows, behind trees, by the fence, at the end of dark hallways. Never chases. Vanishes when approached. Footsteps behind you stop when you turn around.

**VR hands:** realistic skinned hands with fingernails and jacket sleeves. Fingers follow the grip and trigger, the thumb lifts off the buttons and the index finger points when you let go of the trigger (Quest touch sensors). Hands stop at walls, windows, closed doors, the floor and the ceiling, both on your screen and for everyone else (the server clamps them too). Hand mesh: generic-hand from @webxr-input-profiles/assets (MIT, see `public/models/hands/LICENSE.md`).

**Cosmetic slots:** Outfit, Hat, Mask, Back, Gloves, Aura, Pet (floats beside you), Trail (left behind as you walk), plus Tool and vault Armor.

**Random synced events:** Power Outage, Gary Disappearance, Fredrick's Visit, Boiler Failure, The Knocking, The Watcher, and the rare Gary's Revenge.

**Progression:** levels and XP, gold coins, 26 achievements (some secret), 3 daily challenges, 12 hidden collectibles, daily trinkets, lore notes, level-reward cosmetics, titles.

**Staff system:** OWNER (gold), ADMIN (red), MODERATOR (blue), STAFF (green). Staff panel with currency, monster spawning at chosen locations, events, player search, roles, kick, mute, ban, announcements, active rooms, restarts, reports, staff logs and activity logs. Staff Kick Hammer (black with glowing green energy, kicks whoever it hits, never its owner, every kick logged). Staff uniform with a floating label that always shows the real server role.

**Voice chat + voice changer:** positional voice chat (players sound louder when close) with a speaker icon over whoever is talking and a live mic meter in the corner of your screen. Open **Menu → Voice** (or press **V**) to turn it on, mute, test your mic with "Hear myself", and pick a voice: Normal, Deep, Chipmunk, Robot, Monster, Demon, Alien, Walkie Talkie, Cave Echo, Ghost, Underwater or Goat, plus a Pitch slider and an Effect strength slider. The effect is applied on your own device before your voice is sent, so everyone in the room hears it. Voice chat turns itself back on next time if you left it on.

**Owner secret room (Player ID 0 only):** a hidden panel in the Staff Room's back wall, next to a face scanner. Scanning runs a "face lookup" on the server; only ID 0 with the OWNER role gets ACCESS GRANTED and the panel slides open. Anyone else gets ACCESS DENIED (logged), and anyone who slips through is thrown back out. Inside: matrix wall screens, server racks, specimen tubes with tiny Fredrick and Gary, and the OWNER console. The console unlocks the **OWNER mod menu** (a thin rounded panel with green binary rain falling behind it; press **O** on desktop or click the **right thumbstick** in VR to open it anywhere afterwards):
- **PLAYER:** Gorilla Movement (Gorilla Tag style hand locomotion in VR, jumps and double jumps on desktop), Mod Checker (server counts speeding, walking through walls, forbidden rooms, denied actions and spam for every online player), ESP (see everyone through walls, redder the more ESP and Invisibility reports they have).
- **SETTINGS:** Audio levels, Mute (your mic, other voices, game sound), Name (change it or hide it as "???"), Cosmetics (unlock every item), Jumpscare on/off.
- **MONSTER CONTROL:** for Gary or Fredrick: Target (Player), Freeze, Blind (cannot see players), RUN (faster and opens doors), Switch (trade places with a player).
- **CUSTOM WEAPONS:** Build Weapons (sword, katana, axe, war hammer, scythe, pistol, rifle, plasma blaster; size, color, glow, name; armory of 8), Choose Weapon (yours plus 4 presets), Weapon Effect (Knockback, Freeze, Banish, Confetti). Any weapon stuns monsters.
- **SHAPESHIFTER:** become Fredrick (taller, deep voice while everyone else sounds tiny, claws that scratch and shove people) or Gary (claws plus a TP gun). Getting close to people as a monster never jumpscares them; claws only scratch, and a fast swipe has to actually touch someone in VR. The real monster steps aside while you wear its shape. As Fredrick you can **pick players up and carry them anywhere** (up ladders and through hatches too): in VR grip near them, let go to drop, or swing and let go to throw; on desktop right click to grab or drop and T to throw. Press **grip + trigger** (desktop: click) while holding someone and they **explode**: that is the only Owner power that jumpscares them, then they respawn like any catch.
Every OWNER action is re-checked on the server (ID 0 and the OWNER role from the database), validated (range, line of sight, cooldowns) and written to the staff log.

**Security:** the server decides everything important. Clients cannot give themselves coins, XP, roles, items or IDs, cannot spawn monsters, cannot kick, cannot open the vault, cannot walk through walls or closed doors (movement is validated against the same map the client uses), and every request is permission checked, validated and rate limited. Passwords are hashed with bcrypt. Logins use secure httpOnly session cookies stored in PostgreSQL.

---

## IMPORTANT: claim Player ID 0 (Owner) first

The **first account ever registered** on your deployed game becomes **Player ID 0** with the **OWNER** role, permanently. The database itself enforces this (only ID 0 can ever be Owner, and ID 0 can never lose it). So:

1. Deploy.
2. Open your game link and **create your own account first**.
3. Only then send the link to friends.

---

## Deploy to Render (step by step)

### 1. Create a GitHub repository
1. Sign in at https://github.com
2. Click **+** (top right) then **New repository**.
3. Name it `freight-fest`. Public or Private both work with Render.
4. Leave "Add a README" unchecked. Click **Create repository**.

### 2. Upload the project
Pick one:

- **GitHub website (no tools needed):** on the new repo page click **uploading an existing file**, then drag in everything inside the `freight-fest` folder (all files and folders, but **not** `node_modules` or `.localdb`). Click **Commit changes**.
- **Git command line** (Windows CMD, inside the `freight-fest` folder):
  ```
  git init
  git add .
  git commit -m "Freight Fest"
  git branch -M main
  git remote add origin https://github.com/YOUR_USERNAME/freight-fest.git
  git push -u origin main
  ```

### 3. Connect GitHub to Render and deploy the Blueprint
1. Sign in at https://dashboard.render.com (sign up with GitHub is easiest).
2. Click **New +** then **Blueprint**.
3. Connect your GitHub account if asked, and choose the `freight-fest` repository.
4. Render reads `render.yaml` and shows two resources: the web service **freight-fest** and the database **freight-fest-db**. Click **Apply** (or **Deploy Blueprint**).
5. Wait for the database and the first deploy to finish (about 3 to 6 minutes). The build log ends with `Checked ... JavaScript modules: OK` and the service log shows `listening on 0.0.0.0:10000`.

### 4. Get your public game URL
Open the **freight-fest** web service in Render. The URL is at the top, like `https://freight-fest-xxxx.onrender.com`. That is the link you open and share. It uses HTTPS and secure WebSockets (WSS) automatically, which WebXR on the Quest requires.

### What the Blueprint sets up for you
| Setting | Value |
|---|---|
| Build command | `npm ci --omit=dev && npm run build` |
| Start command | `npm start` |
| Health check | `/health` |
| WebSockets | Supported automatically by Render Web Services (Socket.IO falls back to long polling if needed) |
| Database | Render PostgreSQL, private (`ipAllowList: []`, not reachable from the public internet) |

### Environment variables
Set automatically by `render.yaml`:

| Variable | Where it comes from | Purpose |
|---|---|---|
| `DATABASE_URL` | Linked from the `freight-fest-db` database (internal connection string) | PostgreSQL connection |
| `SESSION_SECRET` | Generated randomly by Render | Signs login cookies |
| `NODE_ENV` | `production` | Secure cookies, production mode |
| `NODE_VERSION` | `22` | Node.js version on Render |
| `GAME_TIMEZONE` | `America/Los_Angeles` | Fredrick's schedule and daily challenge reset |
| `PORT` | Provided by Render | The server listens on `0.0.0.0:$PORT` |

Optional (add in Render → freight-fest → Environment): `EVENT_MIN_SECONDS`, `EVENT_MAX_SECONDS` (random event spacing, default 150 to 330), `MAX_ROOMS` (default 60), `STARTING_COINS` (default 250), `BUNKER_CODE`, `BUNKER_VAULT_CODE` (only change these together with the clues in `shared/lore.js`). See `.env.example`.

### Manual setup (if you do not want to use the Blueprint)
1. Render → **New + → PostgreSQL**: name `freight-fest-db`, plan Free, region Oregon. Create.
2. Render → **New + → Web Service** → your repo. Runtime **Node**, region **the same as the database**, Build Command `npm ci --omit=dev && npm run build`, Start Command `npm start`, plan Free, Health Check Path `/health`.
3. Environment: `DATABASE_URL` = the database's **Internal Database URL**, `SESSION_SECRET` = any long random string, `NODE_ENV` = `production`, `NODE_VERSION` = `22`, `GAME_TIMEZONE` = `America/Los_Angeles`.

### How database migrations work
Every time the server starts it runs `server/migrations/*.sql` in order, each exactly once, inside a transaction, recorded in the `schema_migrations` table, protected by a PostgreSQL advisory lock. You never run anything by hand. To change the schema later, add a new file such as `002_add_something.sql`; it runs on the next deploy. (`npm run migrate` runs them manually if you ever want to.) The item catalog is re-synced from `shared/catalog.js` on every start.

---

## Playing with friends

1. Open your Render URL, log in (or create an account).
2. Everyone lands in a public house automatically. Use the **old computer** in the main room (or the menu) to:
   - **Create a private room** and read out the 6 character **room code**, or
   - **Join with a code**, or browse **public rooms**, or **Quick Play**,
   - add each other as **friends** and use **Invite** / **Join** in the Friends tab.
3. **Meta Quest 3:** open the same URL in the **Quest Browser**, log in, press **ENTER VR**.
4. **Voice chat:** Menu → Settings → Voice chat **On** (the browser asks for the microphone). Voices are positional, louder when close. It is peer to peer through public STUN servers, so a few very strict networks may not connect voice; the game itself still works.

### Controls
| | Desktop | Meta Quest 3 |
|---|---|---|
| Move | WASD (Shift to sprint) | Left stick (smooth) or right stick forward to aim a teleport |
| Look / turn | Mouse | Head + right stick (snap or smooth turning) |
| Interact | E | Trigger while pointing at something, or reach out and grip handles / books / levers |
| Use equipped item | Left click | Trigger |
| Switch tool | Q, mouse wheel, or 1 to 9 | A button |
| Grab / drop objects | E to pick up, E or G to drop | Grip to grab, release to drop |
| Armor ability | F | B button |
| Menu | Esc | X or Y button |
| Mute mic | M | Click left stick |
| Voice chat + voice changer | V | Menu (X or Y) → Voice |
| OWNER menu (ID 0, after the console) | O | Click right stick (point with the right controller, trigger to press) |
| OWNER powers | Left click: weapon or claws (Fredrick holding someone: explode), Right click: Fredrick grab/drop or Gary's TP gun, T: throw, Space: Gorilla jump | Swing a hand: blade or claws, Right trigger: gun or TP gun, Fredrick: grip a player to carry, grip + trigger to explode, push floors and walls: Gorilla Movement |

Comfort options (Menu → Settings): smooth or teleport locomotion, snap or smooth turning, snap angle, turn speed, movement speed, comfort vignette, subtitles, brightness, graphics quality (Low is the Quest default).

### Phones and tablets (touch controls)
Open the same Render link in Chrome (Android) or Safari (iPhone / iPad), log in, and tap **TAP TO PLAY**. Turn the phone sideways.

| | Phone / tablet |
|---|---|
| Move | Put your left thumb anywhere on the left side: a joystick appears under it. Push it all the way to run |
| Look / turn | Drag anywhere on the right side (Menu → Settings → mouse sensitivity also changes this) |
| Interact | Tap **E**, or just tap the thing you are looking at when the prompt shows |
| Use equipped item | **USE** |
| Drop what you hold | **DROP** (appears while you hold something), or **E** |
| Armor ability | **POWER** (appears when you wear armor; shows the cooldown) |
| Switch tool / Menu / Voice / Mic | **TOOL**, **MENU**, **VOICE**, **MIC** along the top |
| OWNER menu | Blue **OWNER** button (after you unlock it at the console). The menu is a strip on the right: scroll it with your finger |
| OWNER powers | **USE**: weapon or claws, **GRAB**/**DROP**: Fredrick carry, **THROW**, **BOOM**: explode the person you hold, **TP**: Gary's gun, **JUMP**: Gorilla Movement |

Phones start on the Low graphics setting (you can change it in Menu → Settings). Menus scroll by dragging a list up or down, and text boxes use the on-screen keyboard in the menu. If a touch screen laptop is detected as a phone (or a tablet is not), add `?touch=0` or `?touch=1` to the end of the address once; the device remembers it.

---

## Run it on your own Windows PC (optional, for testing)

Needs Node.js 20 or newer from https://nodejs.org (LTS). No PostgreSQL install is needed: `npm run local` starts a private embedded PostgreSQL stored in the `.localdb` folder.

Open the **Start menu**, type `cmd`, press **Enter**, then:

```
cd %USERPROFILE%\Downloads
tar -xf freight-fest.zip
cd freight-fest
npm install
npm run local
```

Open http://localhost:3000 in Chrome or Edge. Press **Ctrl+C** in the Command Prompt window to stop. Next time you only need:

```
cd %USERPROFILE%\Downloads\freight-fest
npm run local
```

Notes: your local database is separate from the Render one (the first local account is the local Owner). The Quest needs HTTPS for VR, so test VR on the Render URL, not on localhost from another device. If `npm run local` fails with a missing `VCRUNTIME140.dll`, install the Microsoft Visual C++ Redistributable (x64).

---

## Tests

```
npm test                         # unit tests: Fredrick's schedule, map geometry, permissions, level math, Owner room, monster controls, pathfinding, weapons
npm run build                    # syntax check of every module (also runs on Render during the build)
```

Full multiplayer integration test (needs a running server and an EMPTY database, because it registers the first accounts):

```
set BASE=http://localhost:3000
set PHASE=1
node test/run.js
```
Restart the server, then run it again with `set PHASE=2` to verify everything persisted.

Shop, fitting room and VR hand checks (run after phase 1):
```
node test/shop.js
```

The phone touch controls were checked in headless Chrome pretending to be an Android phone (joystick, running, look drag, two thumbs at once, buttons, menu scrolling, the OWNER menu strip, Fredrick's GRAB button, the portrait warning). That emulation is not the same as a real phone, so try it on your own phone too.

---

## Render free tier limits (good to know)

- A free web service **sleeps after 15 minutes with no visitors** and takes about **a minute to wake** on the next visit. The page shows a "cannot reach the server" message while it wakes; refresh after a minute. Paid instances do not sleep.
- A **free Render PostgreSQL database expires 30 days after it is created**, with a 14 day grace period to upgrade before Render deletes it (and all accounts). To keep player data long term, upgrade the database to a paid plan in Render before then.
- Only one free PostgreSQL database is allowed per Render workspace.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Build fails | Open the Render deploy log. `npm run build` prints the file and line of any syntax error. |
| Page says "Server is not configured: DATABASE_URL is missing" | Link the database (Blueprint does this). In the manual setup, add `DATABASE_URL`. |
| `/health` returns `"db": false` | The database is still starting, expired, or the service and database are in different regions. |
| Logged out after every deploy | `SESSION_SECRET` must stay the same between deploys (the Blueprint keeps it). |
| ENTER VR is greyed out | Use the Quest Browser on the HTTPS Render URL. |
| Voice chat silent | Both players must turn Voice chat on and allow the microphone. |

---

## Project structure

```
render.yaml              Render Blueprint (web service + PostgreSQL)
package.json             scripts: start, build, test, local, migrate
server/
  index.js               Express + Socket.IO entry, health check, security headers, sessions
  config.js              environment variables
  db.js                  PostgreSQL pool, transactions, migration runner
  migrations/001_init.sql  full schema (players, staff_roles, items, inventory, purchases,
                         coin_transactions, friendships, reports, achievements, discoveries,
                         daily_progress, stats, staff_logs, activity_logs, game_settings, sessions)
  migrations/002_owner.sql ESP and Invisibility report categories, the Owner's saved weapons
  auth.js                register / login / logout (bcrypt, rate limited)
  store.js               coins, XP, levels, items, achievements, daily challenges, logs
  rpc.js                 every client request with permission checks, validation, rate limits
  game/manager.js        rooms, codes, isolation, 12 Hz simulation loop
  game/room.js           movement validation, doors, interactions, tools, abilities, objects
  game/gary.js, fredrick.js, watcher.js, events.js   server-authoritative monsters + events
shared/                  map layout, items, roles, achievements, lore (used by server and client)
  nav.js                 grid pathfinding (monsters with RUN walk through the house and open doors)
  weapons.js             Owner custom weapon parts, presets and validation
public/                  the game client (Three.js, WebXR, UI, audio, voice chat)
  js/hands.js            realistic VR hands, finger posing
  js/body.js             the human body used by avatars and mannequins
  js/wardrobe.js         every outfit, staff uniform and vault armor
  js/accessories.js      hats, masks, back items, gloves, auras, pets
  js/trails.js           trail effects
  js/fredrick.js         Fredrick's sculpted model and animation
  js/owner.js            Owner powers on the client (Gorilla Movement, ESP, weapons, shapeshifter)
  js/modmenu.js          the OWNER mod menu; js/matrix.js the falling binary rain
  js/weapons3d.js        custom weapon, claw and TP gun models
  js/voice.js            WebRTC voice chat, talking icons; js/voicefx.js the voice changer effects
  js/world/ownerprops.js the secret room: face scanner, console, matrix walls, specimen tubes
  models/hands/          hand meshes (MIT)
scripts/                 build check, local runner, manual migrate
test/                    unit and integration tests
```

---

## Spoilers (for the Owner)

<details><summary>Secret codes and where the clues are</summary>

- **Bunker door (boiler room panel): 041379.** The first Freight Fest was Lily's 7th birthday, April 13, 1979 (bulletin board flyer, dusty note in the secret room, a secret basement drawing).
- **Bunker specimen vault: 2187.** Specimen numbers, koala first (G-21 Gary, F-87 Fredrick), from the control room files and research files.
- **Secret room:** pull the odd red book on the bookshelf in the library. The lever inside opens it again.
- **Locked cabinet:** needs the rusty key collectible from the shed.
- **Owner room:** the face scanner on the Staff Room's back wall (left of the hidden panel). Only Player ID 0 gets in.
</details>

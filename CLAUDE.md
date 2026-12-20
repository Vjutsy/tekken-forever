# Tekken Forever — notes for AI assistants

Original 2D arcade fighter (1v1, online across devices) with comic alien weirdos.
Title chosen by the owner (a parody name). No characters, names or art from existing shows or games.

Project vision, the owner's decisions, game design, art direction and roadmap live in `docs/`
(start at `docs/README.md`, in Ukrainian). Read it before changing gameplay; record new owner
decisions in `docs/decisions.md`.

The owner reviews and merges every PR. They write in Ukrainian: PR descriptions,
README and in-game text are in Ukrainian; code, comments and this file in English.

## Layout (npm workspaces)

- `client/` — the game: Phaser 4 + TypeScript, built with Vite
  - `src/sim/` — deterministic simulation. **No Phaser, no DOM, no floats in state, no Math.random, no clocks.**
  - `src/view/` — drawing only (Phaser Graphics/Text); reads the sim, never writes to it. Floats are fine.
  - `src/input/` — keyboard/gamepad/touch → `InputBits`, plus the CPU opponent (`InputSource`)
  - `src/scenes/` — Phaser scenes: menu → chores → match (fixed 60 Hz step loops)
  - `tests/` — Vitest suites (`*.test.ts`)
  - `tools/screenshots.ts` — opens the built game in headless Chrome and saves PNGs
- `server/` — Node.js lobby + WebRTC signaling (room codes), `ws` only. TypeScript run
  directly by Node ≥ 22.18 (type stripping): no build step.
- `shared/` — protocol types and constants used by both client and server.

## Commands

```bash
npm install                 # once, from the repo root
npm run dev                 # game at http://localhost:5173 (also on your LAN, for phones)
npm test                    # client (Vitest) + server (node --test)
npm run typecheck
npm run build               # client/dist: static files, host anywhere
npm run server              # lobby on PORT=8080, ALLOWED_ORIGINS=comma,list
npm run build && node client/tools/screenshots.ts /tmp/shots   # visual check (needs Chrome)
```

URL flags: `?demo=1` starts CPU vs CPU (`&p1=zix&p2=glorp&touch=1`).

## Simulation rules (rollback netcode depends on these)

1. `MatchSim.step(in0, in1)` advances exactly one 60 Hz frame. Inputs are `InputBits` ints.
2. Integers only. Positions are in sim units: `U` (100) units = 1 px.
   Divide with `div(a, b)` (truncates toward zero), never bare `/`.
   `tests/determinism.test.ts` checks that every number in the state is an integer.
3. Every field that changes during a match must be in `saveState()`. For `Fighter`,
   add it to `FighterData` and `save()`. Determinism tests must stay green.
4. Iterate in fixed order (player 0 then 1). Resolve simultaneous hits after checking both.
5. `sim.events` is cosmetic output for the view (sparks, banners). Never read it back in the sim.
6. Move data lives in `fighter-defs.ts` (pixels and frames, readable by humans).
   Change balance there, not in code. Combo strings (MK-style dial-ins) are data too:
   `commands` (6L/4L starters), `follow` on a move (button + direction → next move, on contact,
   checked before `chain`), `combos` (named strings: move list, CPU, announcer `string` event).
   `tests/combos.test.ts` checks every string is reachable and lands in full.
   Finishers (comic, bloodless): the match-deciding KO (not a timeout) goes to phase `FINISH_ME`;
   the loser stands up `DIZZY`, only the winner's input counts, and `def.finisher` (numpad seq + button)
   starts `FINISHING` / `FINISHED`. Effects are drawn by the view only (`fighter-view.ts`).
7. Hurtboxes: the body (`hurtbox`) plus, from the first active frame to the end of recovery, the
   attacking limb (`limbBox` = the move's box), so whiffed pokes can be hit. Hits test `touches()`.
8. `src/sim` uses erasable TypeScript only (no enums, no parameter properties), so the
   server can import it directly later (e.g. to validate matches).

## The day (game loop before the fight)

(The owner removed the schedule / fight-hour step and hour buffs on 2026-12-09: it got in the way.
Don't bring it back unless asked; it is in git history.)

0. **Face-off** (`scenes/face-off-timeline.ts` timing, `view/face-off-view.ts` drawing): ~3.7 s quarrel
   before the first chore (glare, steam, shaking fists, red faces via `FighterView.anger`). Skippable
   locally (J / Enter / tap / pad A), never online (each side times its own chores).
   The chores' top bar shows live rage (`liveRage` in `sim/chores.ts`): banked from
   finished chores + the current chore's share growing with progress.
1. **Chores** (`sim/chores.ts`): 3 random of the owner's 4 (dishes, sweep, papers, plants), both players race on the same seed.
   Art: `src/assets/chores/*.svg` from the design canvas (layers bg, back, frame fN, front; viewBox
   -190 -240 420 260), stacked by `view/chore-view.ts`; the design thread can regenerate them.
   Before each chore a tutorial card (`view/chore-tutorial.ts`); offline it waits until every human
   presses a key (`scenes/intro-timing.ts`), online it has a fixed length. The first card explains the day.
   Once one finishes, the other has `RUSH_FRAMES` left. `input/chore-bot.ts` plays them (CPU, tests).
2. **Rage**: faster per chore = more starting rage (`choresResult`). Rage only decays in the fight
   (`RAGE_DECAY`), full rage = +50% damage, given once at the match start.
3. **Head start**: whoever finished all chores first strikes first; the other is `winded`
   (ignores input) for `HEADSTART_FRAMES` of round 1.

`MatchSim(c1, c2, { rage, first })` takes all of it. `?demo=1&day=1` runs the day with CPUs.

## Online

- `src/net/rollback.ts` — `RollbackSession`: input delay 2, prediction (repeat last input),
  rewind with saveState/loadState, max 10 frames ahead, re-sends unacked inputs. Pure logic, tested
  with a fake lossy network in `tests/rollback.test.ts`.
- `src/net/net-client.ts` — one WebSocket to the lobby server. Server URL: `?server=wss://…`,
  else `VITE_SERVER_URL` at build time, else the page's own host (dev on :5173 → :8080).
- Hosting: `render.yaml` — one free Render web service builds the client and runs
  `server/src/index.ts` with `STATIC_DIR=client/dist`, so the lobby also serves the game.
  The repo is public, so `.github/workflows/pages.yml` also publishes client/dist to GitHub Pages
  (https://vjutsy.github.io/tekken-forever/) with `VITE_SERVER_URL` = repo var `SERVER_URL`,
  default `wss://tekken-forever.onrender.com`. Vite `base: './'` already works under /tekken-forever/.
- Self-hosting: `Dockerfile` (oven/bun:distroless, only COPYs prebuilt `out/server.js` + `out/public`),
  `docker-compose.yml` (host port 28417), `Makefile` (`make deploy` = pull + up). The image is built
  in the cloud by `.github/workflows/docker.yml` (server bundled with `bun build --target=bun`) and pushed
  to `ghcr.io/vjutsy/tekken-forever`; the server never compiles. CI also runs the server tests on Bun,
  so keep `server/` working under both Node and Bun. Docs: `docs/deploy.md`.
- `src/net/peer-msg.ts` — client↔client messages, sent through the server's `relay`. Every
  game message carries `g` (the game seed) so late packets from an earlier game are dropped.
- Online day: each player runs only their own chore and
  sends progress + final time (`chore`); the fight runs on rollback and both sides compare
  state hashes every 30 frames (`sum`) to detect desyncs.
- `node client/tools/online-e2e.ts fight|day` (after `npm run build`) starts the server and two
  headless browsers, plays online and fails on any desync.

## Conventions

- Small PRs, each with tests for new sim behavior. Run `npm test` and `npm run typecheck` before pushing.
- Settings screen (`scenes/settings-scene.ts`, menu button «Налаштування», O / Select): chores on/off,
  platform, CPU level, sound, controls hint. Values in `src/settings.ts` (localStorage `tf-day`,
  `tf-cpu-level`, `tf-hints`; platform and sound keep their own keys). The main menu shows only the
  modes, fighters, the move list and a one-line summary of the settings. Put new options there.
- CPU: `input/cpu-ai.ts`, levels 1..3 tuned in `LEVELS` (settings screen, localStorage `tf-cpu-level`).
  `tests/cpu.test.ts` checks hard > medium > easy and that hard beats a button masher.
  Balance check: play many CPU matches headless (`node --experimental-transform-types`, see tests for a loop).
- Platform (`input/platform.ts`, settings "Граю на: ПК / Консоль / Телефон", localStorage `tf-platform`):
  changes button prompts (`prompt()`, `choreKeys()`), touch buttons (phone) and hides the cursor (console).
  Every screen works with a gamepad: `scenes/focus-nav.ts` (`FocusNav`) moves a ring between `button()`s,
  `input/pad-nav.ts` reads pads (A ok, B back, Y moves, Start, Select) with auto-repeat. New buttons
  should be added to the scene's `FocusNav`.
- "Хатні справи перед боєм: Ні — одразу бій" (settings, localStorage `tf-day`) skips the chores in every mode; online the host's choice wins.
- Round 1 of a match shows the controls at the bottom for 15 s (`view/controls-hint.ts`), unless switched off in settings.
- Game feel (shake, KO flash, offline KO slow motion) is view-only: `view/impact.ts`.
- Keep the view replaceable: real skeletal art should only touch `src/view/`.
- Fighter art: `view/fighter-painter.ts` draws every character from a `Pose` (fight, menu, chores).
  A new fighter = data in `fighter-defs.ts` (+ `ORDER`), a palette and a `draw…` method there, a HUD face
  (`hud.ts`), a color (`FIGHTER_COLOR`), its projectile look (`stage-view.ts`). Chores: fighters without
  design SVG frames get frames baked from the painter (`view/chore-fighter-art.ts`). The CPU reads the
  move data (zoner = qcf projectile), so it needs no per-fighter code. Check balance with hard CPU vs hard CPU.
- Numpad notation for directions in code and docs (6 = forward, 2 = down, 236 = quarter circle forward).
- Keys are read by `KeyboardEvent.code` (physical keys), so a Ukrainian layout still works.

## Roadmap (phase 1 → 2)

- [x] Deterministic sim: walk, jump, crouch, normals, chains, specials, throws, rounds
- [x] Two fighters: Glorp (rubber jelly brawler), Zix (three-eyed teleporter, projectile)
- [x] Four fighters: + Fungo (slow mushroom zoner: spores, long roots), Bzyk (fast four-armed fly courier)
- [x] Local play: 2 players on one device, vs CPU, touch controls
- [x] Lobby server with room codes + signaling relay
- [x] Port from Godot to Phaser 4 + TypeScript (history: the Godot version is in git before this)
- [x] The day: chore mini-games, rage meter, head start (schedule step removed)
- [x] Lobby client screen (create / join by code), online day and fight over the server relay
- [x] Rollback netcode (input delay 2 frames, predict, rewind with saveState/loadState)
- [ ] WebRTC data channel (direct connection, server relay as fallback)
- [x] Hosted on Render's free tier (tekken-forever.onrender.com, Blueprint on main)
- [x] GitHub Pages workflow (owner enables Settings → Pages → Source: GitHub Actions)
- [x] Comic finishers for all fighters, quarrel before the chores, live rage meter
- [ ] Real art (skeletal cutout animation), sounds, more stages (next steps: `docs/roadmap.md`)

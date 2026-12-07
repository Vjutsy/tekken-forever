# Weirdo Clash — notes for AI assistants

Original 2D arcade fighter (1v1, online across devices) with comic alien weirdos.
Working title; no characters, names or art from existing shows or games.

The owner reviews and merges every PR. They write in Ukrainian: PR descriptions,
README and in-game text are in Ukrainian; code, comments and this file in English.

## Layout

- `game/` — Godot 4.7 project (GDScript, GL Compatibility renderer, web export target)
  - `src/sim/` — deterministic simulation. **No nodes, no floats, no randomness, no time.**
  - `src/view/` — drawing only; reads the sim, never writes to it. Floats are fine.
  - `src/input/` — keyboard/gamepad/touch → `InputBits`, plus the CPU opponent
  - `src/ui/` — menu, match scene, root
  - `tests/` — `test_*.gd` suites run by `tests/run_tests.gd`
  - `tools/screenshots.gd` — renders a CPU-vs-CPU match to PNGs for visual checks
- `server/` — Node.js lobby + WebRTC signaling (room codes), `ws` only

## Commands

```bash
# Godot tests (from repo root)
godot --headless --path game --import        # first run only: builds the class cache
godot --headless --path game -s res://tests/run_tests.gd

# Screenshots (needs a display; in CI/containers use xvfb)
xvfb-run -a godot --path game --rendering-driver opengl3 -s res://tools/screenshots.gd -- /tmp/shots

# Server
cd server && npm ci && npm test
npm start                                     # PORT=8080, ALLOWED_ORIGINS=comma,list
```

## Simulation rules (rollback netcode depends on these)

1. `MatchSim.step(in0, in1)` advances exactly one 60 Hz frame. Inputs are `InputBits` ints.
2. Integers only. Positions are in sim units: `MatchSim.U` (100) units = 1 px.
   Integer division truncates toward zero; its warning is disabled in project.godot.
3. Every field that changes during a match must be saved by `save_state()`.
   For `Fighter`, add the field name to `Fighter.SYNC`. `test_determinism.gd` must stay green.
4. Iterate in fixed order (player 0 then 1). Resolve simultaneous hits after checking both.
5. `sim.events` is cosmetic output for the view (sparks, banners). Never read it back in the sim.
6. Move data lives in `fighter_defs.gd` (pixels and frames, readable by humans).
   Change balance there, not in code.

## Conventions

- Small PRs, each with tests for new sim behavior. Run both test suites before pushing.
- GDScript: typed vars where the type is known; `class_name` for shared classes.
  Don't use a global class as a `const` alias in test files (`const I := InputBits` fails
  to parse under `-s`); use `preload()` for helpers.
- Keep the view replaceable: real Skeleton2D art should only touch `src/view/`.
- Numpad notation for directions in code and docs (6 = forward, 2 = down, 236 = quarter circle forward).

## Roadmap (phase 1 → 2)

- [x] Deterministic sim: walk, jump, crouch, normals, chains, specials, throws, rounds
- [x] Two fighters: Glorp (rubber jelly brawler), Zix (three-eyed teleporter, projectile)
- [x] Local play: 2 players on one device, vs CPU, touch controls
- [x] Lobby server with room codes + signaling relay
- [ ] Godot client for the lobby (WebSocketPeer) + WebRTC data channel
- [ ] Rollback netcode (input delay 1–2 frames, predict, rewind with save/load_state)
- [ ] Web export hosted on a free tier, server on a free tier
- [ ] Real art (Skeleton2D cutout), sounds, stage

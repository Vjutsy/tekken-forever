// Runs a local match: reads inputs, steps the sim at a fixed 60 Hz, feeds the views.
import Phaser from 'phaser';
import { MatchSim, P } from '../sim/match-sim.ts';
import { CpuAI, type CpuLevel } from '../input/cpu-ai.ts';
import { LocalInput } from '../input/local-input.ts';
import { NAV_BACK, NAV_OK, NAV_SELECT, NAV_START, NavRepeat, readAllPads } from '../input/pad-nav.ts';
import { platform, prompt } from '../input/platform.ts';
import { keys } from '../input/keyboard.ts';
import { TouchControls } from '../input/touch-controls.ts';
import type { InputSource } from '../input/input-source.ts';
import { FighterView } from '../view/fighter-view.ts';
import { StageView, preloadArenaArt } from '../view/stage-view.ts';
import { Hud } from '../view/hud.ts';
import { button } from './button.ts';
import { nextSeed, startDay, startOnline, type DayConfig, type Online } from './flow.ts';
import { RollbackSession } from '../net/rollback.ts';
import { net } from '../net/net-client.ts';
import { hashState, type SimState } from '../sim/match-sim.ts';
import { FONT } from '../view/theme.ts';
import { sfx } from '../view/sfx.ts';
import { MoveListPanel } from '../view/move-list.ts';
import { Impact } from '../view/impact.ts';
import { ControlsHint } from '../view/controls-hint.ts';
import { settings } from '../settings.ts';

export interface MatchConfig {
  c1: string;
  c2: string;
  vsCpu: boolean;
  touch: boolean;
  /** CPU strength 1 (easy) .. 3 (hard) */
  cpuLevel?: CpuLevel;
  /** CPU vs CPU demo (used by the screenshot tool) */
  demo?: boolean;
  /** starting rage of each player (from the chores), 0..RAGE_MAX */
  rage?: [number, number];
  /** who finished the chores first (head start) */
  first?: number;
  seed?: number;
  /** came through the whole day (chores); rematch starts a new day */
  day?: boolean;
  /** online game: which player this device is */
  online?: Online;
}

/** Above this many frames ahead of the peer, we slow down a little (time sync). */
const SYNC_LEAD = 4;
const SUM_EVERY = 30;

const STEP_MS = 1000 / 60;

export class MatchScene extends Phaser.Scene {
  private cfg!: MatchConfig;
  private sim!: MatchSim;
  private inputs!: [InputSource, InputSource];
  private stage!: StageView;
  private fighters!: FighterView[];
  private hud!: Hud;
  private touch!: TouchControls;
  private endPanel!: Phaser.GameObjects.Container;
  private acc = 0;
  private paused = false;
  private moves!: MoveListPanel;
  private session: RollbackSession<SimState> | null = null;
  private tick = 0;
  private netMsg!: Phaser.GameObjects.Text;
  private peerGone = false;
  private lastSum = -1;
  private sums = [new Map<number, number>(), new Map<number, number>()];
  private desyncs = 0;
  private syncedChecks = 0;
  private impact!: Impact;
  private hint!: ControlsHint;
  private flash!: Phaser.GameObjects.Rectangle;

  constructor() {
    super('match');
  }

  init(cfg: MatchConfig): void {
    this.cfg = cfg;
    this.acc = 0;
    this.paused = false;
    this.session = null;
    this.tick = 0;
    this.peerGone = false;
    this.lastSum = 0;
    this.sums = [new Map(), new Map()];
    this.desyncs = 0;
    this.syncedChecks = 0;
  }

  preload(): void {
    preloadArenaArt(this);
  }

  private padNav = new NavRepeat();
  /** display frames the result screen has been up */
  private endAge = 0;

  create(): void {
    const { c1, c2, vsCpu, touch, demo } = this.cfg;
    const sim = (this.sim = new MatchSim(c1, c2, { rage: this.cfg.rage, first: this.cfg.first }));
    this.stage = new StageView(this, sim);
    this.fighters = [new FighterView(this, sim, 0), new FighterView(this, sim, 1)];
    this.hud = new Hud(this, sim);
    this.touch = new TouchControls(this, touch);
    // Slow motion changes how fast frames tick on this device only, so it stays offline.
    this.impact = new Impact(!this.cfg.online);
    const pad = platform() === 'console';
    this.hint = new ControlsHint(this, sim, demo || !settings().hints ? null : touch ? 'touch'
      : vsCpu || this.cfg.online ? (pad ? 'pad' : 'one') : pad ? 'pad2' : 'two');
    this.padNav = new NavRepeat();
    this.endAge = 0;
    this.flash = this.add.rectangle(0, 0, this.scale.width, this.scale.height, 0xffffff, 0).setOrigin(0, 0).setDepth(90);

    const k = keys();
    const W0 = this.scale.width;
    const seed = demo ? 7 : (Date.now() & 0x7fffffff);
    const p1: InputSource = demo ? new CpuAI(sim, 0, seed + 1) : new LocalInput(0, k, vsCpu ? [0, 1, 2, 3] : [0], this.touch);
    const p2: InputSource = vsCpu || demo ? new CpuAI(sim, 1, seed, this.cfg.cpuLevel ?? 2) : new LocalInput(1, k, [1]);
    this.inputs = [p1, p2];

    const online = this.cfg.online;
    this.netMsg = this.add.text(W0 / 2, 180, '', {
      fontFamily: FONT, fontSize: '22px', color: '#ffe066', fontStyle: 'bold', align: 'center',
    }).setOrigin(0.5).setDepth(150).setStroke('#140826', 6);
    if (online) {
      // This device plays one side with any keys / pad / touch; the other side comes over the network.
      this.inputs = [new LocalInput(0, k, [0, 1, 2, 3], this.touch), p2];
      this.session = new RollbackSession(sim, online.me, { delay: 2, maxPrediction: 10 });
      const n = net();
      const offPeer = n.onPeer((m) => {
        if (m.k === 'in') {
          if (m.g === this.cfg.seed) this.session?.receive(m.p);
          return true;
        }
        if (m.k === 'sum') {
          if (m.g === this.cfg.seed) this.checkSum(m.f, m.c, 1);
          return true;
        }
        if (m.k === 'start') {
          startOnline(this, m.c1, m.c2, m.seed, m.day, this.cfg.touch, online.me);
          return true;
        }
        return false;
      });
      const offNet = n.on((m) => {
        if (m.t === 'peer_left') this.peerGone = true;
      });
      this.events.once('shutdown', () => {
        offPeer();
        offNet();
      });
    }

    const W = this.scale.width;
    button(this, W / 2 - 60, 150, 104, 40, 'Меню', () => this.toMenu(), { size: 18 }).container.setDepth(150);
    this.moves = new MoveListPanel(this, () => this.toggleMoves());
    button(this, W / 2 + 60, 150, 104, 40, 'Прийоми', () => this.toggleMoves(), { size: 17, fill: 0x5cd6ff })
      .container.setDepth(150);
    this.endPanel = this.add.container(0, 0, [
      button(this, W / 2 - 150, 500, 260, 76, `${this.cfg.day ? 'Новий день' : 'Реванш'} (${prompt('ok')})`, () => this.rematch(), { fill: 0xffe066 }).container,
      button(this, W / 2 + 150, 500, 260, 76, `Меню (${prompt('back')})`, () => this.toMenu()).container,
    ]).setDepth(150).setVisible(false);

    const off = k.onPress((code) => {
      switch (code) {
        case 'Escape':
          if (this.moves.visible) this.toggleMoves();
          else this.toMenu();
          break;
        case 'KeyP':
          this.toggleMoves();
          break;
        case 'F1':
          this.stage.showBoxes = !this.stage.showBoxes;
          break;
        case 'F2':
          this.paused = !this.paused;
          break;
        case 'Enter':
        case 'KeyJ':
          if (this.sim.phase === P.MATCH_END) this.rematch();
          break;
      }
    });
    this.events.once('shutdown', off);

    // The screen shake scrolls the camera: the HUD, buttons and the sky stay put.
    this.cameras.main.setBackgroundColor(0x5a3aae);
    for (const o of this.children.list) {
      const d = (o as unknown as { depth: number }).depth;
      if (d >= 90 || d <= -10) (o as unknown as Phaser.GameObjects.Components.ScrollFactor).setScrollFactor?.(0);
    }
  }

  /** The move list; it pauses a local match (an online one keeps running). */
  private toggleMoves(): void {
    if (this.moves.visible) {
      this.moves.hide();
      if (!this.cfg.online) this.paused = false;
    } else {
      this.moves.show([this.cfg.c1, this.cfg.c2]);
      if (!this.cfg.online) this.paused = true;
    }
  }

  private toMenu(): void {
    if (this.cfg.online) net().close();
    this.scene.start('menu');
  }

  private rematch(): void {
    const { c1, c2, vsCpu, touch, demo, day, cpuLevel } = this.cfg;
    const online = this.cfg.online;
    if (online) {
      // The host starts the next game for both.
      if (online.me !== 0 || this.peerGone) return;
      const seed = nextSeed(this.cfg.seed ?? 1);
      net().toPeer({ k: 'start', c1, c2, seed, day: !!day });
      startOnline(this, c1, c2, seed, !!day, touch, 0);
      return;
    }
    if (day) {
      const next: DayConfig = { c1, c2, vsCpu, touch, demo, cpuLevel, seed: ((this.cfg.seed ?? 1) * 1103515245 + 12345) & 0x7fffffff };
      startDay(this, next);
      return;
    }
    this.scene.restart(this.cfg);
  }

  /** Advances exactly one sim frame. */
  stepOnce(): void {
    if (this.session) {
      const s = this.session;
      this.tick += 1;
      if (this.peerGone) return;
      // Time sync: if we run ahead of the peer, skip every third tick.
      if (s.lead > s.delay + SYNC_LEAD && this.tick % 3 === 0) return;
      const before = s.frame;
      const p = s.advance(this.inputs[0].read());
      if (p) net().toPeer({ k: 'in', g: this.cfg.seed ?? 0, p });
      if (s.frame === before) return; // stalled: waiting for the peer
      // Both sides hash the same frames (every half second) and compare.
      const f = this.lastSum + SUM_EVERY;
      const c = s.hashAt(f, hashState);
      if (c !== null) {
        this.lastSum = f;
        net().toPeer({ k: 'sum', g: this.cfg.seed ?? 0, f, c });
        this.checkSum(f, c, 0);
      }
    } else {
      const b0 = this.inputs[0].read();
      const b1 = this.inputs[1].read();
      this.sim.step(b0, b1);
    }
    for (const e of this.sim.events) {
      sfx.event(e);
      this.hud.addEvent(e);
      this.stage.addEvent(e);
      this.impact.addEvent(e);
    }
    this.stage.tick();
    this.hud.tick();
    this.impact.tick();
  }

  /**
   * Gamepad outside the fight controls: Start opens the move list (pauses offline), Select
   * leaves to the menu, and on the result screen A = rematch, B = menu. With the move list
   * open, A or B close it.
   */
  private padActions(): void {
    const p = this.padNav.step(readAllPads());
    if (!p || this.cfg.demo) return;
    if (p & NAV_SELECT) return this.toMenu();
    if (p & NAV_START) return this.toggleMoves();
    if (this.moves.visible) {
      if (p & (NAV_OK | NAV_BACK)) this.toggleMoves();
      return;
    }
    // a short wait, so buttons mashed during the KO don't press the result screen
    if (this.endAge > 45) {
      if (p & NAV_OK) this.rematch();
      else if (p & NAV_BACK) this.toMenu();
    }
  }

  override update(_time: number, delta: number): void {
    this.endAge = this.sim.phase === P.MATCH_END || this.peerGone ? this.endAge + 1 : 0;
    this.padActions();
    if (!this.paused) {
      // Fixed 60 Hz steps, independent of the display refresh rate.
      this.acc += Math.min(delta, 250);
      while (this.acc >= this.impact.stepMs(STEP_MS)) {
        this.acc -= this.impact.stepMs(STEP_MS);
        this.stepOnce();
      }
    }
    const shake = this.paused ? { x: 0, y: 0 } : this.impact.offset(this.time.now / 16);
    this.cameras.main.setScroll(shake.x, shake.y);
    this.flash.setAlpha(this.impact.flash * 0.7);
    this.stage.draw();
    // The attacker is drawn on top.
    const [a, b] = this.sim.f;
    this.fighters[0].setDepth(a.state === 6 && b.state !== 6 ? 12 : 10);
    this.fighters[1].setDepth(11);
    for (const f of this.fighters) f.update();
    this.hud.draw();
    this.hint.draw();
    this.touch.draw();
    this.endPanel.setVisible(this.sim.phase === P.MATCH_END || this.peerGone);
    const s = this.session;
    if (s) {
      const host = this.cfg.online?.me === 0;
      this.netMsg.setText(
        this.peerGone ? 'Суперник вийшов з гри'
          : this.desyncs > 0 ? 'Розсинхрон! Повідомте розробникам'
          : s.stalled ? 'Чекаю на суперника…'
          : this.sim.phase === P.MATCH_END && !host ? 'Новий бій запускає господар кімнати' : '',
      );
    }
  }

  /** Desync check: compares our and the peer's hash of the same confirmed frame. */
  private checkSum(f: number, c: number, from: number): void {
    const other = this.sums[1 - from].get(f);
    if (other !== undefined) {
      if (other !== c) this.desyncs += 1;
      else this.syncedChecks += 1;
      this.sums[1 - from].delete(f);
    } else {
      this.sums[from].set(f, c);
    }
  }

  /** For tools and debugging. */
  get netStats() {
    const s = this.session;
    return s && { frame: s.frame, rollbacks: s.rollbacks, maxRollback: s.maxRollback, desyncs: this.desyncs, checks: this.syncedChecks };
  }

  /** For tools and debugging. */
  get simulation(): MatchSim {
    return this.sim;
  }
}

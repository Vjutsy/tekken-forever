// Step 2 of the day: three random household chores, both players at once.
// Faster = more starting rage; whoever finishes all chores first strikes first.
import Phaser from 'phaser';
import { getDef } from '../sim/fighter-defs.ts';
import {
  CHORE_INFO, CHORES_PER_MATCH, CHORE_LIMIT, ChoreRace, RUSH_FRAMES, type ChoreTime, choresResult, liveRage, pickChores,
  type ChoreId, type ChoresResult,
} from '../sim/chores.ts';
import { RAGE_BONUS, RAGE_MAX } from '../sim/match-sim.ts';
import { CHORE_PACE, ChoreBot } from '../input/chore-bot.ts';
import { introNext, introWaiting } from './intro-timing.ts';
import { LocalInput } from '../input/local-input.ts';
import { keys } from '../input/keyboard.ts';
import { TouchControls } from '../input/touch-controls.ts';
import type { InputSource } from '../input/input-source.ts';
import { ChoreView, PANEL_H, PANEL_W, fighterColor, preloadChoreArt, prepareChoreFighters } from '../view/chore-view.ts';
import { ChoreTutorial, type TutorialKeys } from '../view/chore-tutorial.ts';
import { FONT } from '../view/theme.ts';
import { button } from './button.ts';
import { P_COLORS, P_CSS, fmtSeconds, type DayConfig } from './flow.ts';
import type { MatchConfig } from './match-scene.ts';
import { net } from '../net/net-client.ts';
import { sfx } from '../view/sfx.ts';
import { NAV_OK, NAV_SELECT, NavRepeat, readAllPads } from '../input/pad-nav.ts';
import { choreKeys, platform, prompt } from '../input/platform.ts';
import { FaceOffView } from '../view/face-off-view.ts';
import { canSkipFaceOff } from './face-off-timeline.ts';

const STEP_MS = 1000 / 60;
/** Width of each rage meter in the top bar. */
const RAGE_W = 450;
const cssColor = (id: string) => `#${fighterColor(id).toString(16).padStart(6, '0')}`;
/** Tutorial card + countdown before each chore. Players can skip ahead by pressing any button. */
const INTRO = 420;
/** The last part of the intro: card hidden, 3-2-1 and "ВПЕРЕД!". */
const GO = 150;
/** Presses in the first frames don't count as "ready" (keys still held from the last chore). */
const READY_AFTER = 24;
const OUTRO = 120;

/** faceoff (once, the quarrel) → per chore: intro (tutorial card, 3-2-1) → play → outro; then summary */
type Phase = 'faceoff' | 'intro' | 'play' | 'outro' | 'summary';

export class ChoresScene extends Phaser.Scene {
  private cfg!: DayConfig;
  private list: ChoreId[] = [];
  private idx = 0;
  private race!: ChoreRace;
  private phase: Phase = 'intro';
  private faceOff: FaceOffView | null = null;
  /** rage shown in the top bar, eased toward the live value (view only) */
  private shownRage = [0, 0];
  private rageFlash = [0, 0];
  private lastBanked = [0, 0];
  /** the intro card waits for a key press */
  private waiting = false;
  /** frames since the intro card appeared */
  private age = 0;
  private t = 0;
  private times: [ChoreTime, ChoreTime][] = [];
  private views: ChoreView[] = [];
  private inputs!: InputSource[];
  private bots: (ChoreBot | null)[] = [];
  private touch!: TouchControls;
  private banner!: Phaser.GameObjects.Text;
  private tut!: ChoreTutorial;
  private ready: [boolean, boolean] = [false, false];
  private prevBits = [0, 0];
  private acc = 0;
  private summary: Phaser.GameObjects.GameObject[] = [];
  private result: ChoresResult | null = null;
  // Online: only our own chore runs here; the peer's progress comes over the network.
  private f = 0;
  private deadline = CHORE_LIMIT;
  private peerProg = 0;
  private peerDone = false;
  private heard: { step: number; mistakes: number; done: boolean }[] = [];
  private peerFinal = new Map<number, ChoreTime>();
  private sentFinal = false;
  private padNav = new NavRepeat();

  constructor() {
    super('chores');
  }

  private hud!: Phaser.GameObjects.Graphics;
  private hudTxt: Record<'n0' | 'n1' | 'pill' | 'h0' | 'h1' | 'rush' | 'r0' | 'r1', Phaser.GameObjects.Text> | null = null;

  preload(): void {
    preloadChoreArt(this);
  }

  init(cfg: DayConfig): void {
    this.cfg = cfg;
    this.list = pickChores(cfg.seed);
    this.idx = 0;
    this.times = [];
    this.acc = 0;
    this.summary = [];
    this.result = null;
    this.peerFinal = new Map();
    this.padNav = new NavRepeat();
    this.shownRage = [0, 0];
    this.rageFlash = [0, 0];
    this.lastBanked = [0, 0];
    this.faceOff = null;
  }

  private get me(): number {
    return this.cfg.online?.me ?? -1;
  }

  create(): void {
    prepareChoreFighters(this, [this.cfg.c1, this.cfg.c2]);
    const { cfg } = this;
    this.cameras.main.setBackgroundColor(0x1b0d33);
    const k = keys();
    this.touch = new TouchControls(this, cfg.touch && !cfg.demo);
    const cpu = [!!cfg.demo, !!cfg.demo || cfg.vsCpu];
    this.bots = cpu.map((c, i) => (c ? new ChoreBot(cfg.demo ? 7 + i * 2 : CHORE_PACE[cfg.cpuLevel ?? 2], cfg.seed + i) : null));
    this.inputs = [
      new LocalInput(0, k, cfg.vsCpu || cfg.online ? [0, 1, 2, 3] : [0], this.touch),
      new LocalInput(1, k, [1]),
    ];
    this.banner = this.add.text(640, 360, '', {
      fontFamily: FONT, fontSize: '54px', color: '#ffe066', fontStyle: 'bold', align: 'center',
    }).setOrigin(0.5).setStroke('#2a0b4a', 12).setDepth(50);
    this.add.text(640, 14, '', { fontFamily: FONT, fontSize: '22px', color: '#d8c8ff' }).setOrigin(0.5, 0)
      .setName('header').setVisible(false);
    this.makeHud();
    this.tut = new ChoreTutorial(this);
    const off = k.onPress((code) => {
      if (code === 'Escape') this.toMenu();
      if (code === 'Enter' || code === 'KeyJ' || code === 'Space') this.skip();
    });
    const offs = [off];
    this.input.on('pointerdown', () => this.skip());
    if (cfg.online) {
      const n = net();
      offs.push(n.onPeer((m) => {
        if (m.k !== 'chore' || m.g !== cfg.seed) return false;
        if (m.i === this.idx) {
          this.peerProg = m.prog;
          if (m.done) this.peerDone = true;
        }
        if ('t' in m) this.peerFinal.set(m.i, m.t ?? null);
        return true;
      }));
      offs.push(n.on((m) => {
        if (m.t === 'peer_left') {
          this.banner.setText('Суперник вийшов з гри').setVisible(true);
          this.phase = 'summary';
        }
      }));
    }
    this.events.once('shutdown', () => offs.forEach((f) => f()));
    this.startChore();
    // the quarrel before the first chore
    this.faceOff = new FaceOffView(this, [cfg.c1, cfg.c2], canSkipFaceOff(cfg));
    this.phase = 'faceoff';
  }

  /** J / Enter / Space / tap / pad A: go on to the fight from the summary, or skip the quarrel. */
  private skip(): void {
    if (this.phase === 'summary') this.toFight();
    else if (this.phase === 'faceoff' && canSkipFaceOff(this.cfg)) this.endFaceOff();
  }

  private endFaceOff(): void {
    this.faceOff?.destroy();
    this.faceOff = null;
    this.phase = 'intro';
    this.age = 0;
    this.prevBits = [0, 0];
    this.showTutorial();
  }

  private startChore(): void {
    for (const v of this.views) v.destroy();
    const id = this.list[this.idx];
    this.race = new ChoreRace(id, this.cfg.seed * 31 + this.idx);
    this.f = 0;
    this.deadline = CHORE_LIMIT;
    this.peerProg = 0;
    this.peerDone = false;
    this.sentFinal = false;
    const fighters = [this.cfg.c1, this.cfg.c2];
    this.views = [0, 1].map((i) => new ChoreView(this, i * (PANEL_W + 8), 110, id, fighters[i]));
    this.phase = 'intro';
    this.t = INTRO;
    this.age = 0;
    this.waiting = false;
    this.heard = [0, 1].map(() => ({ step: 0, mistakes: 0, done: false }));
    this.ready = [!this.humanHere(0), !this.humanHere(1)];
    this.prevBits = [0, 0];
    this.showTutorial();
    this.hudTxt?.pill.setText(`Справа ${this.idx + 1} з ${CHORES_PER_MATCH} · ${CHORE_INFO[id].name}`);
  }

  /** The tutorial card of the current chore (the first one also explains the day). */
  private showTutorial(): void {
    const id = this.list[this.idx];
    const fighters = [this.cfg.c1, this.cfg.c2];
    const names = [getDef(this.cfg.c1).name, getDef(this.cfg.c2).name];
    const rows = [0, 1].map((i) => this.tutorialKeys(i)).filter((r): r is TutorialKeys => r !== null);
    this.tut.show(id, (fighters[this.humanHere(1) && !this.humanHere(0) ? 1 : 0]), rows, [names[0], names[1]],
      [fighterColor(fighters[0]), fighterColor(fighters[1])], this.idx === 0);
  }

  private stepOnce(): void {
    switch (this.phase) {
      case 'faceoff':
        this.inputs.forEach((i) => i.read());
        this.faceOff?.tick();
        if (this.faceOff?.done) this.endFaceOff();
        break;
      case 'intro': {
        const age = this.age++;
        const bits = this.inputs.map((i) => i.read());
        for (let i = 0; i < 2; i++) {
          // In single-device modes player 0's input source also reads player 2's keys.
          const pressed = bits[i] & ~this.prevBits[i];
          this.prevBits[i] = bits[i];
          if (pressed && age >= READY_AFTER && this.humanHere(i) && !this.ready[i]) {
            this.ready[i] = true;
            sfx.click();
          }
        }
        // Offline the card waits for the players; online both sides keep the full intro.
        const st = { t: this.t, go: GO, ready: this.ready, human: this.humanHere(0) || this.humanHere(1), online: !!this.cfg.online };
        this.waiting = introWaiting(st);
        this.t = introNext(st);
        if (this.t < GO && this.t > 30 && (this.t - 30) % 40 === 0) sfx.click();
        if (this.t <= 0) {
          this.phase = 'play';
          sfx.bell();
        }
        break;
      }
      case 'play': {
        if (this.cfg.online) {
          this.playOnline();
          break;
        }
        const b = [0, 1].map((i) => this.bots[i]?.read(this.race.c[i]) ?? this.inputs[i].read());
        this.race.step(b[0], b[1]);
        if (this.race.over) {
          this.times.push([this.race.time(0), this.race.time(1)]);
          this.phase = 'outro';
          this.t = OUTRO;
        }
        break;
      }
      case 'outro':
        if (--this.t <= 0) {
          this.idx += 1;
          if (this.idx < this.list.length) this.startChore();
          else this.showSummary();
        }
        break;
      case 'summary':
        if ((this.cfg.demo && ++this.t > 240) || (this.cfg.online && this.result && ++this.t > 480)) this.toFight();
        break;
    }
  }

  /** One frame of our own chore in an online game. */
  private playOnline(): void {
    const me = this.me;
    const mine = this.race.c[me];
    const n = net();
    const g = this.cfg.seed;
    this.f += 1;
    const input = this.inputs[0].read();
    if (!mine.over && this.f < this.deadline) mine.step(input);
    if ((mine.done || this.peerDone) && this.deadline === CHORE_LIMIT) {
      this.deadline = Math.min(CHORE_LIMIT, this.f + RUSH_FRAMES);
    }
    const over = mine.over || this.f >= this.deadline;
    if (!this.sentFinal && (this.f % 6 === 0 || mine.done)) {
      n.toPeer({ k: 'chore', g, i: this.idx, prog: mine.progress(), done: mine.done });
    }
    if (over && !this.sentFinal) {
      this.sentFinal = true;
      n.toPeer({ k: 'chore', g, i: this.idx, prog: mine.progress(), done: mine.done, t: mine.done ? mine.frames : null });
    }
    if (this.sentFinal && this.peerFinal.has(this.idx)) {
      const mineT: ChoreTime = mine.done ? mine.frames : null;
      const theirs = this.peerFinal.get(this.idx) ?? null;
      this.times.push(me === 0 ? [mineT, theirs] : [theirs, mineT]);
      this.phase = 'outro';
      this.t = OUTRO;
    }
  }

  private toMenu(): void {
    if (this.cfg.online) net().close();
    this.scene.start('menu');
  }

  override update(_time: number, delta: number): void {
    // Gamepad: Select leaves to the menu, A skips the quarrel / goes on to the fight from the summary.
    const pad = this.padNav.step(readAllPads());
    if (pad & NAV_SELECT) return this.toMenu();
    if (pad & NAV_OK && (this.phase === 'summary' || this.phase === 'faceoff')) return this.skip();
    this.acc += Math.min(delta, 250);
    while (this.acc >= STEP_MS) {
      this.acc -= STEP_MS;
      this.stepOnce();
    }
    if (this.phase === 'summary') {
      this.touch.draw();
      return;
    }
    if (this.phase === 'faceoff' && this.faceOff) {
      this.tut.hide();
      this.faceOff.draw();
      this.drawHud();
      this.banner.setVisible(false);
      this.touch.draw();
      return;
    }
    const r = this.race;
    if (this.cfg.online) {
      const me = this.me;
      const c = r.c[me];
      const rush = this.deadline < CHORE_LIMIT ? Math.max(0, this.deadline - this.f) : -1;
      this.views[me].draw(c, c.over ? -1 : this.sentFinal && !c.done ? 0 : rush, this.f);
      const final = this.peerFinal.get(this.idx);
      this.views[1 - me].drawGhost(this.list[this.idx], this.peerProg, this.peerDone, final, this.sentFinal, this.f);
    } else {
      const rush = r.deadline < CHORE_LIMIT ? r.deadline - r.frame : -1;
      for (let i = 0; i < 2; i++) {
        const c = r.c[i];
        this.views[i].draw(c, c.over ? -1 : this.phase === 'outro' && !c.done ? 0 : rush, r.frame);
      }
    }
    this.drawHud();
    this.playSounds();
    const info = CHORE_INFO[this.list[this.idx]];
    if (this.phase === 'intro' && this.t > GO) {
      this.tut.draw(this.age, (this.t - GO) / (INTRO - GO), this.ready, this.waiting);
      this.banner.setVisible(false);
    } else {
      this.tut.hide();
      if (this.phase === 'intro') {
        const n = Math.ceil((this.t - 30) / 40);
        this.banner.setText(`${info.name}!\n${n > 0 ? `${n}…` : 'ВПЕРЕД!'}`).setVisible(true);
      } else this.banner.setVisible(false);
    }
    this.touch.draw();
  }

  /** Sounds for the players on this device (not CPUs, not the online opponent). */
  private playSounds(): void {
    for (let i = 0; i < 2; i++) {
      const human = this.cfg.online ? i === this.me : !this.bots[i];
      const c = this.race.c[i];
      const h = this.heard[i];
      if (!human || !h) continue;
      const step = Math.floor(c.progress() / 100);
      if (c.done && !h.done) sfx.done();
      else if (c.mistakes > h.mistakes) sfx.bad();
      else if (step > h.step) sfx.good();
      h.step = step;
      h.mistakes = c.mistakes;
      h.done = c.done;
    }
  }

  private makeHud(): void {
    // above the quarrel (25..30), under the tutorial card (40)
    this.hud = this.add.graphics().setDepth(35);
    const t = (x: number, y: number, size: number, color: string) => this.add.text(x, y, '', {
      fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: 'bold',
    }).setDepth(36);
    this.hudTxt = {
      n0: t(24, 6, 22, '#7ce35a'),
      n1: t(1256, 6, 22, '#c7aeff').setOrigin(1, 0),
      pill: t(640, 4, 19, '#141414').setOrigin(0.5, 0).setPadding(18, 5, 18, 5).setBackgroundColor('#ffe066'),
      r0: t(RAGE_W + 36, 52, 20, '#ff9a6a').setOrigin(0, 0.5).setStroke('#141414', 5),
      r1: t(1280 - RAGE_W - 36, 52, 20, '#ff9a6a').setOrigin(1, 0.5).setStroke('#141414', 5),
      h0: t(30, 660, 20, '#141414').setOrigin(0, 0.5),
      h1: t(1250, 660, 20, '#141414').setOrigin(1, 0.5),
      rush: t(640, 660, 32, '#ffffff').setOrigin(0.5).setPadding(22, 8, 22, 8).setBackgroundColor('#ff4d6a')
        .setStroke('#141414', 6),
    };
  }

  /** Is player i a human playing on this device? */
  private humanHere(i: number): boolean {
    if (this.cfg.online) return i === this.me;
    return !this.bots[i];
  }

  /** The keys the tutorial card shows for player i (null for CPUs and the online opponent). */
  private tutorialKeys(i: number): TutorialKeys | null {
    if (!this.humanHere(i)) return null;
    const first = this.cfg.online ? true : i === 0;
    const touch = first && !!this.cfg.touch;
    const k = choreKeys(platform(), first, touch);
    const label = touch ? 'Пальцем' : this.cfg.online || this.cfg.vsCpu ? 'Ти' : `Гравець ${i + 1}`;
    switch (this.list[this.idx]) {
      case 'dishes': return { label, a: k.l, b: k.h, touch };
      case 'sweep': return { label, a: k.a, b: k.d, touch };
      default: return { label, a: k.l, b: '', touch };
    }
  }

  /** Key hint for a player on this device, in the words of the design. */
  private keyHint(i: number): string {
    const cpu = this.cfg.demo || (i === 1 && this.cfg.vsCpu);
    if (this.cfg.online && i !== this.me) return '';
    if (cpu) return 'CPU';
    // This device's first player (and the online player) uses J/K + A/D; local player 2 uses , . and arrows;
    // on a console both use their gamepad.
    const first = this.cfg.online ? true : i === 0;
    const k = choreKeys(platform(), first, first && !!this.cfg.touch);
    switch (this.list[this.idx]) {
      case 'dishes': return `[${k.l}] [${k.h}] чергуй, щоб терти!`;
      case 'sweep': return `[${k.a}] [${k.d}] чергуй, щоб мести!`;
      case 'papers': return `[${k.l}] коли печатка в зеленому!`;
      case 'plants': return `тримай [${k.l}], відпусти в зеленому!`;
    }
  }

  private drawHud(): void {
    const g = this.hud.clear();
    const T = this.hudTxt;
    if (!T) return;
    const on = this.phase !== 'summary';
    for (const o of Object.values(T)) o.setVisible(on);
    if (!on) return;
    const names = [getDef(this.cfg.c1).name, getDef(this.cfg.c2).name];
    const cols = [fighterColor(this.cfg.c1), fighterColor(this.cfg.c2)];
    // progress of each side, done flags
    const prog = [0, 1].map((i) => {
      if (this.cfg.online && i !== this.me) return this.peerDone ? 1000 : this.peerProg;
      return this.race.c[i].done ? 1000 : this.race.c[i].progress();
    });
    // top bar: names, the rage meters (they grow while you work), the shared progress bar
    g.fillStyle(0x2a1a4a, 1).fillRect(0, 0, 1280, 110);
    const pill = this.phase === 'faceoff' ? 'Перед справами…'
      : `Справа ${this.idx + 1} з ${CHORES_PER_MATCH} · ${CHORE_INFO[this.list[this.idx]].name}`;
    T.pill.setText(pill);
    this.drawRage(g, prog);
    const bx = 24;
    const bw = 1232;
    const by = 76;
    const bh = 20;
    g.fillStyle(0xffffff, 1).fillRoundedRect(bx, by, bw, bh, bh / 2);
    g.fillStyle(cols[0], 1).fillRect(bx + 8, by, ((bw / 2 - 8) * prog[0]) / 1000, bh);
    const w1 = ((bw / 2 - 8) * prog[1]) / 1000;
    g.fillStyle(cols[1], 1).fillRect(bx + bw - 8 - w1, by, w1, bh);
    g.lineStyle(4, 0x141414, 1).strokeRoundedRect(bx, by, bw, bh, bh / 2);
    const status = (i: number) => (prog[i] >= 1000 ? 'готово' : `${Math.round(prog[i] / 10)}%`);
    T.n0.setText(`${names[0]} · ${status(0)}`).setColor(`#${cols[0].toString(16).padStart(6, '0')}`);
    T.n1.setText(`${names[1]} · ${status(1)}`).setColor(`#${cols[1].toString(16).padStart(6, '0')}`);
    if (this.phase === 'faceoff') {
      // the quarrel fills everything under the top bar
      for (const o of [T.h0, T.h1, T.rush]) o.setVisible(false);
      g.fillStyle(0x000000, 1).fillRect(0, 104, 1280, 6);
      return;
    }
    // gap between the panels, bottom bar
    g.fillStyle(0x000000, 1).fillRect(0, 104, 1280, 6).fillRect(PANEL_W, 110, 8, PANEL_H);
    g.fillStyle(0x2ec4b6, 1).fillRect(0, 600, 1280, 120);
    g.fillStyle(0x000000, 1).fillRect(0, 600, 1280, 6);
    T.h0.setText(this.keyHint(0));
    T.h1.setText(this.keyHint(1));
    if (this.cfg.touch && !this.cfg.demo) {
      // keep the touch player's hint clear of the on-screen stick (left) and buttons (right)
      const mine = this.cfg.online ? this.me : 0;
      (mine === 0 ? T.h0 : T.h1).setPosition(270, 660).setOrigin(0, 0.5);
    }
    for (let i = 0; i < 2; i++) {
      const waitingFor = prog[i] >= 1000 && prog[1 - i] < 1000;
      if (waitingFor) (i === 0 ? T.h0 : T.h1).setText(`${names[i]} уже чекає…`);
    }
    // rush countdown once someone is done
    const left = this.cfg.online
      ? (this.deadline < CHORE_LIMIT ? this.deadline - this.f : -1)
      : (this.race.deadline < CHORE_LIMIT ? this.race.deadline - this.race.frame : -1);
    const show = this.phase === 'play' && left > 0;
    T.rush.setVisible(show).setText(`ПОСПІШАЙ! ${Math.ceil(left / 60)} с`);
  }

  /**
   * Rage meters in the top bar, filling from the outer edge like in the fight. Solid = earned
   * from finished chores, lighter = the current chore's share, growing with progress.
   */
  private drawRage(g: Phaser.GameObjects.Graphics, prog: number[]): void {
    const T = this.hudTxt!;
    // once a chore is over its time is in this.times and its rage is banked for real
    const current = this.phase === 'play' && this.times.length === this.idx;
    const live = liveRage(this.times, current ? [prog[0], prog[1]] : [0, 0]);
    const y = 40;
    const h = 24;
    for (let i = 0; i < 2; i++) {
      const total = live.banked[i] + live.pending[i];
      this.shownRage[i] += (total - this.shownRage[i]) * 0.15;
      if (Math.abs(total - this.shownRage[i]) < 1) this.shownRage[i] = total;
      if (live.banked[i] > this.lastBanked[i]) this.rageFlash[i] = 30; // a chore's rage just got banked
      this.lastBanked[i] = live.banked[i];
      if (this.rageFlash[i] > 0) this.rageFlash[i] -= 1;
      const x = i === 0 ? 24 : 1280 - 24 - RAGE_W;
      const fill = (from: number, w: number, color: number, alpha = 1) => {
        if (w <= 0) return;
        const inner = RAGE_W - 6;
        const ww = Math.min(w, inner - from);
        if (ww > 0) g.fillStyle(color, alpha).fillRect(i === 0 ? x + 3 + from : x + 3 + inner - from - ww, y + 3, ww, h - 6);
      };
      g.fillStyle(0x3a1420, 1).fillRoundedRect(x, y, RAGE_W, h, h / 2);
      const banked = Math.min(live.banked[i], this.shownRage[i]);
      const bw = (RAGE_W * banked) / RAGE_MAX;
      const pw = (RAGE_W * Math.max(0, this.shownRage[i] - banked)) / RAGE_MAX;
      fill(0, bw, this.rageFlash[i] % 10 >= 5 ? 0xffe066 : 0xff4a2a);
      const pulse = 0.65 + Math.sin(this.time.now / 120) * 0.2;
      fill(bw, pw, 0xffa23a, pulse);
      g.lineStyle(4, 0x141414, 1).strokeRoundedRect(x, y, RAGE_W, h, h / 2);
      const bonus = Math.floor((RAGE_BONUS * Math.round(this.shownRage[i])) / RAGE_MAX);
      (i === 0 ? T.r0 : T.r1).setText(bonus > 0 ? `ГНІВ +${bonus}%` : 'ГНІВ')
        .setColor(this.rageFlash[i] > 0 ? '#ffe066' : '#ff9a6a').setAlpha(this.shownRage[i] > 0 ? 1 : 0.6);
    }
  }

  private showSummary(): void {
    for (const v of this.views) v.destroy();
    this.views = [];
    this.phase = 'summary';
    this.t = 0;
    this.drawHud();
    (this.children.getByName('header') as Phaser.GameObjects.Text).setText('Підсумок справ').setVisible(true);
    const res = (this.result = choresResult(this.times));
    const names = [getDef(this.cfg.c1).name, getDef(this.cfg.c2).name];
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => (this.summary.push(o), o);
    const txt = (x: number, y: number, s: string, size = 24, color = '#ffffff', bold = false) =>
      add(this.add.text(x, y, s, { fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: bold ? 'bold' : '' }));
    const fmt = (t: ChoreTime) => (t === null ? `не встиг (+${CHORE_LIMIT / 60} с)` : fmtSeconds(t));
    const colX = [640, 900];
    txt(colX[0], 70, names[0], 28, cssColor(this.cfg.c1), true).setOrigin(0.5, 0);
    txt(colX[1], 70, names[1], 28, cssColor(this.cfg.c2), true).setOrigin(0.5, 0);
    this.list.forEach((id, k) => {
      const y = 120 + k * 46;
      txt(140, y, CHORE_INFO[id].name, 24);
      for (let i = 0; i < 2; i++) {
        const [a, b] = this.times[k];
        const mine = i === 0 ? a : b;
        const theirs = i === 0 ? b : a;
        const won = mine !== null && (theirs === null || mine < theirs);
        txt(colX[i], y, fmt(mine) + (won ? '  ★' : ''), 24, won ? '#ffe066' : '#ffffff').setOrigin(0.5, 0);
      }
    });
    const y2 = 120 + this.list.length * 46 + 16;
    txt(140, y2, 'Разом', 24, '#d8c8ff', true);
    for (let i = 0; i < 2; i++) txt(colX[i], y2, fmtSeconds(res.totals[i]), 24, '#d8c8ff', true).setOrigin(0.5, 0);

    // rage bars
    const g = add(this.add.graphics());
    for (let i = 0; i < 2; i++) {
      const y = y2 + 70 + i * 60;
      txt(140, y - 4, `Гнів: ${names[i]}`, 22, '#ff9a6a', true);
      g.fillStyle(0x3a1420).fillRect(440, y, 600, 22);
      g.fillStyle(0xff5a1f).fillRect(440, y, (600 * res.rage[i]) / RAGE_MAX, 22);
      txt(1060, y - 4, `+${Math.floor((RAGE_BONUS * res.rage[i]) / RAGE_MAX)}% урону`, 22, '#ff9a6a');
    }
    const firstTxt = res.first < 0 ? 'Нічия у справах: ніхто не має форри.'
      : `${names[res.first]} впорався першим і б'є першим: ${names[1 - res.first]} ще задихається 1,5 с!`;
    txt(640, y2 + 200, firstTxt, 24, '#ffe066', true).setOrigin(0.5, 0);
    add(button(this, 640, 650, 360, 76, `До бою!  (${prompt('ok')})`, () => this.toFight(), { size: 28, fill: 0xffe066 }).container);
  }

  private toFight(): void {
    if (!this.result) return;
    const { c1, c2, vsCpu, touch, demo, seed, online, cpuLevel } = this.cfg;
    const cfg: MatchConfig = {
      c1, c2, vsCpu, touch, demo, seed, cpuLevel, rage: this.result.rage, first: this.result.first, day: true, online,
    };
    this.scene.start('match', cfg);
  }
}

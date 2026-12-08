// Step 2 of the day: three random household chores, both players at once.
// Faster = more starting rage; whoever finishes all chores first strikes first.
import Phaser from 'phaser';
import { getDef } from '../sim/fighter-defs.ts';
import {
  CHORE_INFO, CHORES_PER_MATCH, CHORE_LIMIT, ChoreRace, RUSH_FRAMES, type ChoreTime, choresResult, pickChores,
  type ChoreId, type ChoresResult,
} from '../sim/chores.ts';
import { RAGE_BONUS, RAGE_MAX } from '../sim/match-sim.ts';
import { ChoreBot } from '../input/chore-bot.ts';
import { LocalInput } from '../input/local-input.ts';
import { keys } from '../input/keyboard.ts';
import { TouchControls } from '../input/touch-controls.ts';
import type { InputSource } from '../input/input-source.ts';
import { ChoreView } from '../view/chore-view.ts';
import { FONT } from '../view/theme.ts';
import { button } from './button.ts';
import { P_COLORS, P_CSS, fmtSeconds, type DayConfig } from './flow.ts';
import type { MatchConfig } from './match-scene.ts';
import { net } from '../net/net-client.ts';
import { sfx } from '../view/sfx.ts';

const STEP_MS = 1000 / 60;
const INTRO = 110;
const OUTRO = 120;

type Phase = 'intro' | 'play' | 'outro' | 'summary';

export class ChoresScene extends Phaser.Scene {
  private cfg!: DayConfig & { slot: number };
  private list: ChoreId[] = [];
  private idx = 0;
  private race!: ChoreRace;
  private phase: Phase = 'intro';
  private t = 0;
  private times: [ChoreTime, ChoreTime][] = [];
  private views: ChoreView[] = [];
  private inputs!: InputSource[];
  private bots: (ChoreBot | null)[] = [];
  private touch!: TouchControls;
  private banner!: Phaser.GameObjects.Text;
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

  constructor() {
    super('chores');
  }

  init(cfg: DayConfig & { slot: number }): void {
    this.cfg = cfg;
    this.list = pickChores(cfg.seed);
    this.idx = 0;
    this.times = [];
    this.acc = 0;
    this.summary = [];
    this.result = null;
    this.peerFinal = new Map();
  }

  private get me(): number {
    return this.cfg.online?.me ?? -1;
  }

  create(): void {
    const { cfg } = this;
    this.cameras.main.setBackgroundColor(0x1b0d33);
    const k = keys();
    this.touch = new TouchControls(this, cfg.touch && !cfg.demo);
    const cpu = [!!cfg.demo, !!cfg.demo || cfg.vsCpu];
    this.bots = cpu.map((c, i) => (c ? new ChoreBot(cfg.demo ? 7 + i * 2 : 12, cfg.seed + i) : null));
    this.inputs = [
      new LocalInput(0, k, cfg.vsCpu || cfg.online ? [0, 1, 2, 3] : [0], this.touch),
      new LocalInput(1, k, [1]),
    ];
    this.banner = this.add.text(640, 360, '', {
      fontFamily: FONT, fontSize: '54px', color: '#ffe066', fontStyle: 'bold', align: 'center',
    }).setOrigin(0.5).setStroke('#2a0b4a', 12).setDepth(50);
    this.add.text(640, 14, '', { fontFamily: FONT, fontSize: '22px', color: '#d8c8ff' }).setOrigin(0.5, 0)
      .setName('header');
    const off = k.onPress((code) => {
      if (code === 'Escape') {
        if (cfg.online) net().close();
        this.scene.start('menu');
      }
      if ((code === 'Enter' || code === 'KeyJ' || code === 'Space') && this.phase === 'summary') this.toFight();
    });
    const offs = [off];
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
  }

  private startChore(): void {
    for (const v of this.views) v.destroy();
    const id = this.list[this.idx];
    this.race = new ChoreRace(id, this.cfg.seed * 31 + this.idx);
    const names = [getDef(this.cfg.c1).name, getDef(this.cfg.c2).name];
    const mine = this.cfg.touch ? 'стік, Л, С' : 'WASD, J, K';
    const hints = this.cfg.online
      ? [0, 1].map((i) => (i === this.me ? mine : 'онлайн'))
      : [this.cfg.demo ? 'CPU' : mine, this.cfg.demo || this.cfg.vsCpu ? 'CPU' : 'стрілки, «,» «.»'];
    this.f = 0;
    this.deadline = CHORE_LIMIT;
    this.peerProg = 0;
    this.peerDone = false;
    this.sentFinal = false;
    this.views = [0, 1].map((i) => new ChoreView(this, 20 + i * 630, 50, 610, 470, P_COLORS[i], names[i], hints[i]));
    this.phase = 'intro';
    this.t = INTRO;
    this.heard = [0, 1].map(() => ({ step: 0, mistakes: 0, done: false }));
    (this.children.getByName('header') as Phaser.GameObjects.Text)
      .setText(`Справа ${this.idx + 1} з ${CHORES_PER_MATCH}`);
  }

  private stepOnce(): void {
    switch (this.phase) {
      case 'intro':
        this.inputs.forEach((i) => i.read());
        if (--this.t <= 0) {
          this.phase = 'play';
          sfx.bell();
        }
        break;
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

  override update(_time: number, delta: number): void {
    this.acc += Math.min(delta, 250);
    while (this.acc >= STEP_MS) {
      this.acc -= STEP_MS;
      this.stepOnce();
    }
    if (this.phase === 'summary') {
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
      this.views[1 - me].drawGhost(this.list[this.idx], this.peerProg, this.peerDone, final, this.sentFinal);
    } else {
      const rush = r.deadline < CHORE_LIMIT ? r.deadline - r.frame : -1;
      for (let i = 0; i < 2; i++) {
        const c = r.c[i];
        this.views[i].draw(c, c.over ? -1 : this.phase === 'outro' && !c.done ? 0 : rush, r.frame);
      }
    }
    this.playSounds();
    const info = CHORE_INFO[this.list[this.idx]];
    if (this.phase === 'intro') {
      this.banner.setText(`${info.name}!\n${this.t > 40 ? 'Приготуйтесь…' : 'ВПЕРЕД!'}`).setVisible(true);
    } else this.banner.setVisible(false);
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

  private showSummary(): void {
    for (const v of this.views) v.destroy();
    this.views = [];
    this.phase = 'summary';
    this.t = 0;
    (this.children.getByName('header') as Phaser.GameObjects.Text).setText('Підсумок справ');
    const res = (this.result = choresResult(this.times));
    const names = [getDef(this.cfg.c1).name, getDef(this.cfg.c2).name];
    const add = <T extends Phaser.GameObjects.GameObject>(o: T) => (this.summary.push(o), o);
    const txt = (x: number, y: number, s: string, size = 24, color = '#ffffff', bold = false) =>
      add(this.add.text(x, y, s, { fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: bold ? 'bold' : '' }));
    const fmt = (t: ChoreTime) => (t === null ? 'не встиг' : fmtSeconds(t));
    const colX = [640, 900];
    txt(colX[0], 70, names[0], 28, P_CSS[0], true).setOrigin(0.5, 0);
    txt(colX[1], 70, names[1], 28, P_CSS[1], true).setOrigin(0.5, 0);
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
    add(button(this, 640, 650, 360, 76, "До бою!  (J / Enter)", () => this.toFight(), { size: 28 }).container);
  }

  private toFight(): void {
    if (!this.result) return;
    const { c1, c2, vsCpu, touch, demo, seed, slot, online } = this.cfg;
    const cfg: MatchConfig = {
      c1, c2, vsCpu, touch, demo, seed, slot, rage: this.result.rage, first: this.result.first, day: true, online,
    };
    this.scene.start('match', cfg);
  }
}

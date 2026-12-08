// Runs a local match: reads inputs, steps the sim at a fixed 60 Hz, feeds the views.
import Phaser from 'phaser';
import { MatchSim, P } from '../sim/match-sim.ts';
import { CpuAI } from '../input/cpu-ai.ts';
import { LocalInput } from '../input/local-input.ts';
import { keys } from '../input/keyboard.ts';
import { TouchControls } from '../input/touch-controls.ts';
import type { InputSource } from '../input/input-source.ts';
import { FighterView } from '../view/fighter-view.ts';
import { StageView } from '../view/stage-view.ts';
import { Hud } from '../view/hud.ts';
import { button } from './button.ts';
import type { DayConfig } from './flow.ts';

export interface MatchConfig {
  c1: string;
  c2: string;
  vsCpu: boolean;
  touch: boolean;
  /** CPU vs CPU demo (used by the screenshot tool) */
  demo?: boolean;
  /** starting rage of each player (from the chores), 0..RAGE_MAX */
  rage?: [number, number];
  /** schedule slot (hour buffs) */
  slot?: number;
  /** who finished the chores first (head start) */
  first?: number;
  seed?: number;
  /** came through the whole day (schedule → chores); rematch starts a new day */
  day?: boolean;
}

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

  constructor() {
    super('match');
  }

  init(cfg: MatchConfig): void {
    this.cfg = cfg;
    this.acc = 0;
    this.paused = false;
  }

  create(): void {
    const { c1, c2, vsCpu, touch, demo } = this.cfg;
    const sim = (this.sim = new MatchSim(c1, c2, { rage: this.cfg.rage, slot: this.cfg.slot, first: this.cfg.first }));
    this.stage = new StageView(this, sim);
    this.fighters = [new FighterView(this, sim, 0), new FighterView(this, sim, 1)];
    this.hud = new Hud(this, sim);
    this.touch = new TouchControls(this, touch);

    const k = keys();
    const seed = demo ? 7 : (Date.now() & 0x7fffffff);
    const p1: InputSource = demo ? new CpuAI(sim, 0, seed + 1) : new LocalInput(0, k, vsCpu ? [0, 1, 2, 3] : [0], this.touch);
    const p2: InputSource = vsCpu || demo ? new CpuAI(sim, 1, seed) : new LocalInput(1, k, [1]);
    this.inputs = [p1, p2];

    const W = this.scale.width;
    button(this, W / 2, 122, 110, 48, 'Меню', () => this.toMenu(), { size: 22 }).container.setDepth(150);
    this.endPanel = this.add.container(0, 0, [
      button(this, W / 2 - 150, 500, 260, 76, this.cfg.day ? 'Новий день (J / Enter)' : 'Реванш (J / Enter)', () => this.rematch()).container,
      button(this, W / 2 + 150, 500, 260, 76, 'Меню (Esc)', () => this.toMenu()).container,
    ]).setDepth(150).setVisible(false);

    const off = k.onPress((code) => {
      switch (code) {
        case 'Escape':
          this.toMenu();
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
  }

  private toMenu(): void {
    this.scene.start('menu');
  }

  private rematch(): void {
    const { c1, c2, vsCpu, touch, demo, day } = this.cfg;
    if (day) {
      const next: DayConfig = { c1, c2, vsCpu, touch, demo, seed: ((this.cfg.seed ?? 1) * 1103515245 + 12345) & 0x7fffffff };
      this.scene.start('schedule', next);
      return;
    }
    this.scene.restart(this.cfg);
  }

  /** Advances exactly one sim frame. */
  stepOnce(): void {
    const b0 = this.inputs[0].read();
    const b1 = this.inputs[1].read();
    this.sim.step(b0, b1);
    for (const e of this.sim.events) {
      this.hud.addEvent(e);
      this.stage.addEvent(e);
    }
    this.stage.tick();
    this.hud.tick();
  }

  override update(_time: number, delta: number): void {
    if (!this.paused) {
      // Fixed 60 Hz steps, independent of the display refresh rate.
      this.acc += Math.min(delta, 250);
      while (this.acc >= STEP_MS) {
        this.acc -= STEP_MS;
        this.stepOnce();
      }
    }
    this.stage.draw();
    // The attacker is drawn on top.
    const [a, b] = this.sim.f;
    this.fighters[0].setDepth(a.state === 6 && b.state !== 6 ? 12 : 10);
    this.fighters[1].setDepth(11);
    for (const f of this.fighters) f.update();
    this.hud.draw();
    this.touch.draw();
    this.endPanel.setVisible(this.sim.phase === P.MATCH_END);
  }

  /** For tools and debugging. */
  get simulation(): MatchSim {
    return this.sim;
  }
}

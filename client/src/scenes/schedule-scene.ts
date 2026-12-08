// Step 1 of the day: agree on the fight hour. Players take turns proposing an
// hour; the other accepts or counters. After 3 rejections the hour is random.
// Each hour buffs or debuffs each fighter differently.
import Phaser from 'phaser';
import { getDef } from '../sim/fighter-defs.ts';
import { H, L, LEFT, RIGHT } from '../sim/input-bits.ts';
import { MAX_REJECTS, SLOTS, Schedule, cpuScheduleMove, slotLabel } from '../sim/schedule.ts';
import { LocalInput } from '../input/local-input.ts';
import { keys } from '../input/keyboard.ts';
import { FONT } from '../view/theme.ts';
import { buffEffects, buffSign } from '../view/buff-text.ts';
import { button } from './button.ts';
import { EdgeInput } from './edge-input.ts';
import { P_COLORS, P_CSS, type DayConfig } from './flow.ts';
import { net } from '../net/net-client.ts';

const CARD_W = 146;
const CARD_H = 330;
const GAP = 7;
const X0 = (1280 - (SLOTS * CARD_W + (SLOTS - 1) * GAP)) / 2;
const Y0 = 120;
const CPU_DELAY = 50;

export class ScheduleScene extends Phaser.Scene {
  private cfg!: DayConfig;
  private s!: Schedule;
  private cursor = [2, 5];
  private ins!: EdgeInput[];
  private g!: Phaser.GameObjects.Graphics;
  private status!: Phaser.GameObjects.Text;
  private sub!: Phaser.GameObjects.Text;
  private btnA!: ReturnType<typeof button>;
  private btnB!: ReturnType<typeof button>;
  private cpuT = 0;
  private endT = 0;

  constructor() {
    super('schedule');
  }

  init(cfg: DayConfig): void {
    this.cfg = cfg;
    this.s = new Schedule(cfg.seed, 0);
    this.cursor = [2, 5];
    this.cpuT = CPU_DELAY;
    this.endT = 0;
  }

  private isCpu(who: number): boolean {
    return !!this.cfg.demo || (who === 1 && this.cfg.vsCpu);
  }

  /** Online: the other player's turns come over the network. */
  private isRemote(who: number): boolean {
    return !!this.cfg.online && who !== this.cfg.online.me;
  }

  /** Can this device act for `who` right now? */
  private isLocal(who: number): boolean {
    return !this.isCpu(who) && !this.isRemote(who);
  }

  create(): void {
    const k = keys();
    const defs = [getDef(this.cfg.c1), getDef(this.cfg.c2)];
    this.cameras.main.setBackgroundColor(0x1b0d33);
    const txt = (x: number, y: number, size: number, color = '#ffffff', bold = false) =>
      this.add.text(x, y, '', { fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: bold ? 'bold' : '', align: 'center' });
    txt(640, 22, 44, '#ffe066', true).setOrigin(0.5, 0).setText("Коли б'ємось?").setStroke('#2a0b4a', 8);
    txt(640, 78, 18, '#d8c8ff').setOrigin(0.5, 0)
      .setText(`Домовтеся про годину бою. Після ${MAX_REJECTS} відмов годину вибере доля.`);
    this.g = this.add.graphics();

    for (let k2 = 0; k2 < SLOTS; k2++) {
      const x = X0 + k2 * (CARD_W + GAP);
      txt(x + CARD_W / 2, Y0 + 10, 30, '#ffffff', true).setOrigin(0.5, 0).setText(slotLabel(k2));
      for (let i = 0; i < 2; i++) {
        const b = defs[i].hours[k2];
        const y = Y0 + 60 + i * 135;
        txt(x + CARD_W / 2, y, 15, P_CSS[i], true).setOrigin(0.5, 0).setText(defs[i].name);
        txt(x + CARD_W / 2, y + 20, 14, '#ffffff').setOrigin(0.5, 0).setText(b.label)
          .setWordWrapWidth(CARD_W - 12);
        const eff = buffEffects(b);
        const sign = buffSign(b);
        txt(x + CARD_W / 2, y + 62, 15, sign > 0 ? '#7dff8a' : sign < 0 ? '#ff7a7a' : '#bbbbbb', true)
          .setOrigin(0.5, 0).setText(eff.length ? eff.join('\n') : 'без змін');
      }
      const zone = this.add.zone(x + CARD_W / 2, Y0 + CARD_H / 2, CARD_W, CARD_H).setInteractive({ useHandCursor: true });
      zone.on('pointerup', () => {
        if (this.isLocal(this.s.turn)) this.cursor[this.s.turn] = k2;
      });
    }

    this.status = txt(640, Y0 + CARD_H + 22, 30, '#ffffff', true).setOrigin(0.5, 0);
    this.sub = txt(640, Y0 + CARD_H + 64, 18, '#d8c8ff').setOrigin(0.5, 0);
    this.btnA = button(this, 640 - 190, 650, 340, 70, '', () => this.act(L), { size: 22 });
    this.btnB = button(this, 640 + 190, 650, 340, 70, '', () => this.act(H), { size: 22 });

    const solo = this.cfg.vsCpu || !!this.cfg.online;
    this.ins = [
      new EdgeInput(new LocalInput(0, k, solo ? [0, 1, 2, 3] : [0])),
      new EdgeInput(new LocalInput(1, k, [1])),
    ];
    const off = k.onPress((code) => {
      if (code === 'Escape') this.leave();
    });
    const offs = [off];
    if (this.cfg.online) {
      const n = net();
      offs.push(n.onPeer((m) => {
        if (m.k !== 'sch' || m.g !== this.cfg.seed) return false;
        const who = 1 - this.cfg.online!.me;
        if (m.a === 'p') this.s.propose(who, m.slot);
        else if (m.a === 'a') this.s.accept(who);
        else this.s.counter(who, m.slot);
        return true;
      }));
      offs.push(n.on((m) => {
        if (m.t === 'peer_left') this.status.setText('Суперник вийшов з гри');
      }));
    }
    this.events.once('shutdown', () => offs.forEach((f) => f()));
  }

  private leave(): void {
    if (this.cfg.online) net().close();
    this.scene.start('menu');
  }

  /** The player whose turn it is pressed L (propose / counter) or H (accept). */
  private act(btn: number): void {
    const s = this.s;
    const who = s.turn;
    if (s.done || !this.isLocal(who)) return;
    const slot = this.cursor[who];
    let a: 'p' | 'a' | 'c' | null = null;
    if (!s.open) {
      if (btn === L && s.propose(who, slot)) a = 'p';
    } else if (btn === H) {
      if (s.accept(who)) a = 'a';
    } else if (slot !== s.open.slot && s.counter(who, slot)) {
      a = 'c';
    }
    if (a && this.cfg.online) net().toPeer({ k: 'sch', g: this.cfg.seed, a, slot });
  }

  override update(): void {
    const s = this.s;
    const defs = [getDef(this.cfg.c1), getDef(this.cfg.c2)];
    if (!s.done) {
      const who = s.turn;
      if (this.isCpu(who)) {
        if (--this.cpuT <= 0) {
          cpuScheduleMove(s, who, defs[who], defs[1 - who]);
          this.cpuT = CPU_DELAY;
        }
        this.ins.forEach((i) => i.poll());
      } else if (this.isRemote(who)) {
        this.ins.forEach((i) => i.poll());
      } else {
        for (let i = 0; i < 2; i++) {
          const p = this.ins[i].poll();
          if (i !== who && !((this.cfg.vsCpu || this.cfg.online) && i === 0)) continue;
          if (p & LEFT) this.cursor[who] = (this.cursor[who] + SLOTS - 1) % SLOTS;
          if (p & RIGHT) this.cursor[who] = (this.cursor[who] + 1) % SLOTS;
          if (p & L) this.act(L);
          if (p & H) this.act(H);
        }
      }
    } else if (++this.endT > 130) {
      this.scene.start('chores', { ...this.cfg, slot: s.slot });
      return;
    }
    const on = this.cfg.online;
    this.draw(defs.map((d, i) => (on ? (i === on.me ? `Ви (${d.name})` : `Суперник (${d.name})`) : d.name)));
  }

  private draw(names: string[]): void {
    const s = this.s;
    const g = this.g.clear();
    const who = s.turn;
    for (let k = 0; k < SLOTS; k++) {
      const x = X0 + k * (CARD_W + GAP);
      const chosen = s.done && s.slot === k;
      const open = s.open?.slot === k;
      g.fillStyle(chosen ? 0x2f7a3a : open ? 0x6a3a12 : 0x2c1450, 1).fillRoundedRect(x, Y0, CARD_W, CARD_H, 14);
      // night / day tint strip
      const day = k >= 2 && k <= 6;
      g.fillStyle(day ? 0xffd84a : 0x3a4bd0, 0.5).fillRect(x + 8, Y0 + 50, CARD_W - 16, 4);
      if (open) g.lineStyle(4, P_COLORS[s.open!.who], 1).strokeRoundedRect(x, Y0, CARD_W, CARD_H, 14);
      if (!s.done && this.isLocal(who) && this.cursor[who] === k) {
        g.lineStyle(5, 0xffe066, 1).strokeRoundedRect(x - 4, Y0 - 4, CARD_W + 8, CARD_H + 8, 16);
      }
    }
    // rejection pips
    for (let r = 0; r < MAX_REJECTS; r++) {
      g.fillStyle(r < s.rejects ? 0xff5a5a : 0x3a2060).fillCircle(640 - 30 + r * 30, 600, 9);
    }

    const name = names[who];
    if (s.done) {
      this.status.setText(s.random ? `Не домовились! Доля обрала ${slotLabel(s.slot)}` : `Домовились: бій о ${slotLabel(s.slot)}!`);
      this.sub.setText('Далі хатні справи: хто швидше, той зліший!');
      this.btnA.container.setVisible(false);
      this.btnB.container.setVisible(false);
      return;
    }
    this.status.setColor(P_CSS[who]);
    const cpu = !this.isLocal(who);
    if (!s.open) {
      this.status.setText(cpu ? `${name} думає, яку годину запропонувати…` : `${name}: запропонуй годину`);
      this.sub.setText(cpu ? '' : who === 0 || this.cfg.online ? 'A / D — вибір, J — запропонувати (або торкнись картки)' : '← / → — вибір, «,» — запропонувати');
      this.btnA.setLabel(`Запропонувати ${slotLabel(this.cursor[who])}`);
      this.btnB.container.setVisible(false);
    } else {
      const o = slotLabel(s.open.slot);
      this.status.setText(cpu ? `${name} думає над ${o}…` : `${name}: ${names[s.open.who]} пропонує ${o}. Згоден?`);
      this.sub.setText(cpu ? '' : who === 0 || this.cfg.online ? 'K — прийняти, J — запропонувати іншу' : '«.» — прийняти, «,» — запропонувати іншу');
      this.btnA.setLabel(this.cursor[who] === s.open.slot ? 'Вибери іншу годину' : `Ні, краще ${slotLabel(this.cursor[who])}`);
      this.btnB.setLabel(`Прийняти ${o}`);
      this.btnB.container.setVisible(!cpu);
    }
    this.btnA.container.setVisible(!cpu);
  }
}

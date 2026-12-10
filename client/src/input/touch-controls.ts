// On-screen controls for phones: a floating 8-way stick on the left half and
// two attack buttons on the right. Multi-touch: each finger is tracked by its pointer id.
import Phaser from 'phaser';
import { H, L } from '../sim/input-bits.ts';
import { stickBits } from './stick.ts';
import { FONT } from '../view/theme.ts';
import { TapLatch } from './tap-latch.ts';

const STICK_R = 90;
const BTN_R = 62;

interface Btn {
  bit: number;
  x: number;
  y: number;
  label: string;
  col: number;
}

export class TouchControls {
  /** what is down right now (for drawing) */
  bits = 0;
  private readonly latch = new TapLatch();
  private stickId = -1;
  private center = { x: 0, y: 0 };
  private knob = { x: 0, y: 0 };
  private buttonFingers = new Map<number, number>();
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly buttons: Btn[];

  constructor(private readonly scene: Phaser.Scene, public visible: boolean) {
    const { width: w, height: h } = scene.scale;
    this.buttons = [
      { bit: L, x: w - 250, y: h - 110, label: 'Л', col: 0x5cd6ff },
      { bit: H, x: w - 110, y: h - 190, label: 'С', col: 0xff6fa8 },
    ];
    this.g = scene.add.graphics().setDepth(200);
    for (const b of this.buttons) {
      scene.add.text(b.x, b.y, b.label, { fontFamily: FONT, fontSize: '40px', color: '#ffffff', fontStyle: 'bold' })
        .setOrigin(0.5).setDepth(201).setVisible(visible);
    }
    scene.input.addPointer(3);
    scene.input.on('pointerdown', this.onDown, this);
    scene.input.on('pointermove', this.onMove, this);
    scene.input.on('pointerup', this.onUp, this);
    scene.input.on('pointerupoutside', this.onUp, this);
  }

  private onDown(p: Phaser.Input.Pointer): void {
    if (!this.visible) return;
    if (p.x < this.scene.scale.width * 0.45 && this.stickId === -1) {
      this.stickId = p.id;
      this.center = { x: p.x, y: p.y };
      this.knob = { x: p.x, y: p.y };
    } else {
      for (const b of this.buttons) {
        if (Math.hypot(p.x - b.x, p.y - b.y) < BTN_R * 1.5) this.buttonFingers.set(p.id, b.bit);
      }
    }
    this.recompute();
  }

  private onMove(p: Phaser.Input.Pointer): void {
    if (p.id === this.stickId && p.isDown) {
      this.knob = { x: p.x, y: p.y };
      this.recompute();
    }
  }

  private onUp(p: Phaser.Input.Pointer): void {
    if (p.id === this.stickId) this.stickId = -1;
    this.buttonFingers.delete(p.id);
    this.recompute();
  }

  private recompute(): void {
    let bits = 0;
    if (this.stickId !== -1) bits |= stickBits(this.knob.x - this.center.x, this.knob.y - this.center.y);
    for (const bit of this.buttonFingers.values()) bits |= bit;
    this.bits = bits;
    this.latch.set(bits);
  }

  /** Input for one frame; a tap shorter than a frame still shows up once. */
  read(): number {
    return this.latch.read();
  }

  draw(): void {
    const g = this.g.clear();
    if (!this.visible) return;
    const h = this.scene.scale.height;
    const home = this.stickId !== -1 ? this.center : { x: 150, y: h - 150 };
    g.fillStyle(0xffffff, 0.12).fillCircle(home.x, home.y, STICK_R);
    g.lineStyle(3, 0xffffff, 0.35).strokeCircle(home.x, home.y, STICK_R);
    let kx = home.x;
    let ky = home.y;
    if (this.stickId !== -1) {
      const dx = this.knob.x - home.x;
      const dy = this.knob.y - home.y;
      const d = Math.hypot(dx, dy);
      const k = d > STICK_R ? STICK_R / d : 1;
      kx += dx * k;
      ky += dy * k;
    }
    g.fillStyle(0xffffff, 0.35).fillCircle(kx, ky, 36);
    for (const b of this.buttons) {
      const pressed = (this.bits & b.bit) !== 0;
      g.fillStyle(b.col, pressed ? 0.7 : 0.35).fillCircle(b.x, b.y, BTN_R);
      g.lineStyle(3, b.col, 0.9).strokeCircle(b.x, b.y, BTN_R);
    }
  }
}

import Phaser from 'phaser';
import { FONT } from '../view/theme.ts';
import { sfx } from '../view/sfx.ts';

/** Dark text on light fills, white text on dark ones. */
function textColor(fill: number): string {
  const r = (fill >> 16) & 0xff;
  const g = (fill >> 8) & 0xff;
  const b = fill & 0xff;
  return 0.299 * r + 0.587 * g + 0.114 * b > 140 ? '#141414' : '#ffffff';
}

export interface Button {
  container: Phaser.GameObjects.Container;
  w: number;
  h: number;
  /** what a click does (also used by the gamepad focus) */
  press: () => void;
  setLabel: (s: string) => void;
}

/**
 * A rounded, tappable button in the design's sticker style: thick ink outline and a hard
 * shadow that the button "presses" into. Works with mouse and touch.
 */
export function button(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  onClick: () => void,
  opts: { size?: number; fill?: number } = {},
): Button {
  const fill = opts.fill ?? 0x2a1a4a;
  const bg = scene.add.graphics();
  const text = scene.add
    .text(0, 0, label, {
      fontFamily: FONT, fontSize: `${opts.size ?? 26}px`, color: textColor(fill), align: 'center', fontStyle: 'bold',
    })
    .setOrigin(0.5);
  const paint = (hover: boolean, down = false) => {
    const d = down ? 5 : 0;
    bg.clear();
    bg.fillStyle(0x000000, 1).fillRoundedRect(-w / 2 + 6, -h / 2 + 6, w, h, 14);
    bg.fillStyle(hover ? Phaser.Display.Color.ValueToColor(fill).lighten(12).color : fill, 1)
      .fillRoundedRect(-w / 2 + d, -h / 2 + d, w, h, 14);
    bg.lineStyle(4, 0x141414, 1).strokeRoundedRect(-w / 2 + d, -h / 2 + d, w, h, 14);
    text.setPosition(d, d);
  };
  paint(false);
  const zone = scene.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true });
  zone.on('pointerover', () => paint(true));
  zone.on('pointerout', () => paint(false));
  zone.on('pointerdown', () => paint(true, true));
  const press = () => {
    sfx.click();
    onClick();
  };
  zone.on('pointerup', () => {
    paint(true);
    press();
  });
  const container = scene.add.container(x, y, [bg, text, zone]);
  return { container, w, h, press, setLabel: (s) => text.setText(s) };
}

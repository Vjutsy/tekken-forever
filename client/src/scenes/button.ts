import Phaser from 'phaser';
import { FONT } from '../view/theme.ts';
import { sfx } from '../view/sfx.ts';

/** A rounded, tappable button. Works with mouse and touch. */
export function button(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  onClick: () => void,
  opts: { size?: number; fill?: number } = {},
): { container: Phaser.GameObjects.Container; setLabel: (s: string) => void } {
  const fill = opts.fill ?? 0x3a1d63;
  const bg = scene.add.graphics();
  const paint = (hover: boolean) => {
    bg.clear();
    bg.fillStyle(hover ? 0x5b3a90 : fill, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 16);
    bg.lineStyle(3, 0xa383ff, hover ? 1 : 0.6).strokeRoundedRect(-w / 2, -h / 2, w, h, 16);
  };
  paint(false);
  const text = scene.add
    .text(0, 0, label, { fontFamily: FONT, fontSize: `${opts.size ?? 26}px`, color: '#ffffff', align: 'center' })
    .setOrigin(0.5);
  const zone = scene.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true });
  zone.on('pointerover', () => paint(true));
  zone.on('pointerout', () => paint(false));
  zone.on('pointerup', () => {
    sfx.click();
    onClick();
  });
  const container = scene.add.container(x, y, [bg, text, zone]);
  return { container, setLabel: (s) => text.setText(s) };
}

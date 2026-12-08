import Phaser from 'phaser';
import { MenuScene } from './scenes/menu-scene.ts';
import { MatchScene, type MatchConfig } from './scenes/match-scene.ts';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 1280,
  height: 720,
  backgroundColor: '#1b0d33',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { activePointers: 4, gamepad: false },
  render: { antialias: true },
  scene: [MenuScene, MatchScene],
});

// ?demo=1 starts a CPU-vs-CPU match right away (used for screenshots).
const params = new URLSearchParams(location.search);
if (params.has('demo')) {
  game.events.once('ready', () => {
    const cfg: MatchConfig = {
      c1: params.get('p1') ?? 'glorp',
      c2: params.get('p2') ?? 'zix',
      vsCpu: true,
      touch: params.has('touch'),
      demo: true,
    };
    const rage = params.get('rage')?.split(',').map(Number);
    if (rage?.length === 2) cfg.rage = [rage[0], rage[1]];
    game.scene.start('match', cfg);
    game.scene.stop('menu');
  });
}

declare global {
  interface Window {
    __game?: Phaser.Game;
  }
}
window.__game = game;

// Online lobby: create a room (get a code) or join one by code. Then both
// sides say hello (who they play) and the host starts the day or the fight.
import Phaser from 'phaser';
import { CODE_ALPHABET, CODE_LENGTH, normalizeCode, type ServerMessage } from '../../../shared/src/protocol.ts';
import { ORDER, getDef } from '../sim/fighter-defs.ts';
import { keys } from '../input/keyboard.ts';
import { net } from '../net/net-client.ts';
import type { PeerMsg } from '../net/peer-msg.ts';
import { FONT } from '../view/theme.ts';
import { button } from './button.ts';
import { startOnline } from './flow.ts';
import { FocusNav } from './focus-nav.ts';
import { NAV_BACK, NAV_START, NAV_X } from '../input/pad-nav.ts';
import { PAD, applyCursor, platform } from '../input/platform.ts';

export interface LobbyConfig {
  char: string;
  touch: boolean;
  day: boolean;
  /** prefilled code from ?room=… */
  code?: string;
}

type Mode = 'choose' | 'busy' | 'waiting' | 'enter' | 'starting';

const ERRORS: Record<string, string> = {
  not_found: 'Кімнату з таким кодом не знайдено',
  full: 'У цій кімнаті вже двоє гравців',
  bad_code: 'Неправильний код',
  room_expired: 'Кімната застаріла, створіть нову',
  server_full: 'Сервер переповнений, спробуйте пізніше',
};

export class LobbyScene extends Phaser.Scene {
  private cfg!: LobbyConfig;
  private mode: Mode = 'choose';
  private typed = '';
  private title!: Phaser.GameObjects.Text;
  private status!: Phaser.GameObjects.Text;
  private codeTxt!: Phaser.GameObjects.Text;
  private chooseUi!: Phaser.GameObjects.Container;
  private enterUi!: Phaser.GameObjects.Container;
  private peerChar = '';
  private startedSent = false;

  constructor() {
    super('lobby');
  }

  init(cfg: LobbyConfig): void {
    this.cfg = cfg;
    this.mode = 'choose';
    this.typed = cfg.code ?? '';
    this.peerChar = '';
    this.startedSent = false;
  }

  create(): void {
    const W = 1280;
    this.cameras.main.setBackgroundColor(0x1b0d33);
    applyCursor();
    // Gamepad: the focus moves over every button (the code keys too); B goes back,
    // X erases, Start joins.
    const nav = new FocusNav(this);
    const t = (y: number, size: number, color = '#ffffff') =>
      this.add.text(W / 2, y, '', { fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: 'bold', align: 'center' })
        .setOrigin(0.5);
    this.title = t(70, 56, '#ffe066').setText('Гра онлайн').setStroke('#2a0b4a', 10);
    const pick = button(this, W / 2, 140, 420, 50, '', () => {
      if (this.mode !== 'choose' && this.mode !== 'enter') return;
      this.cfg.char = ORDER[(ORDER.indexOf(this.cfg.char as (typeof ORDER)[number]) + 1) % ORDER.length];
      pick.setLabel(pickLabel());
    }, { size: 22, fill: 0x2c1450 });
    const pickLabel = () => `Ви граєте за: ${getDef(this.cfg.char).name}  (змінити)`;
    pick.setLabel(pickLabel());
    this.codeTxt = t(260, 96, '#ffffff').setStroke('#2a0b4a', 12);
    this.status = t(360, 26, '#d8c8ff');

    const create = button(this, W / 2, 300, 520, 84, 'Створити кімнату', () => this.createRoom(), { size: 30 });
    const enter = button(this, W / 2, 410, 520, 84, 'Увійти за кодом', () => this.showEnter(), { size: 30 });
    nav.add(create, enter, pick);
    this.chooseUi = this.add.container(0, 0, [create.container, enter.container]);

    // On-screen keyboard: works with touch, mouse and a real keyboard.
    const keysUi: Phaser.GameObjects.GameObject[] = [];
    const perRow = 11;
    [...CODE_ALPHABET].forEach((ch, i) => {
      const x = W / 2 - ((perRow - 1) * 74) / 2 + (i % perRow) * 74;
      const y = 400 + Math.floor(i / perRow) * 70;
      const b = button(this, x, y, 64, 58, ch, () => this.type(ch), { size: 26 });
      nav.add(b);
      keysUi.push(b.container);
    });
    const pad = platform() === 'console';
    const erase = button(this, W / 2 - 150, 620, 250, 62, pad ? `⌫ Стерти (${PAD.x})` : '⌫ Стерти', () => this.type('back'), { size: 24 });
    const join = button(this, W / 2 + 150, 620, 250, 62, pad ? 'Увійти (Start)' : 'Увійти', () => this.joinRoom(), { size: 26 });
    nav.add(erase, join);
    keysUi.push(erase.container, join.container);
    this.enterUi = this.add.container(0, 0, keysUi).setVisible(false);

    nav.add(button(this, 110, 40, 180, 52, pad ? `← Назад (${PAD.b})` : '← Назад', () => this.back(), { size: 22 }));
    this.events.on('update', () => {
      const p = nav.update();
      if (p & NAV_BACK) this.back();
      else if (this.mode === 'enter' && p & NAV_X) this.type('back');
      else if (this.mode === 'enter' && p & NAV_START) this.joinRoom();
    });

    const offKeys = keys().onPress((code) => {
      if (code === 'Escape') return this.back();
      if (this.mode !== 'enter') return;
      if (code === 'Backspace') this.type('back');
      else if (code === 'Enter' || code === 'NumpadEnter') this.joinRoom();
      else {
        const m = /^(?:Key([A-Z])|Digit([0-9])|Numpad([0-9]))$/.exec(code);
        const ch = m?.[1] ?? m?.[2] ?? m?.[3];
        if (ch && CODE_ALPHABET.includes(ch)) this.type(ch);
      }
    });
    const n = net();
    const offNet = n.on((m) => this.onServer(m));
    const offPeer = n.onPeer((m) => this.onPeer(m));
    this.events.once('shutdown', () => {
      offKeys();
      offNet();
      offPeer();
      this.events.off('update');
    });
    if (this.cfg.code) this.showEnter();
    this.refresh();
  }

  private back(): void {
    net().close();
    this.scene.start('menu');
  }

  private showEnter(): void {
    this.mode = 'enter';
    this.refresh();
  }

  private type(ch: string): void {
    if (ch === 'back') this.typed = this.typed.slice(0, -1);
    else if (this.typed.length < CODE_LENGTH) this.typed += ch;
    this.refresh();
  }

  private async createRoom(): Promise<void> {
    this.mode = 'busy';
    this.refresh('Підключаюсь до сервера… (безкоштовний сервер може прокидатись до хвилини)');
    try {
      await net().connect();
    } catch {
      this.mode = 'choose';
      return this.refresh('Сервер недоступний. Спробуйте ще раз за хвилину.');
    }
    net().send({ t: 'create' });
  }

  private async joinRoom(): Promise<void> {
    const code = normalizeCode(this.typed);
    if (!code) return this.refresh(`Код має ${CODE_LENGTH} символів`);
    this.mode = 'busy';
    this.refresh('Підключаюсь…');
    try {
      await net().connect();
    } catch {
      this.mode = 'enter';
      return this.refresh('Сервер недоступний. Спробуйте ще раз за хвилину.');
    }
    net().send({ t: 'join', code });
  }

  private onServer(m: ServerMessage): void {
    const n = net();
    switch (m.t) {
      case 'created':
        this.mode = 'waiting';
        this.refresh('Надішліть цей код другові. Чекаю на суперника…');
        break;
      case 'joined':
        this.mode = 'starting';
        this.refresh("З'єднано! Готуємось…");
        n.toPeer({ k: 'hello', char: this.cfg.char });
        break;
      case 'peer_joined':
        this.mode = 'starting';
        this.refresh("Суперник прийшов! Готуємось…");
        n.toPeer({ k: 'hello', char: this.cfg.char });
        this.maybeStart();
        break;
      case 'peer_left':
        if (this.mode === 'starting' || this.mode === 'waiting') {
          this.mode = 'choose';
          n.close();
          this.refresh("З'єднання втрачено");
        }
        break;
      case 'error':
        this.mode = this.typed ? 'enter' : 'choose';
        n.close();
        this.refresh(ERRORS[m.reason] ?? `Помилка: ${m.reason}`);
        break;
    }
  }

  private onPeer(m: PeerMsg): boolean {
    if (m.k === 'hello') {
      this.peerChar = m.char;
      this.maybeStart();
      return true;
    }
    if (m.k === 'start' && net().slot === 1) {
      this.go(m.c1, m.c2, m.seed, m.day);
      return true;
    }
    return false;
  }

  /** Host: once both hellos are in, pick the seed and start both sides. */
  private maybeStart(): void {
    const n = net();
    if (n.slot !== 0 || !n.peerHere || !this.peerChar || this.startedSent) return;
    this.startedSent = true;
    const seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) & 0x7fffffff;
    n.toPeer({ k: 'start', c1: this.cfg.char, c2: this.peerChar, seed, day: this.cfg.day });
    this.go(this.cfg.char, this.peerChar, seed, this.cfg.day);
  }

  private go(c1: string, c2: string, seed: number, day: boolean): void {
    startOnline(this, c1, c2, seed, day, this.cfg.touch, net().slot);
  }

  private refresh(msg?: string): void {
    if (msg !== undefined) this.status.setText(msg);
    const m = this.mode;
    this.chooseUi.setVisible(m === 'choose');
    this.enterUi.setVisible(m === 'enter');
    const n = net();
    if (m === 'waiting' || (m === 'starting' && n.slot === 0)) this.codeTxt.setText(n.code).setY(240);
    else if (m === 'enter') this.codeTxt.setText(this.typed.padEnd(CODE_LENGTH, '_').split('').join(' ')).setY(230);
    else this.codeTxt.setText('');
    this.status.setY(m === 'enter' ? 320 : m === 'choose' ? 520 : 360);
    if (m === 'choose' && msg === undefined) this.status.setText('');
  }
}

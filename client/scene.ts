import * as Phaser from 'phaser';
import { CEIL, FLOOR, HELM_X, MOTOR_X, PUMP_X, ROOMS, TUBE_X, VIEW_H, VIEW_W } from '../shared/map.ts';
import { KEY } from '../shared/movement.ts';
import type { GameEvent, PlayerView, Snapshot } from '../shared/types.ts';
import { PLAYER_COLORS, FRAME, createArt } from './art.ts';
import { input } from './input.ts';
import { interpolated, net } from './net.ts';
import { Predictor } from './predict.ts';
import { placePrompt } from './ui.ts';

const ZOOM = 1.5; // intern 1920 x 1080, damit es auf großen Bildschirmen scharf bleibt

interface Figure {
  sprite: Phaser.GameObjects.Image;
  item: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  lastX: number;
  lastY: number;
  phase: number;
}
interface Effect { kind: string; x: number; y: number; age: number; seed: number }

export class BoatScene extends Phaser.Scene {
  predictor = new Predictor();
  private figures = new Map<string, Figure>();
  private items = new Map<number, Phaser.GameObjects.Image>();
  private cracks = new Map<number, Phaser.GameObjects.Image>();
  private ships = new Map<number, Phaser.GameObjects.Image>();
  private valves: Phaser.GameObjects.Image[] = [];
  private rocks: Phaser.GameObjects.TileSprite[] = [];
  private fly!: Phaser.GameObjects.Image;
  private helm!: Phaser.GameObjects.Image;
  private pump!: Phaser.GameObjects.Image;
  private prop!: Phaser.GameObjects.Image;
  private back!: Phaser.GameObjects.Graphics; // hinter den Figuren
  private front!: Phaser.GameObjects.Graphics; // Feuer und Wasser davor
  private sonar!: Phaser.GameObjects.Graphics;
  private bubbles = Array.from({ length: 36 }, () => ({ x: Math.random() * VIEW_W, y: Math.random() * VIEW_H, r: 1 + Math.random() * 3.5 }));
  private effects: Effect[] = [];
  private water = [0, 0, 0, 0, 0];
  private speed = 1;
  private clock = 0;

  constructor() {
    super('boot');
  }

  create(): void {
    createArt(this);
    const cam = this.cameras.main;
    cam.setZoom(ZOOM);
    cam.centerOn(VIEW_W / 2, VIEW_H / 2);
    this.add.image(640, 360, 'sea').setDepth(0);
    this.rocks = [
      this.add.tileSprite(640, 655, 1280, 150, 'rocks1').setDepth(1),
      this.add.tileSprite(640, 668, 1280, 130, 'rocks2').setDepth(2),
    ];
    this.prop = this.add.image(84, 432, 'prop').setScale(0.5).setDepth(9);
    this.add.image(640, 360, 'boat').setScale(0.5).setDepth(10);
    const wheel = (x: number, y: number, key: string) => this.add.image(x, y, key).setScale(0.5).setDepth(12);
    this.valves = ROOMS.map((r) => wheel(r.valveX, FLOOR[r.deck] - 66, 'valve'));
    this.fly = wheel(MOTOR_X - 12, FLOOR[0] - 48, 'fly');
    this.helm = wheel(HELM_X, FLOOR[0] - 48, 'helm');
    this.pump = wheel(PUMP_X, FLOOR[1] - 36, 'pumpwheel');
    this.back = this.add.graphics().setDepth(14);
    this.front = this.add.graphics().setDepth(30);
    this.sonar = this.add.graphics().setDepth(50);
    this.add.image(640, 360, 'vignette').setScale(2).setDepth(45);
  }

  onEvent(e: GameEvent): void {
    // Im Hintergrund wird nicht gezeichnet. Effekte würden sich dort nur ansammeln.
    if (document.hidden) return;
    if (this.effects.length > 20) this.effects.shift();
    this.effects.push({ kind: e.kind, x: e.x ?? 640, y: e.y ?? 380, age: 0, seed: Math.random() * 9 });
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (e.kind === 'treffer') this.cameras.main.shake(380, 0.009);
    if (e.kind === 'abgewehrt') this.cameras.main.shake(180, 0.003);
  }

  /** Alles auf Anfang, wenn eine Runde vorbei ist. */
  clear(): void {
    this.predictor.reset();
    this.effects = [];
    this.water.fill(0);
  }

  update(_t: number, ms: number): void {
    const dt = Math.min(ms / 1000, 0.05);
    this.clock += dt;
    const snap = net.snap;
    const view = interpolated();
    const running = snap ? !snap.motor.broken : true;
    this.speed += ((running ? 1 : 0) - this.speed) * Math.min(1, dt * 1.5);
    this.drawSea(dt, snap);
    this.fly.rotation += dt * 7 * this.speed;
    this.prop.scaleY = 0.5 * Math.cos(this.clock * 9 * (this.speed > 0.05 ? 1 : 0));
    this.pump.rotation += dt * (snap?.pump.boost ? 13 : 4) * this.speed;
    const pilot = snap?.players.find((p) => p.helm);
    const steer = pilot ? (pilot.keys & KEY.down ? 1 : 0) - (pilot.keys & KEY.up ? 1 : 0) : 0;
    this.helm.rotation += (steer * 0.9 - this.helm.rotation) * Math.min(1, dt * 6);
    const g = this.back.clear();
    const f = this.front.clear();
    this.sonar.clear();
    this.drawFigures(view, dt, snap);
    if (snap) {
      this.valves.forEach((v, i) => {
        v.rotation += ((snap.valves[i] ? Math.PI * 1.5 : 0) - v.rotation) * Math.min(1, dt * 6);
      });
      this.syncImages(this.items, snap.items, (i) => i.kind, (i) => [i.x, FLOOR[i.deck] - 13], 13, 0.45);
      this.syncImages(this.cracks, snap.leaks, () => 'crack', (l) => [l.x, l.y], 15, 0.5);
      this.drawMachines(g, snap);
      this.drawFire(f, snap);
      this.drawLeaks(f, snap);
      if (view) this.drawContacts(view);
      this.drawSonar(snap);
    } else {
      for (const map of [this.items, this.cracks, this.ships]) {
        for (const o of map.values()) o.destroy();
        map.clear();
      }
      for (const v of this.valves) v.rotation = 0;
    }
    this.drawWater(f, dt, snap);
    if (snap?.motor.broken) {
      // Notlicht
      f.fillStyle(0x050a10, 0.36);
      for (const r of ROOMS) f.fillRect(r.x0, CEIL[r.deck], r.x1 - r.x0, FLOOR[r.deck] - CEIL[r.deck]);
      f.fillStyle(0xea3322, 0.05 + 0.06 * Math.sin(this.clock * 4));
      f.fillRect(130, CEIL[0], 1002, 150).fillRect(220, CEIL[1], 862, 166);
    }
    this.drawEffects(f, dt);
  }

  private syncImages<T extends { id: number }>(
    map: Map<number, Phaser.GameObjects.Image>, list: T[], key: (t: T) => string, pos: (t: T) => number[], depth: number, scale: number,
  ): void {
    for (const [id, o] of map) {
      if (!list.some((t) => t.id === id)) {
        o.destroy();
        map.delete(id);
      }
    }
    for (const t of list) {
      let o = map.get(t.id);
      if (!o) {
        o = this.add.image(0, 0, key(t)).setScale(scale).setDepth(depth);
        map.set(t.id, o);
      }
      const [x, y] = pos(t);
      o.setPosition(x, y);
    }
  }

  private drawSea(dt: number, snap: Snapshot | null): void {
    const sink = ((snap?.depth ?? 50) - 50) * 0.7;
    this.rocks[0].tilePositionX += dt * 22 * this.speed;
    this.rocks[1].tilePositionX += dt * 52 * this.speed;
    this.rocks[0].y += (655 - sink * 0.6 - this.rocks[0].y) * dt * 4;
    this.rocks[1].y += (668 - sink - this.rocks[1].y) * dt * 4;
    // Blasen liegen hinter dem Boot
    const g = (this.data.get('bubbles') as Phaser.GameObjects.Graphics) ?? this.add.graphics().setDepth(5);
    this.data.set('bubbles', g);
    g.clear().lineStyle(1.4, 0x9fdfe0, 0.4);
    for (const b of this.bubbles) {
      b.y -= dt * (14 + b.r * 7);
      b.x -= dt * 60 * this.speed;
      if (b.y < -5) b.y = VIEW_H + 5;
      if (b.x < -5) b.x = VIEW_W + 5;
      g.strokeCircle(b.x + Math.sin(this.clock * 2 + b.r * 9) * 3, b.y, b.r);
    }
  }

  private drawFigures(view: ReturnType<typeof interpolated>, dt: number, snap: Snapshot | null): void {
    const players = snap?.players ?? [];
    for (const [id, fig] of this.figures) {
      if (!players.some((p) => p.id === id)) {
        fig.sprite.destroy();
        fig.item.destroy();
        fig.label.destroy();
        this.figures.delete(id);
      }
    }
    if (!snap || !view) {
      placePrompt(null);
      return;
    }
    for (const p of players) {
      const member = net.room?.members.find((m) => m.id === p.id);
      const color = member?.color ?? 0;
      let fig = this.figures.get(p.id);
      if (!fig) {
        const text = this.add.text(0, 0, member?.name ?? '', {
          fontFamily: 'Nunito, sans-serif', fontSize: '26px', fontStyle: '800', color: PLAYER_COLORS[color], stroke: '#10181c', strokeThickness: 7,
        }).setOrigin(0.5, 1).setScale(0.5).setDepth(41);
        fig = {
          sprite: this.add.image(0, 0, `sailor${color}`, 'idle0').setScale(0.5).setOrigin(0.5, (FRAME.h - 6) / FRAME.h).setDepth(20),
          item: this.add.image(0, 0, 'platte').setDepth(21),
          label: text, lastX: p.x, lastY: p.y, phase: 0,
        };
        this.figures.set(p.id, fig);
      }
      const isMe = p.id === net.me;
      let { x, y, dir, ladder } = p;
      if (isMe && p.online) {
        const m = this.predictor.step(performance.now(), dt, input.keys, p, snap);
        ({ x, y, dir, ladder } = m);
      } else {
        const a = view.a.players.find((q) => q.id === p.id) ?? p;
        const b = view.b.players.find((q) => q.id === p.id) ?? p;
        x = a.x + (b.x - a.x) * view.f;
        y = a.y + (b.y - a.y) * view.f;
        dir = b.dir;
        ladder = b.ladder;
      }
      this.pose(fig, p, x, y, dir, ladder, isMe);
    }
  }

  private pose(fig: Figure, p: PlayerView, x: number, y: number, dir: number, ladder: number | null, isMe: boolean): void {
    const moved = Math.abs(x - fig.lastX) + Math.abs(y - fig.lastY);
    fig.lastX = x;
    fig.lastY = y;
    const keys = isMe ? input.keys : p.keys;
    fig.phase += moved;
    let frame = p.carry ? 'carry0' : 'idle0';
    if (ladder !== null) frame = `climb${Math.floor(fig.phase / 16) % 2}`;
    else if (p.busy || p.helm) frame = `work${p.helm ? 0 : Math.floor(this.clock * 6) % 2}`;
    else if (moved > 0.15 && keys & (KEY.left | KEY.right)) frame = `walk${Math.floor(fig.phase / 13) % 4}`;
    fig.sprite.setFrame(frame).setPosition(x, y).setScale(0.5 * (p.helm ? 1 : dir), 0.5).setAlpha(p.online ? 1 : 0.45);
    if (p.carry) {
      const torpedo = p.carry === 'torpedo';
      fig.item.setVisible(true).setTexture(p.carry).setScale(0.45 * dir, 0.45)
        .setPosition(x + (ladder !== null ? 0 : dir * (torpedo ? 9 : 18)), y - (torpedo ? 34 : 30));
    } else fig.item.setVisible(false);
    const name = net.room?.members.find((m) => m.id === p.id)?.name ?? '';
    fig.label.setText(p.online ? name : `${name} (weg)`).setPosition(x, y - 76);
    if (isMe) placePrompt({ x, y: y - 92 });
  }

  private drawMachines(g: Phaser.GameObjects.Graphics, s: Snapshot): void {
    // Geladene Torpedos im Rohr
    for (let i = 0; i < 2; i++) {
      g.fillStyle(i < s.tubes ? 0x8fce5a : 0x2b2522, 1).fillCircle(TUBE_X + 20, FLOOR[1] - 68 + i * 38, 6);
      g.lineStyle(2.5, 0x1c1412, 1).strokeCircle(TUBE_X + 20, FLOOR[1] - 68 + i * 38, 6);
    }
    // Rauch, solange der Motor beschädigt ist
    if (s.motor.hp < 60) {
      for (let i = 0; i < 7; i++) {
        const t = (this.clock * 0.6 + i / 7) % 1;
        g.fillStyle(0x2a2624, 0.5 * (1 - t)).fillCircle(MOTOR_X + Math.sin(i * 5 + t * 4) * 22, FLOOR[0] - 90 - t * 55, 6 + t * 13);
      }
    }
    if (s.motor.hp < 100) this.bar(g, MOTOR_X, FLOOR[0] - 122, s.motor.hp / 100, s.motor.broken ? 0xea5a41 : 0x8fce5a);
    if (s.pump.on) {
      for (let i = 0; i < 4; i++) {
        const t = (this.clock * (s.pump.boost ? 1.8 : 0.8) + i / 4) % 1;
        g.fillStyle(0xbdf0f5, 0.9).fillCircle(PUMP_X - 96, FLOOR[1] - 40 - t * 100, 2.5);
      }
    }
    // Offenes Ventil: Wasser schießt herein
    s.valves.forEach((open, i) => {
      if (!open) return;
      const r = ROOMS[i];
      for (let k = 0; k < 14; k++) {
        const t = (this.clock * 2 + k / 14) % 1;
        g.fillStyle(0x7fd0ea, 0.85).fillCircle(r.valveX + (k % 5 - 2) * (3 + t * 5), FLOOR[r.deck] - 52 + t * 52, 3.5);
      }
    });
  }

  private bar(g: Phaser.GameObjects.Graphics, x: number, y: number, v: number, color: number): void {
    g.fillStyle(0x10181c, 1).fillRoundedRect(x - 27, y - 5, 54, 11, 5);
    if (v > 0.02) g.fillStyle(color, 1).fillRoundedRect(x - 25, y - 3, 50 * Math.min(1, v), 7, Math.min(3, 25 * v));
  }

  private drawLeaks(g: Phaser.GameObjects.Graphics, s: Snapshot): void {
    for (const l of s.leaks) {
      const floor = FLOOR[ROOMS[l.room].deck];
      const side = l.id % 2 ? 1 : -1;
      for (let k = 0; k < 16; k++) {
        const t = (this.clock * 1.7 + k / 16 + l.id * 0.37) % 1;
        const x = l.x + side * t * (26 + (k % 4) * 8);
        const y = l.y + t * t * (floor - l.y);
        g.fillStyle(k % 3 ? 0x7fd0ea : 0xd6f4fb, 0.9 - t * 0.4).fillCircle(x, y, 3.6 - t * 1.4);
      }
      if (l.progress > 0) this.bar(g, l.x, l.y - 32, l.progress, 0x8fce5a);
    }
  }

  private drawFire(g: Phaser.GameObjects.Graphics, s: Snapshot): void {
    for (const f of s.fires) {
      const deck = ROOMS[f.room].deck;
      const y = FLOOR[deck];
      const h = 22 + f.size * 62;
      g.fillStyle(0xff8a2a, 0.1 + 0.03 * Math.sin(this.clock * 11 + f.id)).fillCircle(f.x, y - h * 0.4, h);
      for (const [color, k] of [[0xb52a12, 1.12], [0xf2641f, 1], [0xffa92e, 0.68], [0xffe58a, 0.36]] as const) {
        g.fillStyle(color, 1);
        for (let i = -2; i <= 2; i++) {
          const flick = Math.sin(this.clock * (8 + i) + f.id * 3 + i * 2.1);
          const hh = h * k * (1 - Math.abs(i) * 0.2) * (0.85 + 0.17 * flick);
          const w = (9 + f.size * 9) * k;
          const x = f.x + i * (6 + f.size * 7) * k;
          const tip = x + flick * 5;
          g.fillTriangle(x - w, y - w * 0.6, x + w, y - w * 0.6, tip, y - hh);
          g.fillCircle(x, y - w * 0.62, w * 0.98 > hh ? hh * 0.6 : w);
        }
      }
      for (let i = 0; i < 4; i++) {
        const t = (this.clock * 0.7 + i / 4 + f.id * 0.3) % 1;
        g.fillStyle(0x241c1a, 0.34 * (1 - t)).fillCircle(f.x + Math.sin(t * 5 + i * 2) * 12, y - h - t * 34, 5 + t * 11);
      }
    }
    // Schaum aus dem Löscher
    for (const p of s.players) {
      if (p.busy !== 'feuer') continue;
      const fig = this.figures.get(p.id);
      if (!fig) continue;
      for (let i = 0; i < 16; i++) {
        const t = (this.clock * 2.4 + i / 16) % 1;
        g.fillStyle(0xf4fbff, 0.8 * (1 - t)).fillCircle(fig.lastX + p.dir * (24 + t * 70), fig.lastY - 30 + Math.sin(i * 7) * 14 * t + t * 14, 3 + t * 9);
      }
    }
  }

  private drawWater(g: Phaser.GameObjects.Graphics, dt: number, s: Snapshot | null): void {
    ROOMS.forEach((r, i) => {
      this.water[i] += ((s?.water[i] ?? 0) - this.water[i]) * Math.min(1, dt * 8);
      const level = this.water[i];
      if (level < 0.6) return;
      const floor = FLOOR[r.deck];
      const top = floor - (level / 100) * (floor - CEIL[r.deck]);
      const wave = Math.min(4, level * 0.4);
      const pts: Phaser.Math.Vector2[] = [];
      for (let k = 0; k <= 24; k++) {
        const x = r.x0 + ((r.x1 - r.x0) * k) / 24;
        const y = top + Math.sin(x * 0.045 + this.clock * 2.4) * wave + Math.sin(x * 0.09 - this.clock * 3.1) * wave * 0.4;
        pts.push(new Phaser.Math.Vector2(x, Math.max(CEIL[r.deck], y)));
      }
      g.fillStyle(0x2f8fbf, 0.56).fillPoints([...pts, new Phaser.Math.Vector2(r.x1, floor), new Phaser.Math.Vector2(r.x0, floor)], true);
      g.lineStyle(3, 0xc9f1fb, 0.85).strokePoints(pts, false);
    });
  }

  private drawContacts(view: NonNullable<ReturnType<typeof interpolated>>): void {
    // Was fast am Boot ist, sieht man vor dem Bug.
    const list = view.b.contacts.filter((c) => c.dist < 16);
    this.syncImages(this.ships, list, (c) => (c.kind === 'schuss' || c.kind === 'torpedo' ? 'torpedo' : c.kind), (c) => {
      const old = view.a.contacts.find((o) => o.id === c.id) ?? c;
      const dist = old.dist + (c.dist - old.dist) * view.f;
      return [1212 + dist * 7, 384 + (c.depth - view.b.depth) * 6];
    }, 8, 0.5);
    for (const c of list) if (c.kind === 'schuss') this.ships.get(c.id)?.setFlipX(true);
  }

  private drawSonar(s: Snapshot): void {
    const g = this.sonar;
    const x0 = 420, y0 = 606, w = 440, h = 104;
    g.fillStyle(0x07131a, 1).fillRoundedRect(x0 - 5, y0 - 5, w + 10, h + 10, 12);
    g.fillStyle(s.sonar ? 0x0c3b36 : 0x14262b, 1).fillRoundedRect(x0, y0, w, h, 8);
    if (!s.sonar) {
      for (let i = 0; i < 70; i++) {
        g.fillStyle(0x7f9a99, 0.12 + Math.random() * 0.16).fillRect(x0 + 8 + Math.random() * (w - 30), y0 + 8 + Math.random() * (h - 16), 14, 2);
      }
      return;
    }
    g.lineStyle(1, 0x3fae93, 0.35);
    for (let i = 1; i < 6; i++) g.lineBetween(x0 + (w * i) / 6, y0 + 4, x0 + (w * i) / 6, y0 + h - 4);
    for (let i = 1; i < 4; i++) g.lineBetween(x0 + 4, y0 + (h * i) / 4, x0 + w - 4, y0 + (h * i) / 4);
    const px = (d: number) => x0 + 40 + (d / 100) * (w - 56);
    const py = (d: number) => y0 + 9 + (d / 100) * (h - 18);
    // Eigene Fahrrinne: Was darin liegt, trifft uns.
    g.fillStyle(0x8df5cf, 0.1).fillRect(x0 + 40, py(s.depth) - 12, w - 44, 24);
    g.fillStyle(0xf6ead0, 1).fillEllipse(x0 + 24, py(s.depth), 30, 12).fillRect(x0 + 20, py(s.depth) - 10, 8, 6);
    const sweep = (this.clock * 0.45) % 1;
    g.lineStyle(3, 0x8df5cf, 0.55).lineBetween(x0 + 40 + sweep * (w - 46), y0 + 3, x0 + 40 + sweep * (w - 46), y0 + h - 3);
    for (const c of s.contacts) {
      if (c.dist > 100) continue;
      const x = px(c.dist), y = py(c.depth);
      if (c.kind === 'mine') {
        g.fillStyle(0xffb03a, 1).fillCircle(x, y, 5);
        g.lineStyle(1.5, 0xffb03a, 0.6).strokeCircle(x, y, 9);
      } else if (c.kind === 'jaeger') {
        g.fillStyle(0xff5d47, 1).fillEllipse(x, y, 25, 10).fillRect(x - 3, y - 9, 7, 6);
      } else if (c.kind === 'schuss') g.fillStyle(0xff5d47, 1).fillTriangle(x - 8, y, x + 6, y - 4, x + 6, y + 4);
      else g.fillStyle(0xb8ff8a, 1).fillTriangle(x + 8, y, x - 6, y - 4, x - 6, y + 4);
    }
  }

  private drawEffects(g: Phaser.GameObjects.Graphics, dt: number): void {
    this.effects = this.effects.filter((e) => (e.age += dt) < 0.8);
    for (const e of this.effects) {
      const t = e.age / 0.8;
      if (e.kind === 'treffer' || e.kind === 'abgewehrt') {
        g.fillStyle(0xfff0c0, (1 - t) * 0.7).fillCircle(e.x, e.y, 16 + t * 40);
        g.lineStyle(6 * (1 - t), 0xff8a2a, 1 - t).strokeCircle(e.x, e.y, 20 + t * 80);
      } else if (e.kind === 'repariert' || e.kind === 'motor-an' || e.kind === 'feuer-aus') {
        for (let i = 0; i < 8; i++) {
          const a = i * 0.785 + e.seed;
          const r = 8 + t * 38;
          g.fillStyle(e.kind === 'feuer-aus' ? 0xe8f4f8 : 0xffe58a, 1 - t).fillCircle(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, 5 * (1 - t) + 1);
        }
      }
    }
  }
}

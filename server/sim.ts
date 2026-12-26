import { DOORS, FLOOR, LADDERS, RACKS, ROOMS, deckAt, roomAt } from '../shared/map.ts';
import { KEY, move, speedFactor } from '../shared/movement.ts';
import { findTarget, type Target } from '../shared/interact.ts';
import { RULES } from '../shared/rules.ts';
import type { Fire, GameEvent, Item, Leak, PlayerView, Snapshot, Stats } from '../shared/types.ts';

export interface SimPlayer extends PlayerView {
  usePressed: boolean;
  dropPressed: boolean;
}

const START_X = [560, 740, 440, 860];

/** Der komplette Spielstand einer Runde. Kennt weder Netzwerk noch Browser. */
export class Sim {
  players = new Map<string, SimPlayer>();
  water = [0, 0, 0, 0, 0];
  leaks: Leak[] = [];
  fires: Fire[] = [];
  items: Item[] = [];
  valves = [false, false, false, false, false];
  motor = { hp: 100, broken: false };
  tubes = 0;
  boost = false;
  remaining = RULES.tripSeconds;
  time = 0;
  result: Snapshot['result'] = null;
  stats: Stats = { leaks: 0, fires: 0, kills: 0, hits: 0, seconds: 0 };
  auto = true; // Unglücke passieren von allein. In Tests abschaltbar.
  events: GameEvent[] = [];
  random: () => number;
  private nextId = 1;
  private leakTimer = 12;

  constructor(ids: string[], random: () => number = Math.random) {
    this.random = random;
    ids.forEach((id, i) => {
      this.players.set(id, {
        id, x: START_X[i % 4], y: FLOOR[0], dir: 1, ladder: null, keys: 0, ack: 0,
        carry: null, helm: false, busy: null, online: true, usePressed: false, dropPressed: false,
      });
    });
  }

  // ---------- Eingaben ----------

  setInput(id: string, seq: number, keys: number): void {
    const p = this.players.get(id);
    if (!p) return;
    // Kurze Tastendrücke merken, auch wenn sie zwischen zwei Rechenschritten liegen.
    if (keys & KEY.use && !(p.keys & KEY.use)) p.usePressed = true;
    if (keys & KEY.drop && !(p.keys & KEY.drop)) p.dropPressed = true;
    p.keys = keys;
    p.ack = seq;
  }

  setOnline(id: string, online: boolean): void {
    const p = this.players.get(id);
    if (!p) return;
    p.online = online;
    p.keys = 0;
    p.helm = false;
    p.usePressed = p.dropPressed = false;
  }

  removePlayer(id: string): void {
    const p = this.players.get(id);
    if (p) this.drop(p);
    this.players.delete(id);
  }

  // ---------- Ein Rechenschritt ----------

  step(dt: number): void {
    if (this.result) return;
    this.time += dt;
    if (this.auto) this.director(dt);
    this.stepPlayers(dt);
    this.stepWater(dt);
    this.checkEnd();
  }

  private stepPlayers(dt: number): void {
    const worked = new Set<number>();
    this.boost = false;
    for (const p of this.players.values()) {
      p.busy = null;
      if (!p.helm) move(p, p.keys, dt, speedFactor(this.water[roomAt(p.x, p.y)], p.carry));
      if (p.dropPressed) this.drop(p);
      const target = findTarget(p, this);
      if (target?.hold && p.keys & KEY.use) this.hold(p, target, dt, worked);
      else if (target && !target.hold && p.usePressed) this.tap(p, target);
      p.usePressed = p.dropPressed = false;
    }
    // Wer loslässt, fängt beim Leck von vorn an.
    for (const l of this.leaks) if (!worked.has(l.id)) l.progress = 0;
    this.leaks = this.leaks.filter((l) => l.progress < 1);
  }

  private hold(p: SimPlayer, t: Target, dt: number, worked: Set<number>): void {
    p.busy = t.kind;
    if (t.kind === 'leck') {
      const leak = this.leaks.find((l) => l.id === t.id)!;
      if (worked.has(leak.id)) return; // zu zweit geht es nicht schneller
      worked.add(leak.id);
      leak.progress = leak.progress + dt / RULES.repairSeconds;
      if (leak.progress >= 1 - 1e-9) {
        leak.progress = 1;
        p.carry = null;
        this.stats.leaks++;
        this.emit('repariert', leak.x, leak.y, leak.room);
      }
    } else if (t.kind === 'pumpe') this.boost = true;
  }

  private tap(p: SimPlayer, t: Target): void {
    if (t.kind === 'regal') {
      const kind = RACKS[t.id].kind;
      p.carry = p.carry === kind ? null : kind;
      this.emit('nehmen', p.x, p.y);
    } else if (t.kind === 'gegenstand') {
      const i = this.items.findIndex((it) => it.id === t.id);
      p.carry = this.items[i].kind;
      this.items.splice(i, 1);
      this.emit('nehmen', p.x, p.y);
    }
  }

  private drop(p: SimPlayer): void {
    if (!p.carry) return;
    this.items.push({ id: this.nextId++, kind: p.carry, x: Math.round(p.x), deck: deckAt(p.y) });
    if (this.items.length > RULES.maxItems) this.items.shift();
    p.carry = null;
    this.emit('ablegen', p.x, p.y);
  }

  private stepWater(dt: number): void {
    const w = this.water;
    for (const l of this.leaks) w[l.room] += RULES.leakFlow * dt;
    for (const { a, b } of LADDERS) {
      const flow = Math.min(w[a] * RULES.hatchFlow * dt, Math.max(0, 100 - w[b]));
      w[a] -= flow;
      w[b] += flow;
    }
    for (const { a, b } of DOORS) {
      const flow = (w[a] - w[b]) * RULES.doorFlow * dt;
      w[a] -= flow;
      w[b] += flow;
    }
    if (!this.motor.broken) {
      const sum = w.reduce((a, b) => a + b, 0);
      const out = Math.min(sum, RULES.pumpFlow * (this.boost ? 2 : 1) * dt);
      if (sum > 0) for (let i = 0; i < w.length; i++) w[i] -= (w[i] / sum) * out;
    }
    // Ist ein Raum voll, drückt das Wasser in die Nachbarräume.
    for (let pass = 0; pass < 4; pass++) {
      for (const { a, b } of [...LADDERS, ...DOORS]) {
        for (const [from, to] of [[a, b], [b, a]]) {
          const over = w[from] - 100;
          if (over > 0 && w[to] < 100) {
            const flow = Math.min(over, 100 - w[to]);
            w[from] -= flow;
            w[to] += flow;
          }
        }
      }
    }
    for (let i = 0; i < w.length; i++) w[i] = Math.min(100, Math.max(0, w[i]));
  }

  /** 100 heißt: Boot verloren. */
  get waterTotal(): number {
    const sum = this.water.reduce((a, b) => a + b, 0);
    return Math.min(100, sum / (ROOMS.length * RULES.loseAt));
  }

  private checkEnd(): void {
    this.stats.seconds = this.time;
    if (this.waterTotal >= 100) this.result = 'niederlage';
  }

  // ---------- Unglücke ----------

  private director(dt: number): void {
    this.leakTimer -= dt;
    if (this.leakTimer <= 0) {
      this.leakTimer = 20;
      this.spawnLeak();
    }
  }

  private emit(kind: string, x?: number, y?: number, room?: number): void {
    this.events.push({ kind, x: x && Math.round(x), y: y && Math.round(y), room });
  }

  private pickRoom(): number {
    return Math.min(ROOMS.length - 1, Math.floor(this.random() * ROOMS.length));
  }

  spawnLeak(room = this.pickRoom()): void {
    if (this.leaks.length >= RULES.maxLeaks) return;
    const r = ROOMS[room];
    let x = 0;
    for (let i = 0; i < 12; i++) {
      x = Math.round(r.x0 + 40 + this.random() * (r.x1 - r.x0 - 80));
      if (!this.leaks.some((l) => l.room === room && Math.abs(l.x - x) < 70)) break;
    }
    const y = Math.round(FLOOR[r.deck] - 55 - this.random() * 45);
    this.leaks.push({ id: this.nextId++, room, x, y, progress: 0 });
    this.emit('leck', x, y, room);
  }

  /** Momentaufnahme für die Browser. Leert die Liste der Ereignisse. */
  snapshot(t: number): Snapshot {
    const events = this.events;
    this.events = [];
    const r1 = (n: number) => Math.round(n * 10) / 10;
    return {
      t,
      players: [...this.players.values()].map(
        ({ usePressed: _u, dropPressed: _d, ...p }) => ({ ...p, x: r1(p.x), y: r1(p.y) }),
      ),
      water: this.water.map(r1),
      waterTotal: r1(this.waterTotal),
      leaks: this.leaks,
      fires: this.fires,
      valves: this.valves,
      motor: { hp: r1(this.motor.hp), broken: this.motor.broken },
      pump: { on: !this.motor.broken && this.water.some((w) => w > 0.5), boost: this.boost },
      items: this.items,
      tubes: this.tubes,
      depth: 50,
      remaining: r1(this.remaining),
      sonar: false,
      contacts: [],
      events,
      result: this.result,
    };
  }
}

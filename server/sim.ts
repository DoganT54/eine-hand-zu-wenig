import { DOORS, FLOOR, HELM_X, LADDERS, MOTOR_X, RACKS, ROOMS, R_ENGINE, deckAt, roomAt } from '../shared/map.ts';
import { KEY, move, speedFactor } from '../shared/movement.ts';
import { findTarget, type Target } from '../shared/interact.ts';
import { RULES } from '../shared/rules.ts';
import type { Contact, Fire, GameEvent, Item, Leak, PlayerView, Snapshot, Stats } from '../shared/types.ts';

export interface SimPlayer extends PlayerView {
  usePressed: boolean;
  dropPressed: boolean;
  tapped: number; // seit dem letzten Rechenschritt kurz gedrückte Tasten
}

interface SimContact extends Contact {
  timer: number;
  shots: number;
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
  depth = 50;
  contacts: SimContact[] = [];
  remaining = RULES.tripSeconds;
  time = 0;
  result: Snapshot['result'] = null;
  stats: Stats = { leaks: 0, fires: 0, kills: 0, hits: 0, seconds: 0 };
  auto = true; // Unglücke passieren von allein. In Tests abschaltbar.
  events: GameEvent[] = [];
  random: () => number;
  private nextId = 1;
  private timers = { leak: 8, enemy: 30, fire: 45 };

  constructor(ids: string[], random: () => number = Math.random) {
    this.random = random;
    ids.forEach((id, i) => {
      this.players.set(id, {
        id, x: START_X[i % 4], y: FLOOR[0], dir: 1, ladder: null, keys: 0, ack: 0,
        carry: null, helm: false, busy: null, online: true, usePressed: false, dropPressed: false, tapped: 0,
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
    p.tapped |= keys;
    p.keys = keys;
    p.ack = seq;
  }

  setOnline(id: string, online: boolean): void {
    const p = this.players.get(id);
    if (!p) return;
    p.online = online;
    p.keys = p.tapped = 0;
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
    this.stepFires(dt);
    this.stepWater(dt);
    this.stepContacts(dt);
    if (!this.motor.broken) this.remaining = Math.max(0, this.remaining - dt);
    this.checkEnd();
  }

  private stepPlayers(dt: number): void {
    const worked = new Set<number>();
    this.boost = false;
    for (const p of this.players.values()) {
      p.busy = null;
      if (p.helm) this.steer(p, dt);
      else move(p, p.keys | p.tapped, dt, speedFactor(this.water[roomAt(p.x, p.y)], p.carry));
      if (p.dropPressed) this.drop(p);
      const target = findTarget(p, this);
      if (target?.hold && p.keys & KEY.use) this.hold(p, target, dt, worked);
      else if (target && !target.hold && p.usePressed) this.tap(p, target);
      p.usePressed = p.dropPressed = false;
      p.tapped = 0;
    }
    // Wer loslässt, fängt beim Leck von vorn an.
    for (const l of this.leaks) if (!worked.has(l.id)) l.progress = 0;
    this.leaks = this.leaks.filter((l) => l.progress < 1);
  }

  private steer(p: SimPlayer, dt: number): void {
    const dir = (p.keys & KEY.down ? 1 : 0) - (p.keys & KEY.up ? 1 : 0);
    const speed = RULES.steerSpeed * (this.motor.broken ? RULES.steerNoMotor : 1);
    this.depth = Math.min(100, Math.max(0, this.depth + dir * speed * dt));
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
    } else if (t.kind === 'feuer') {
      const fire = this.fires.find((f) => f.id === t.id)!;
      p.dir = fire.x >= p.x ? 1 : -1;
      fire.size -= RULES.extinguish * dt;
    } else if (t.kind === 'motor') {
      const m = this.motor;
      m.hp = Math.min(100, m.hp + (100 / RULES.motorRepairSeconds) * dt);
      if (m.hp >= 100) {
        if (m.broken) this.emit('motor-an', MOTOR_X, FLOOR[0] - 50, R_ENGINE);
        m.broken = false;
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
    } else if (t.kind === 'ventil') {
      this.valves[t.id] = !this.valves[t.id];
      this.emit('ventil', p.x, p.y, t.id);
    } else if (t.kind === 'steuer') {
      if (p.helm) p.helm = false;
      else if (![...this.players.values()].some((q) => q.helm)) {
        p.helm = true;
        p.x = HELM_X;
        p.dir = 1;
      }
    } else if (t.kind === 'laden') {
      p.carry = null;
      this.tubes++;
      this.emit('laden', p.x, p.y);
    } else if (t.kind === 'schuss') {
      this.tubes--;
      this.spawnContact('torpedo', 0, this.depth);
      this.emit('abschuss', p.x, p.y);
    }
  }

  private drop(p: SimPlayer): void {
    if (!p.carry) return;
    this.items.push({ id: this.nextId++, kind: p.carry, x: Math.round(p.x), deck: deckAt(p.y) });
    if (this.items.length > RULES.maxItems) this.items.shift();
    p.carry = null;
    this.emit('ablegen', p.x, p.y);
  }

  private stepFires(dt: number): void {
    for (const f of [...this.fires]) {
      if (this.water[f.room] >= RULES.drownAt) f.size -= RULES.drown * dt;
      else f.size = Math.min(1, f.size + (f.size > 0 ? RULES.fireGrow * dt : 0));
      if (f.size <= 0) {
        this.stats.fires++;
        this.emit('feuer-aus', f.x, FLOOR[ROOMS[f.room].deck] - 25, f.room);
        continue;
      }
      if (f.size >= 1) f.heat += dt;
      if (f.heat >= RULES.fireSpread) {
        f.heat = 0;
        this.spread(f);
      }
      if (f.room === R_ENGINE && this.motor.hp > 0) {
        this.motor.hp = Math.max(0, this.motor.hp - RULES.motorBurn * (0.3 + f.size) * dt);
        if (this.motor.hp === 0 && !this.motor.broken) {
          this.motor.broken = true;
          this.emit('motor-aus', MOTOR_X, FLOOR[0] - 50, R_ENGINE);
        }
      }
    }
    this.fires = this.fires.filter((f) => f.size > 0);
  }

  /** Feuer springt erst im selben Raum weiter, dann durch Türen und Luken. */
  private spread(f: Fire): void {
    const r = ROOMS[f.room];
    for (const x of this.random() < 0.5 ? [f.x - 85, f.x + 85] : [f.x + 85, f.x - 85]) {
      if (x > r.x0 + 25 && x < r.x1 - 25 && this.spawnFire(f.room, x)) return;
    }
    const ways = [...DOORS, ...LADDERS].filter((w) => w.a === f.room || w.b === f.room);
    const way = ways[Math.min(ways.length - 1, Math.floor(this.random() * ways.length))];
    const next = way.a === f.room ? way.b : way.a;
    const n = ROOMS[next];
    this.spawnFire(next, Math.min(n.x1 - 45, Math.max(n.x0 + 45, way.x)));
  }

  spawnFire(room = this.pickRoom(), x?: number): boolean {
    const r = ROOMS[room];
    const at = Math.round(x ?? r.x0 + 50 + this.random() * (r.x1 - r.x0 - 100));
    const inRoom = this.fires.filter((f) => f.room === room);
    if (inRoom.length >= RULES.maxFiresPerRoom || this.water[room] >= RULES.drownAt) return false;
    if (inRoom.some((f) => Math.abs(f.x - at) < 60)) return false;
    this.fires.push({ id: this.nextId++, room, x: at, size: 0.15, heat: 0 });
    this.emit('feuer', at, FLOOR[r.deck] - 20, room);
    return true;
  }

  private stepWater(dt: number): void {
    const w = this.water;
    this.valves.forEach((open, i) => {
      if (open) w[i] += RULES.valveFlow * dt;
    });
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

  // ---------- Draußen ----------

  spawnContact(kind: Contact['kind'], dist = 105, depth = this.nearDepth()): SimContact {
    const c = { id: this.nextId++, kind, dist, depth, timer: 2.5, shots: 0 };
    this.contacts.push(c);
    if (kind === 'mine' || kind === 'jaeger') this.emit('kontakt');
    return c;
  }

  /** Gegner tauchen ungefähr auf unserer Höhe auf, sonst wären sie harmlos. */
  private nearDepth(): number {
    return Math.min(92, Math.max(8, this.depth + (this.random() - 0.5) * 36));
  }

  private stepContacts(dt: number): void {
    const gone = new Set<SimContact>();
    const near = (c: Contact, tolerance: number) => Math.abs(c.depth - this.depth) <= tolerance;
    for (const c of [...this.contacts]) {
      if (gone.has(c)) continue;
      if (c.kind === 'mine') {
        c.dist -= RULES.mineSpeed * (this.motor.broken ? 0.5 : 1) * dt;
        if (c.dist <= 0) {
          gone.add(c);
          if (near(c, RULES.mineHit)) this.hit(false);
        }
      } else if (c.kind === 'schuss') {
        c.dist -= RULES.shotSpeed * dt;
        if (c.dist <= 0) {
          gone.add(c);
          if (near(c, RULES.shotHit)) this.hit(true);
        }
      } else if (c.kind === 'jaeger') this.stepHunter(c, dt, gone);
      else this.stepTorpedo(c, dt, gone);
    }
    if (gone.size) this.contacts = this.contacts.filter((c) => !gone.has(c));
  }

  private stepHunter(c: SimContact, dt: number, gone: Set<SimContact>): void {
    if (c.shots >= RULES.hunterShots && c.timer <= 0) {
      c.dist += RULES.hunterSpeed * dt; // keine Torpedos mehr, er dreht ab
      if (c.dist > 110) gone.add(c);
      return;
    }
    if (c.dist > RULES.hunterDist) {
      c.dist -= RULES.hunterSpeed * dt;
      return;
    }
    const diff = this.depth - c.depth;
    c.depth += Math.sign(diff) * Math.min(Math.abs(diff), RULES.hunterFollow * dt);
    c.timer -= dt;
    if (c.timer <= 0 && c.shots < RULES.hunterShots) {
      c.shots++;
      c.timer = RULES.shotEvery;
      this.spawnContact('schuss', c.dist - 3, c.depth);
      this.emit('gegnerschuss');
    }
  }

  private stepTorpedo(c: SimContact, dt: number, gone: Set<SimContact>): void {
    c.dist += RULES.torpedoSpeed * dt;
    if (c.dist > 110) {
      gone.add(c);
      return;
    }
    const target = this.contacts
      .filter((t) => (t.kind === 'mine' || t.kind === 'jaeger') && !gone.has(t) && t.dist > c.dist - 4 && Math.abs(t.depth - c.depth) <= RULES.torpedoSight)
      .sort((a, b) => a.dist - b.dist)[0];
    if (!target) return;
    const diff = target.depth - c.depth;
    c.depth += Math.sign(diff) * Math.min(Math.abs(diff), RULES.torpedoTurn * dt);
    if (Math.abs(target.dist - c.dist) < 3 && Math.abs(target.depth - c.depth) < 9) {
      gone.add(c);
      gone.add(target);
      this.stats.kills++;
      this.emit('abgewehrt', 1225, 384);
    }
  }

  /** Ein Treffer reißt ein Leck oder legt Feuer. Schüsse manchmal beides. */
  hit(shot: boolean): void {
    this.stats.hits++;
    const room = this.pickRoom();
    const r = ROOMS[room];
    this.emit('treffer', (r.x0 + r.x1) / 2, FLOOR[r.deck] - 70, room);
    const fire = this.random() < 0.35 && this.spawnFire(room);
    if (!fire || (shot && this.random() < 0.4)) this.spawnLeak(room);
  }

  /** 100 heißt: Boot verloren. */
  get waterTotal(): number {
    const sum = this.water.reduce((a, b) => a + b, 0);
    return Math.min(100, sum / (ROOMS.length * RULES.loseAt));
  }

  private checkEnd(): void {
    this.stats.seconds = this.time;
    if (this.waterTotal >= 100) this.result = 'niederlage';
    else if (this.remaining <= 0) this.result = 'sieg';
  }

  // ---------- Unglücke ----------

  get progress(): number {
    return 1 - this.remaining / RULES.tripSeconds;
  }

  /** Steigt mit der Strecke und mit der Zahl der Leute, die gerade da sind. */
  get difficulty(): number {
    const crew = [...this.players.values()].filter((p) => p.online).length;
    return RULES.crewFactor[Math.min(4, crew)] * (RULES.startFactor + RULES.riseFactor * this.progress);
  }

  private director(dt: number): void {
    const level = this.difficulty;
    const due = (key: 'leak' | 'fire' | 'enemy', every: number) => {
      this.timers[key] -= dt;
      if (this.timers[key] > 0) return false;
      this.timers[key] = (every / level) * (0.7 + this.random() * 0.6);
      return true;
    };
    if (due('leak', RULES.everyLeak)) this.spawnLeak();
    if (due('fire', RULES.everyFire)) this.spawnFire();
    if (due('enemy', RULES.everyEnemy)) {
      const hunter = this.progress > 0.2 && this.random() < 0.45 && !this.contacts.some((c) => c.kind === 'jaeger');
      this.spawnContact(hunter ? 'jaeger' : 'mine');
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

  /** Nur für Tests: Werte direkt setzen. */
  patch(values: object): void {
    Object.assign(this, values);
  }

  /** Momentaufnahme für die Browser. Leert die Liste der Ereignisse. */
  snapshot(t: number): Snapshot {
    const events = this.events;
    this.events = [];
    const r1 = (n: number) => Math.round(n * 10) / 10;
    return {
      t,
      players: [...this.players.values()].map(
        ({ usePressed: _u, dropPressed: _d, tapped: _t, ...p }) => ({ ...p, x: r1(p.x), y: r1(p.y) }),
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
      depth: r1(this.depth),
      remaining: r1(this.remaining),
      sonar: [...this.players.values()].some((p) => p.helm),
      contacts: this.contacts.map((c) => ({ id: c.id, kind: c.kind, dist: r1(c.dist), depth: r1(c.depth) })),
      events,
      result: this.result,
    };
  }
}

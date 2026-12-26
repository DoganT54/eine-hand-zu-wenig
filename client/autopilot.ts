// Spielt eine Figur von selbst. Nur zum Testen: ?autopilot=1 an die Adresse hängen.
// Er sieht nur, was im Spielstand steht, und drückt dieselben Tasten wie ein Mensch.
import { FLOOR, HELM_X, LADDERS, MOTOR_X, PUMP_X, RACKS, ROOMS, R_ENGINE, TUBE_X, deckAt, type ItemKind } from '../shared/map.ts';
import { findTarget, type Target } from '../shared/interact.ts';
import { KEY } from '../shared/movement.ts';
import type { PlayerView, Snapshot } from '../shared/types.ts';

export interface Memory { wait: number }
interface Job {
  name: string;
  x: number;
  deck: number;
  item?: ItemKind; // braucht diesen Gegenstand
  free?: boolean; // braucht freie Hände
  act: Target['kind'];
}

const RACK_X = Object.fromEntries(RACKS.map((r) => [r.kind, r.x])) as Record<ItemKind, number>;

function jobs(s: Snapshot): Job[] {
  const list: Job[] = [];
  const threat = s.contacts.some((c) => (c.kind === 'mine' && c.dist < 55) || c.kind === 'schuss' || c.kind === 'jaeger');
  const helm: Job = { name: 'steuer', x: HELM_X, deck: 0, act: 'steuer' };
  const fires = [...s.fires].sort((a, b) => Number(b.room === R_ENGINE) - Number(a.room === R_ENGINE) || a.id - b.id);
  const burning = fires.some((f) => f.room === R_ENGINE);
  if (burning) list.push({ name: 'feuer', x: fires[0].x, deck: ROOMS[fires[0].room].deck, item: 'loescher', act: 'feuer' });
  if (s.motor.broken && !burning) list.push({ name: 'motor', x: MOTOR_X, deck: 0, free: true, act: 'motor' });
  if (threat && s.waterTotal < 70) list.push(helm);
  for (const l of s.leaks) list.push({ name: `leck${l.id}`, x: l.x, deck: ROOMS[l.room].deck, item: 'platte', act: 'leck' });
  for (const f of burning ? fires.slice(1) : fires) list.push({ name: `feuer${f.id}`, x: f.x, deck: ROOMS[f.room].deck, item: 'loescher', act: 'feuer' });
  const hunter = s.contacts.find((c) => c.kind === 'jaeger');
  if (hunter && s.tubes > 0) list.push({ name: 'schuss', x: TUBE_X, deck: 1, act: 'schuss' });
  if (s.motor.hp < 70 && !burning) list.push({ name: 'motor', x: MOTOR_X, deck: 0, free: true, act: 'motor' });
  if (s.waterTotal > 25) list.push({ name: 'pumpe', x: PUMP_X, deck: 1, act: 'pumpe' });
  if (s.tubes < 2) list.push({ name: 'laden', x: TUBE_X, deck: 1, item: 'torpedo', act: 'laden' });
  if (!threat) list.push(helm);
  list.push({ name: 'pumpe', x: PUMP_X, deck: 1, act: 'pumpe' });
  return list;
}

function distance(p: PlayerView, x: number, deck: number): number {
  if (deckAt(p.y) === deck) return Math.abs(p.x - x);
  return Math.min(...LADDERS.map((l) => Math.abs(p.x - l.x) + Math.abs(l.x - x))) + 300;
}
function cost(p: PlayerView, j: Job): number {
  if (j.item && p.carry !== j.item) return distance(p, RACK_X[j.item], 0) + Math.abs(RACK_X[j.item] - j.x) + (j.deck ? 300 : 0) + 60;
  return distance(p, j.x, j.deck) - (p.helm && j.act === 'steuer' ? 200 : 0) - (p.busy === j.act ? 200 : 0);
}

/** Alle Autopiloten rechnen dieselbe Verteilung aus und kommen sich so nicht in die Quere. */
function assign(s: Snapshot, me: string): Job | null {
  const free = s.players.filter((p) => p.online);
  for (const j of jobs(s)) {
    if (!free.length) break;
    free.sort((a, b) => cost(a, j) - cost(b, j) || a.id.localeCompare(b.id));
    if (free.shift()!.id === me) return j;
  }
  return null;
}

function steer(s: Snapshot): number {
  const danger = s.contacts
    .filter((c) => (c.kind === 'mine' && c.dist < 60) || c.kind === 'schuss')
    .sort((a, b) => a.dist - b.dist)[0];
  if (danger && Math.abs(danger.depth - s.depth) < 19) {
    const up = danger.depth >= s.depth ? danger.depth > 24 : danger.depth > 76;
    return up ? KEY.up : KEY.down;
  }
  const hunter = s.contacts.find((c) => c.kind === 'jaeger');
  const goal = hunter && s.tubes > 0 && !danger ? hunter.depth : danger ? s.depth : 50;
  if (Math.abs(goal - s.depth) < 4) return 0;
  return goal < s.depth ? KEY.up : KEY.down;
}

export function decide(s: Snapshot, id: string, mem: Memory): number {
  const p = s.players.find((q) => q.id === id);
  if (!p) return 0;
  if (mem.wait > 0) {
    mem.wait--;
    return 0;
  }
  const tap = (key: number) => {
    mem.wait = 7; // Taste wieder loslassen und auf die Antwort des Servers warten
    return key;
  };
  const job = assign(s, id);
  if (p.helm) return job?.act === 'steuer' ? steer(s) : tap(KEY.use);
  if (!job) return 0;

  const walk = (x: number, deck: number, near: number): number | null => {
    if (p.ladder !== null) return deck === 0 ? KEY.up : KEY.down;
    if (deckAt(p.y) !== deck) {
      const l = [...LADDERS].sort((a, b) => Math.abs(p.x - a.x) + Math.abs(a.x - x) - Math.abs(p.x - b.x) - Math.abs(b.x - x))[0];
      if (Math.abs(l.x - p.x) < 18) return deck === 0 ? KEY.up : KEY.down;
      return l.x > p.x ? KEY.right : KEY.left;
    }
    if (p.y !== FLOOR[deck as 0 | 1]) return 0;
    if (Math.abs(p.x - x) <= near) return null;
    return x > p.x ? KEY.right : KEY.left;
  };
  const target = findTarget(p, s);
  if (job.free && p.carry) return tap(KEY.drop);
  if (job.item && p.carry !== job.item) {
    const rack = RACKS.findIndex((r) => r.kind === job.item);
    return walk(RACK_X[job.item], 0, 9) ?? (target?.kind === 'regal' && target.id === rack ? tap(KEY.use) : p.carry ? tap(KEY.drop) : tap(KEY.use));
  }
  if (target?.kind === job.act && target.hold) return KEY.use;
  if (job.act === 'schuss' && target?.kind === 'schuss') {
    const h = s.contacts.find((c) => c.kind === 'jaeger');
    return h && Math.abs(h.depth - s.depth) < 20 && !s.contacts.some((c) => c.kind === 'torpedo') ? tap(KEY.use) : 0;
  }
  const step = walk(job.x, job.deck, job.act === 'feuer' ? 60 : 12);
  if (step !== null) return step;
  if (target?.kind === job.act) return tap(KEY.use);
  return p.carry ? tap(KEY.drop) : 0;
}

/** Drückt echte Tasten, damit beim Testen auch die Eingabe mitgeprüft wird. */
export function startAutopilot(onState: (run: (s: Snapshot, me: string) => void) => void): void {
  const codes: [number, string][] = [
    [KEY.left, 'KeyA'], [KEY.right, 'KeyD'], [KEY.up, 'KeyW'], [KEY.down, 'KeyS'], [KEY.use, 'KeyE'], [KEY.drop, 'KeyQ'],
  ];
  const mem: Memory = { wait: 0 };
  onState((s, me) => {
    const keys = decide(s, me, mem);
    for (const [bit, code] of codes) dispatchEvent(new KeyboardEvent(keys & bit ? 'keydown' : 'keyup', { code, cancelable: true }));
  });
}

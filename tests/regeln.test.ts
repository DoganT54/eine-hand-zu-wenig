import { describe, expect, test } from 'vitest';
import { Sim } from '../server/sim.ts';
import { CEIL, FLOOR, LADDERS, RACKS, ROOMS } from '../shared/map.ts';
import { KEY } from '../shared/movement.ts';
import { RULES } from '../shared/rules.ts';

const DT = 1 / 40;
let seq = 0;

/** Boot mit zwei Personen, in dem von allein nichts passiert. */
function boat(ids = ['a', 'b']) {
  const sim = new Sim(ids);
  sim.auto = false;
  return sim;
}
function run(sim: Sim, seconds: number) {
  for (let i = 0; i < Math.round(seconds / DT); i++) sim.step(DT);
}
function press(sim: Sim, id: string, key: number, seconds = DT) {
  sim.setInput(id, ++seq, key);
  run(sim, seconds);
  sim.setInput(id, ++seq, 0);
  sim.step(DT);
}
function put(sim: Sim, id: string, x: number, deck: 0 | 1 = 0) {
  const p = sim.players.get(id)!;
  Object.assign(p, { x, y: FLOOR[deck], ladder: null });
  return p;
}
const sum = (sim: Sim) => sim.water.reduce((a, b) => a + b, 0);

describe('Bewegung', () => {
  test('Laufen endet an der Bordwand', () => {
    const sim = boat();
    const p = put(sim, 'a', 1000);
    press(sim, 'a', KEY.right, 5);
    expect(p.x).toBeLessThan(ROOMS[2].x1);
    expect(p.y).toBe(FLOOR[0]);
  });
  test('Klettern geht nur an einer Leiter, hinunter und wieder hinauf', () => {
    const sim = boat();
    const p = put(sim, 'a', LADDERS[1].x + 60);
    press(sim, 'a', KEY.down, 1);
    expect(p.y).toBe(FLOOR[0]);
    put(sim, 'a', LADDERS[1].x + 10);
    press(sim, 'a', KEY.down, 2);
    expect(p.y).toBe(FLOOR[1]);
    expect(p.ladder).toBeNull();
    press(sim, 'a', KEY.up, 2);
    expect(p.y).toBe(FLOOR[0]);
  });
  test('Wasser macht langsam', () => {
    const dry = boat();
    const wet = boat();
    wet.water[1] = 100;
    const p = put(dry, 'a', 560);
    const q = put(wet, 'a', 560);
    press(dry, 'a', KEY.right, 0.5);
    press(wet, 'a', KEY.right, 0.5);
    expect(q.x - 560).toBeLessThan((p.x - 560) * 0.6);
  });
});

describe('Gegenstände', () => {
  test('Nehmen, tauschen, ablegen, aufheben. Nie mehr als einer', () => {
    const sim = boat();
    const p = put(sim, 'a', RACKS[0].x);
    press(sim, 'a', KEY.use);
    expect(p.carry).toBe('platte');
    p.x = RACKS[1].x;
    press(sim, 'a', KEY.use);
    expect(p.carry).toBe('loescher');
    expect(sim.items).toHaveLength(0);
    p.x = 560;
    press(sim, 'a', KEY.drop);
    expect(p.carry).toBeNull();
    expect(sim.items).toMatchObject([{ kind: 'loescher', x: 560, deck: 0 }]);
    const q = put(sim, 'b', 565);
    press(sim, 'b', KEY.use);
    expect(q.carry).toBe('loescher');
    expect(sim.items).toHaveLength(0);
  });
  test('Gedrückt halten nimmt und legt nicht ständig hin und her', () => {
    const sim = boat();
    const p = put(sim, 'a', RACKS[0].x);
    press(sim, 'a', KEY.use, 1);
    expect(p.carry).toBe('platte');
  });
  test('Ein sehr kurzer Tastendruck geht nicht verloren', () => {
    const sim = boat();
    const p = put(sim, 'a', RACKS[2].x);
    sim.setInput('a', 1, KEY.use);
    sim.setInput('a', 2, 0);
    sim.step(DT);
    expect(p.carry).toBe('torpedo');
  });
});

describe('Lecks, Wasser und Pumpe', () => {
  test('Reparieren dauert 4 Sekunden, verbraucht die Platte und stoppt das Leck', () => {
    const sim = boat();
    sim.spawnLeak(3);
    const p = put(sim, 'a', sim.leaks[0].x, 1);
    p.carry = 'platte';
    sim.setInput('a', ++seq, KEY.use);
    run(sim, 3.9);
    expect(sim.leaks).toHaveLength(1);
    run(sim, 0.15);
    expect(sim.leaks).toHaveLength(0);
    expect(p.carry).toBeNull();
    expect(sim.stats.leaks).toBe(1);
  });
  test('Loslassen setzt die Reparatur zurück, ohne Platte geht nichts', () => {
    const sim = boat();
    sim.spawnLeak(3);
    const p = put(sim, 'a', sim.leaks[0].x, 1);
    press(sim, 'a', KEY.use, 5);
    expect(sim.leaks).toHaveLength(1);
    p.carry = 'platte';
    press(sim, 'a', KEY.use, 3);
    expect(sim.leaks[0].progress).toBe(0);
    press(sim, 'a', KEY.use, 3);
    expect(sim.leaks).toHaveLength(1);
  });
  test('Mehrere Lecks lassen das Wasser steigen, die Pumpe senkt es wieder', () => {
    const sim = boat();
    for (const r of [0, 1, 3, 4]) sim.spawnLeak(r);
    run(sim, 20);
    const high = sum(sim);
    expect(high).toBeGreaterThan(30);
    sim.leaks = [];
    run(sim, 5);
    expect(sum(sim)).toBeCloseTo(high - 5 * RULES.pumpFlow, 1);
  });
  test('An der Pumpe halten pumpt doppelt, ohne Motor pumpt nichts', () => {
    const sim = boat();
    sim.water[3] = 60;
    put(sim, 'a', 410, 1);
    sim.setInput('a', ++seq, KEY.use);
    run(sim, 2);
    expect(sum(sim)).toBeCloseTo(60 - 4 * RULES.pumpFlow, 1);
    sim.motor.broken = true;
    const before = sum(sim);
    run(sim, 2);
    expect(sum(sim)).toBeCloseTo(before, 5);
  });
  test('Wasser läuft nach unten und geht beim Verteilen nicht verloren', () => {
    const sim = boat();
    sim.motor.broken = true;
    sim.water = [80, 0, 0, 95, 100];
    run(sim, 30);
    expect(sum(sim)).toBeCloseTo(275, 3);
    expect(Math.max(...sim.water)).toBeLessThanOrEqual(100);
    expect(sim.water[3]).toBeGreaterThan(sim.water[0]);
  });
  test('Lecks liegen immer sichtbar im richtigen Raum', () => {
    for (let i = 0; i < 200; i++) {
      const sim = boat();
      sim.spawnLeak();
      const l = sim.leaks[0];
      const r = ROOMS[l.room];
      expect(l.x > r.x0 && l.x < r.x1).toBe(true);
      expect(l.y > CEIL[r.deck] && l.y < FLOOR[r.deck]).toBe(true);
    }
  });
});

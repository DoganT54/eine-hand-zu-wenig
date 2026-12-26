import { describe, expect, test } from 'vitest';
import { Sim } from '../server/sim.ts';
import { CEIL, FLOOR, HELM_X, LADDERS, RACKS, ROOMS, TUBE_X } from '../shared/map.ts';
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
  test('Auch ein winziger Tipper bewegt die Figur', () => {
    const sim = boat();
    const p = put(sim, 'a', 560);
    sim.setInput('a', 1, KEY.right);
    sim.setInput('a', 2, 0);
    run(sim, 1);
    expect(p.x).toBeGreaterThan(560);
    expect(p.x).toBeLessThan(570);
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

describe('Feuer, Motor und Ventile', () => {
  test('Der Löscher löscht, danach ist man noch ausgerüstet', () => {
    const sim = boat();
    sim.spawnFire(1, 700);
    run(sim, 30);
    const p = put(sim, 'a', 620);
    p.carry = 'loescher';
    sim.setInput('a', ++seq, KEY.use);
    run(sim, 6);
    expect(sim.fires).toHaveLength(0);
    expect(p.carry).toBe('loescher');
    expect(sim.stats.fires).toBeGreaterThan(0);
  });
  test('Feuer breitet sich im Raum und in andere Räume aus', () => {
    const sim = boat();
    sim.spawnFire(2, 1000);
    run(sim, 150);
    expect(new Set(sim.fires.map((f) => f.room)).size).toBeGreaterThan(1);
  });
  test('Feuer in der Maschine legt Motor, Fahrt und Pumpe lahm. Reparieren braucht freie Hände', () => {
    const sim = boat();
    sim.spawnFire(0, 300);
    run(sim, 40);
    expect(sim.motor.broken).toBe(true);
    const left = sim.remaining;
    run(sim, 3);
    expect(sim.remaining).toBe(left);
    const p = put(sim, 'a', 385);
    press(sim, 'a', KEY.use, 7);
    expect(sim.motor.broken).toBe(true); // es brennt noch
    sim.fires = [];
    p.carry = 'platte';
    press(sim, 'a', KEY.use, 7);
    expect(sim.motor.broken).toBe(true); // Hände voll
    p.carry = null;
    press(sim, 'a', KEY.use, 6.2);
    expect(sim.motor).toEqual({ hp: 100, broken: false });
    run(sim, 1);
    expect(sim.remaining).toBeLessThan(left);
  });
  test('Feuer in anderen Räumen schadet dem Motor nicht', () => {
    const sim = boat();
    sim.spawnFire(4, 1000);
    run(sim, 14);
    expect(sim.motor.hp).toBe(100);
  });
  test('Ein geöffnetes Ventil flutet den Raum und löscht das Feuer, zugedreht sinkt das Wasser', () => {
    const sim = boat();
    sim.spawnFire(0, 330);
    put(sim, 'a', ROOMS[0].valveX);
    press(sim, 'a', KEY.use);
    expect(sim.valves[0]).toBe(true);
    run(sim, 9);
    expect(sim.fires).toHaveLength(0);
    press(sim, 'a', KEY.use);
    expect(sim.valves[0]).toBe(false);
    const high = sum(sim);
    run(sim, 5);
    expect(sum(sim)).toBeLessThan(high);
  });
});

describe('Sieg und Niederlage', () => {
  test('Nach 8 Minuten Fahrt ist der Hafen erreicht', () => {
    const sim = boat();
    run(sim, 479);
    expect(sim.result).toBeNull();
    run(sim, 1.2);
    expect(sim.result).toBe('sieg');
  });
  test('Ein volles Boot ist verloren', () => {
    const sim = boat();
    sim.valves = [true, true, true, true, true];
    run(sim, 60);
    expect(sim.result).toBe('niederlage');
    expect(sim.waterTotal).toBe(100);
  });
});

describe('Brücke, Gegner und Torpedos', () => {
  function atHelm(sim: Sim, id = 'a') {
    const p = put(sim, id, HELM_X);
    press(sim, id, KEY.use);
    return p;
  }
  test('Am Steuer lenkt W/S das Boot, das Sonar geht an, nur einer passt ans Steuer', () => {
    const sim = boat();
    expect(sim.snapshot(0).sonar).toBe(false);
    const p = atHelm(sim);
    expect(p.helm).toBe(true);
    expect(sim.snapshot(0).sonar).toBe(true);
    const x = p.x;
    press(sim, 'a', KEY.up | KEY.left, 1);
    expect(sim.depth).toBeLessThan(30);
    expect(p.x).toBe(x);
    expect(atHelm(sim, 'b').helm).toBe(false);
    press(sim, 'a', KEY.use);
    expect(p.helm).toBe(false);
  });
  test('Ohne Motor steuert das Boot nur träge', () => {
    const sim = boat();
    atHelm(sim);
    sim.motor.broken = true;
    press(sim, 'a', KEY.down, 1);
    expect(sim.depth).toBeLessThan(60);
  });
  test('Mine auf unserer Höhe trifft und macht Schaden, Ausweichen hilft', () => {
    const sim = boat();
    sim.spawnContact('mine', 5, 52);
    run(sim, 1.5);
    expect(sim.stats.hits).toBe(1);
    expect(sim.leaks.length + sim.fires.length).toBeGreaterThan(0);
    const safe = boat();
    safe.spawnContact('mine', 5, 80);
    run(safe, 1.5);
    expect(safe.stats.hits).toBe(0);
    expect(safe.contacts).toHaveLength(0);
  });
  test('Der Jäger schießt dreimal und dreht dann ab', () => {
    const sim = boat();
    sim.spawnContact('jaeger', 70, 50);
    run(sim, 60);
    expect(sim.stats.hits).toBe(RULES.hunterShots);
    expect(sim.contacts).toHaveLength(0);
  });
  test('Torpedo holen, laden, abfeuern: der Gegner ist weg', () => {
    const sim = boat();
    sim.spawnContact('jaeger', 60, 62);
    const p = put(sim, 'a', TUBE_X, 1);
    press(sim, 'a', KEY.use);
    expect(sim.contacts.some((c) => c.kind === 'torpedo')).toBe(false); // Rohr ist leer
    p.carry = 'torpedo';
    press(sim, 'a', KEY.use);
    expect(sim.tubes).toBe(1);
    expect(p.carry).toBeNull();
    press(sim, 'a', KEY.use);
    expect(sim.tubes).toBe(0);
    run(sim, 2.5);
    expect(sim.stats.kills).toBe(1);
    expect(sim.contacts.some((c) => c.kind === 'jaeger')).toBe(false);
  });
  test('Weit daneben gezielt trifft der Torpedo nicht', () => {
    const sim = boat();
    sim.depth = 5;
    sim.spawnContact('mine', 60, 90);
    sim.spawnContact('torpedo', 0, sim.depth);
    run(sim, 4);
    expect(sim.stats.kills).toBe(0);
  });
  test('In die Rohre passen höchstens zwei Torpedos', () => {
    const sim = boat();
    const p = put(sim, 'a', TUBE_X, 1);
    for (let i = 0; i < 3; i++) {
      p.carry = 'torpedo';
      press(sim, 'a', KEY.use);
    }
    expect(sim.tubes).toBe(2);
    expect(p.carry).toBe('torpedo');
  });
});

describe('Schwierigkeit und Verbindungsabbruch', () => {
  test('Steigt mit der Strecke und mit der Zahl der Personen', () => {
    const two = boat();
    const four = boat(['a', 'b', 'c', 'd']);
    expect(four.difficulty).toBeGreaterThan(two.difficulty);
    const start = two.difficulty;
    two.remaining = 60;
    expect(two.difficulty).toBeGreaterThan(start);
    four.setOnline('c', false);
    four.setOnline('d', false);
    four.remaining = 60;
    expect(four.difficulty).toBe(two.difficulty);
  });
  test('Wer rausfliegt, gibt das Steuer frei. Wer ganz geht, lässt seine Sachen da', () => {
    const sim = boat();
    const p = put(sim, 'a', HELM_X);
    press(sim, 'a', KEY.use);
    p.carry = 'platte';
    sim.setOnline('a', false);
    expect(p.helm).toBe(false);
    expect(p.carry).toBe('platte');
    sim.removePlayer('a');
    expect(sim.items).toMatchObject([{ kind: 'platte' }]);
  });
});

import { expect, test } from 'vitest';
import { Predictor } from '../client/predict.ts';
import { Sim } from '../server/sim.ts';
import { KEY } from '../shared/movement.ts';
import type { Snapshot } from '../shared/types.ts';

/** Spielt Tasten bei künstlicher Verzögerung durch und misst jeden Schritt im Bild. */
function walk(oneWay: number, jitter: number, script: [number, number][]) {
  const sim = new Sim(['a', 'b']);
  sim.auto = false;
  const p = new Predictor();
  const up: { at: number; keys: number }[] = [];
  const down: { at: number; s: Snapshot }[] = [];
  const steps: number[] = [];
  let keys = 0;
  let snap = structuredClone(sim.snapshot(0));
  let last: { x: number; y: number } | null = null;
  const end = script.at(-1)![0] + 1500;
  for (let t = 0; t < end; t += 5) {
    for (const [at, k] of script) if (at === t) up.push({ at: t + oneWay + (t % 3) * jitter, keys: (keys = k) });
    while (up[0]?.at <= t) sim.setInput('a', 0, up.shift()!.keys);
    if (t % 25 === 0) sim.step(0.025);
    if (t % 50 === 0) down.push({ at: t + oneWay + ((t / 50) % 3) * jitter, s: structuredClone(sim.snapshot(t)) });
    while (down[0]?.at <= t) {
      snap = down.shift()!.s;
      p.reconcile(t, oneWay * 2, snap.players[0]);
    }
    if (t % 15 === 0) {
      const m = p.step(t, 0.015, keys, snap.players[0], snap);
      if (last) steps.push(Math.hypot(m.x - last.x, m.y - last.y));
      last = { x: m.x, y: m.y };
    }
  }
  const real = sim.players.get('a')!;
  return { biggest: Math.max(...steps), first: steps[Math.ceil(script[0][0] / 15)], error: Math.hypot(real.x - last!.x, real.y - last!.y) };
}

test.each([[20, 0], [100, 0], [100, 15]])('Bei %i ms je Richtung (Schwankung %i) läuft die eigene Figur sofort und ohne Sprünge', (delay, jitter) => {
  const r = walk(delay, jitter, [[300, KEY.right], [900, 0], [1200, KEY.left], [2500, KEY.right], [2700, 0]]);
  expect(r.first).toBeGreaterThan(1); // reagiert im ersten Bild
  expect(r.biggest).toBeLessThan(9); // normal sind 3 Pixel je Bild
  expect(r.error).toBeLessThan(4); // am Ende stimmt die Position mit dem Server
});

test('Auch beim Klettern mit Verzögerung stimmt die Position am Ende', () => {
  // Start bei x = 560, die Leiter ist bei x = 590
  const r = walk(100, 10, [[300, KEY.right], [450, 0], [600, KEY.down], [2600, 0], [2800, KEY.right], [3300, 0]]);
  expect(r.error).toBeLessThan(4);
});

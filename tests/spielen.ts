import { decide, type Memory } from '../client/autopilot.ts';
import { Sim } from '../server/sim.ts';

function seeded(seed: number) {
  let a = Math.imul(seed, 0x9e3779b1);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/**
 * Spielt eine ganze Runde.
 * dawdle: Anteil der Zeit, in der jemand trödelt. 0 = perfekt, 0.4 = eher wie Menschen, 1 = steht nur herum.
 */
export function play(crew: number, seed: number, dawdle: number) {
  const ids = ['a', 'b', 'c', 'd'].slice(0, crew);
  const sim = new Sim(ids, seeded(seed));
  const random = seeded(seed + 1000);
  const PAUSE = 30; // 1,5 Sekunden
  const chance = dawdle >= 1 ? 1 : dawdle / (1 - dawdle) / PAUSE;
  const mem = new Map<string, Memory & { pause: number }>(ids.map((id) => [id, { wait: 0, pause: 0 }]));
  let peak = 0;
  for (let i = 0; !sim.result && i < 40 * 1500; i++) {
    sim.step(1 / 40);
    if (i % 2 === 0) {
      const s = sim.snapshot(i);
      for (const id of ids) {
        const m = mem.get(id)!;
        if (m.pause > 0) m.pause--;
        else if (!sim.players.get(id)!.busy && random() < chance) m.pause = PAUSE; // wer arbeitet, lässt nicht los
        sim.setInput(id, i, m.pause > 0 ? 0 : decide(s, id, m));
      }
    }
    peak = Math.max(peak, sim.waterTotal);
  }
  return { result: sim.result, peak: Math.round(peak), ...sim.stats, seconds: Math.round(sim.time) };
}

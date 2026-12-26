import { DECK_X, FLOOR, LADDERS, deckAt } from './map.ts';

// Tasten werden als Bits in einer Zahl übertragen.
export const KEY = { left: 1, right: 2, up: 4, down: 8, use: 16, drop: 32 } as const;

export const WALK_SPEED = 200;
export const CLIMB_SPEED = 150;
const LADDER_REACH = 24;

export interface Mover {
  x: number;
  y: number;
  dir: 1 | -1;
  ladder: number | null;
}

/** Wasser bremst. Ein Torpedo ist schwer. */
export function speedFactor(waterLevel: number, carry: string | null): number {
  const water = 1 - 0.55 * Math.min(1, Math.max(0, waterLevel / 100));
  return water * (carry === 'torpedo' ? 0.8 : 1);
}

/** Dieselbe Bewegungsregel läuft auf dem Server und zur Vorhersage im Browser. */
export function move(m: Mover, keys: number, dt: number, factor: number): void {
  const horizontal = (keys & KEY.right ? 1 : 0) - (keys & KEY.left ? 1 : 0);
  const vertical = (keys & KEY.down ? 1 : 0) - (keys & KEY.up ? 1 : 0);

  if (m.ladder === null && vertical !== 0) {
    const deck = deckAt(m.y);
    const possible = (deck === 0 && vertical > 0) || (deck === 1 && vertical < 0);
    if (possible) {
      const i = LADDERS.findIndex((l) => Math.abs(l.x - m.x) <= LADDER_REACH);
      if (i >= 0) m.ladder = i;
    }
  }

  if (m.ladder !== null) {
    m.x = LADDERS[m.ladder].x;
    m.y += vertical * CLIMB_SPEED * factor * dt;
    if (m.y <= FLOOR[0]) {
      m.y = FLOOR[0];
      m.ladder = null;
    } else if (m.y >= FLOOR[1]) {
      m.y = FLOOR[1];
      m.ladder = null;
    }
    return;
  }

  if (horizontal !== 0) {
    m.dir = horizontal > 0 ? 1 : -1;
    const [min, max] = DECK_X[deckAt(m.y)];
    m.x = Math.min(max, Math.max(min, m.x + horizontal * WALK_SPEED * factor * dt));
  }
}

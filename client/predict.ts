import { roomAt } from '../shared/map.ts';
import { move, speedFactor, type Mover } from '../shared/movement.ts';
import type { PlayerView, Snapshot } from '../shared/types.ts';

/**
 * Die eigene Figur reagiert sofort, ohne auf den Server zu warten.
 * Kommt der echte Stand vom Server, wird sanft korrigiert.
 */
export class Predictor {
  m: Mover | null = null;
  private history: { t: number; x: number; y: number; ladder: number | null }[] = [];

  reset(): void {
    this.m = null;
    this.history = [];
  }

  step(now: number, dt: number, keys: number, me: PlayerView, snap: Snapshot): Mover {
    this.m ??= { x: me.x, y: me.y, dir: me.dir, ladder: me.ladder };
    if (!me.helm) move(this.m, keys, dt, speedFactor(snap.water[roomAt(this.m.x, this.m.y)], me.carry));
    this.history.push({ t: now, x: this.m.x, y: this.m.y, ladder: this.m.ladder });
    if (this.history.length > 200) this.history.shift();
    return this.m;
  }

  reconcile(now: number, rtt: number, me: PlayerView): void {
    if (!this.m) return;
    const then = now - rtt - 25;
    let past = this.history[0];
    for (const h of this.history) if (h.t <= then) past = h;
    if (!past) return;
    const ex = me.x - past.x;
    const ey = me.y - past.y;
    if (Math.abs(ex) > 90 || Math.abs(ey) > 90) {
      this.m = { x: me.x, y: me.y, dir: me.dir, ladder: me.ladder };
      this.history = [];
      return;
    }
    if (past.ladder !== me.ladder || this.m.ladder !== me.ladder) return;
    const cx = me.ladder === null ? ex * 0.2 : 0;
    const cy = me.ladder === null ? 0 : ey * 0.2;
    this.m.x += cx;
    this.m.y += cy;
    for (const h of this.history) {
      h.x += cx;
      h.y += cy;
    }
  }
}

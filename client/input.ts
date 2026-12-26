import { KEY } from '../shared/movement.ts';
import { sendKeys } from './net.ts';

const MAP: Record<string, number> = {
  KeyA: KEY.left, ArrowLeft: KEY.left,
  KeyD: KEY.right, ArrowRight: KEY.right,
  KeyW: KEY.up, ArrowUp: KEY.up,
  KeyS: KEY.down, ArrowDown: KEY.down,
  KeyE: KEY.use, KeyQ: KEY.drop,
};
const held = new Set<string>();
export const input = { keys: 0, enabled: false };

function update(): void {
  let keys = 0;
  if (input.enabled) for (const c of held) keys |= MAP[c];
  if (keys === input.keys) return;
  input.keys = keys;
  sendKeys(keys);
}

/** Alle Tasten loslassen, zum Beispiel wenn das Fenster den Fokus verliert. */
export function releaseAll(): void {
  held.clear();
  update();
}

export function setupInput(): void {
  addEventListener('keydown', (e) => {
    if (!(e.code in MAP) || !input.enabled || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    held.add(e.code);
    update();
  });
  addEventListener('keyup', (e) => {
    if (held.delete(e.code)) update();
  });
  addEventListener('blur', releaseAll);
}

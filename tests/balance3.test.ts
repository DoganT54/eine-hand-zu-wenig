import { expect, test } from 'vitest';
import { play } from './spielen.ts';

const SEEDS = Array.from({ length: 10 }, (_, i) => i + 1);

test('Zu dritt mit kleinen Pausen meistens zu schaffen, aber spannend', () => {
  const games = SEEDS.map((seed) => play(3, seed, 0.4));
  expect(games.every((g) => g.result)).toBe(true);
  expect(games.filter((g) => g.result === 'sieg').length).toBeGreaterThanOrEqual(6);
  expect(games.reduce((a, g) => a + g.peak, 0) / games.length).toBeGreaterThan(8);
});

test('Zu dritt geht unter, wer nichts tut', () => {
  expect(play(3, 5, 1).result).toBe('niederlage');
});

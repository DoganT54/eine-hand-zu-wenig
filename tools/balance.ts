// Misst Schwierigkeit mit Autopiloten: node tools/balance.ts '{"leakFlow":2}'
// Ohne Angabe gelten die Zahlen aus shared/rules.ts.
import { play } from '../tests/spielen.ts';
import { RULES } from '../shared/rules.ts';

Object.assign(RULES, JSON.parse(process.argv[2] ?? '{}'));
const rows = [];
for (const dawdle of [0, 0.4, 0.55]) {
  for (const crew of [2, 3, 4]) {
    const games = Array.from({ length: 16 }, (_, i) => play(crew, i + 1, dawdle));
    const mean = (k: 'peak' | 'hits' | 'leaks' | 'fires' | 'kills' | 'seconds') => Math.round(games.reduce((a, g) => a + g[k], 0) / games.length);
    rows.push({
      troedeln: dawdle, personen: crew, siege: `${games.filter((g) => g.result === 'sieg').length}/16`,
      wasserspitze: mean('peak'), treffer: mean('hits'), lecks: mean('leaks'), feuer: mean('fires'), zerstoert: mean('kills'), sekunden: mean('seconds'),
    });
  }
}
console.log(process.argv[2] ?? 'rules.ts');
console.table(rows);

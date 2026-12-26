// Baut die Browser-Dateien neu, wenn sie fehlen oder älter als der Quelltext sind.
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const built = join(root, 'dist', 'index.html');

function newest(path) {
  if (!existsSync(path)) return 0;
  const s = statSync(path);
  if (!s.isDirectory()) return s.mtimeMs;
  return Math.max(0, ...readdirSync(path).map((f) => newest(join(path, f))));
}

const sources = ['client', 'shared', 'index.html', 'vite.config.ts', 'package-lock.json'];
const stale = !existsSync(built)
  || Math.max(...sources.map((s) => newest(join(root, s)))) > statSync(built).mtimeMs;

// Auf Render wurde schon im Build-Schritt gebaut. Dort nicht noch einmal bauen.
if (stale && !(process.env.RENDER && existsSync(built))) {
  console.log('Spiel wird vorbereitet ...');
  const { build } = await import('vite');
  await build({ root, logLevel: 'warn' });
}

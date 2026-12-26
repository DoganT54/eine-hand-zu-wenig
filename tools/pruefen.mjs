// Führt Typprüfung, Tests und Build gleichzeitig aus. Aufruf: npm run check
import { spawn } from 'node:child_process';

const jobs = { Typen: 'npx tsc --noEmit', Tests: 'npx vitest run', Build: 'npx vite build --logLevel warn' };
const results = await Promise.all(Object.entries(jobs).map(([name, cmd]) => new Promise((done) => {
  let out = '';
  const p = spawn(cmd, { shell: true, env: { ...process.env, NO_COLOR: '1' } });
  p.stdout.on('data', (d) => (out += d));
  p.stderr.on('data', (d) => (out += d));
  p.on('close', (code) => done({ name, code, out }));
})));
for (const r of results) console.log(`== ${r.name}: ${r.code === 0 ? 'ok' : 'FEHLER'}\n${r.out.trim()}\n`);
process.exit(results.some((r) => r.code !== 0) ? 1 : 0);

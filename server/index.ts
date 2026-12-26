import { networkInterfaces } from 'node:os';
import { createApp } from './app.ts';

const port = Number(process.env.PORT) || 3000;
const testMode = process.argv.includes('--testmodus');
const app = createApp({ testMode });

app.http.on('error', (e: NodeJS.ErrnoException) => {
  if (e.code === 'EADDRINUSE') console.error(`Port ${port} ist schon belegt. Läuft das Spiel bereits in einem anderen Fenster?`);
  else console.error(e);
  process.exit(1);
});

app.http.listen(port, '0.0.0.0', () => {
  console.log(`\n  Eine Hand zu wenig läuft${testMode ? ' (Testmodus)' : ''}.`);
  console.log(`  Auf diesem PC:   http://localhost:${port}`);
  if (!process.env.RENDER) {
    for (const list of Object.values(networkInterfaces())) {
      for (const n of list ?? []) {
        if (n.family === 'IPv4' && !n.internal) console.log(`  Im selben WLAN:  http://${n.address}:${port}`);
      }
    }
  }
  console.log('  Beenden mit Strg + C\n');
});

process.on('SIGTERM', () => void app.close().then(() => process.exit(0)));

import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import './style.css';
import * as Phaser from 'phaser';
import { setupInput } from './input.ts';
import { mine, net, socket, start } from './net.ts';
import { BoatScene } from './scene.ts';
import { lost, renderHud, renderRoom, setOnline, setupUi } from './ui.ts';

setupInput();
setupUi();

// Die Schriften werden auch in die Schilder im Boot gemalt. Darum erst laden.
await Promise.allSettled(['15px "Lilita One"', '700 15px Nunito', '800 15px Nunito'].map((f) => document.fonts.load(f)));

const scene = new BoatScene();
new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'canvas',
  width: 1920,
  height: 1080,
  backgroundColor: '#0a171d',
  banner: false,
  audio: { noAudio: true },
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.NO_CENTER },
  scene,
});

// Zum Testen über die Browser-Konsole. Der Server bleibt trotzdem der Chef.
Object.assign(window, { spiel: { net, socket, scene } });

if (new URLSearchParams(location.search).has('autopilot')) {
  const { startAutopilot } = await import('./autopilot.ts');
  startAutopilot((run) => {
    socket.on('state', (s) => run(s, net.me));
  });
}

start({
  room: () => {
    if (net.room?.phase !== 'spiel') scene.clear();
    renderRoom();
  },
  state: (s) => {
    renderHud(s);
    const me = mine(s);
    if (me) scene.predictor.reconcile(performance.now(), net.rtt, me);
    for (const e of s.events) scene.onEvent(e);
  },
  online: (on) => {
    if (!on) scene.predictor.reset();
    setOnline(on);
  },
  lost,
});

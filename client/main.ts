import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import './style.css';
import * as Phaser from 'phaser';
import { input, setupInput } from './input.ts';
import { mine, net, sendKeys, socket, start } from './net.ts';
import { BoatScene } from './scene.ts';
import * as sound from './sound.ts';
import { lost, renderHud, renderRoom, setOnline, setupUi } from './ui.ts';

setupInput();
setupUi();
for (const type of ['pointerdown', 'keydown']) addEventListener(type, sound.unlock, { capture: true });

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

let ended = false;
start({
  room: () => {
    if (net.room?.phase !== 'spiel') {
      scene.clear();
      sound.ambience(null);
    }
    if (net.room?.phase === 'ende' && net.snap && !ended) sound.onEnd(net.room.result === 'sieg');
    ended = net.room?.phase === 'ende';
    renderRoom();
  },
  state: (s) => {
    renderHud(s);
    const me = mine(s);
    if (me) scene.predictor.reconcile(performance.now(), net.rtt, me);
    sound.ambience(s);
    for (const e of s.events) {
      scene.onEvent(e);
      sound.onEvent(e);
    }
  },
  online: (on) => {
    if (!on) {
      scene.predictor.reset();
      sound.ambience(null);
    }
    else if (input.keys) sendKeys(input.keys); // gehaltene Taste nach dem Wiederverbinden erneut melden
    setOnline(on);
  },
  lost: (reason) => {
    sound.ambience(null);
    lost(reason);
  },
});

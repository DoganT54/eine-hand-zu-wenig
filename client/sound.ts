// Alle Geräusche entstehen hier aus Schwingungen und Rauschen. Es gibt keine Tondateien.
import type { GameEvent, Snapshot } from '../shared/types.ts';

const KEY = 'ehzw-stumm';
let ctx: AudioContext | null = null;
let master: GainNode;
let noiseBuffer: AudioBuffer;
let muted = localStorage.getItem(KEY) === '1';
const loops: Record<string, GainNode> = {};
let nextAlarm = 0;
let nextHammer = 0;
let nextCrackle = 0;

export const isMuted = () => muted;
export function toggleMute(): boolean {
  muted = !muted;
  localStorage.setItem(KEY, muted ? '1' : '0');
  if (ctx) master.gain.setTargetAtTime(muted ? 0 : 0.5, ctx.currentTime, 0.03);
  return muted;
}

function loop(name: string, source: AudioScheduledSourceNode, type: BiquadFilterType, freq: number, q = 0.7): void {
  const filter = new BiquadFilterNode(ctx!, { type, frequency: freq, Q: q });
  loops[name] = new GainNode(ctx!, { gain: 0 });
  source.connect(filter).connect(loops[name]).connect(master);
  source.start();
}
const noise = () => new AudioBufferSourceNode(ctx!, { buffer: noiseBuffer, loop: true });

/** Browser erlauben Ton erst nach einem Klick oder Tastendruck. */
export function unlock(): void {
  if (ctx) {
    if (ctx.state === 'suspended') void ctx.resume();
    return;
  }
  ctx = new AudioContext();
  master = new GainNode(ctx, { gain: muted ? 0 : 0.5 });
  master.connect(new DynamicsCompressorNode(ctx)).connect(ctx.destination);
  noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  loop('motor', new OscillatorNode(ctx, { type: 'sawtooth', frequency: 46 }), 'lowpass', 150);
  loop('tiefe', noise(), 'lowpass', 170);
  loop('leck', noise(), 'bandpass', 2300);
  loop('feuer', noise(), 'bandpass', 520);
  loop('ventil', noise(), 'lowpass', 900);
  loop('loescher', noise(), 'highpass', 3200);
}

function tone(from: number, to: number, dur: number, vol: number, type: OscillatorType = 'sine', delay = 0): void {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = new OscillatorNode(ctx, { type, frequency: from });
  const g = new GainNode(ctx, { gain: 0 });
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}
function burst(freq: number, dur: number, vol: number, type: BiquadFilterType = 'lowpass'): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  const n = noise();
  const f = new BiquadFilterNode(ctx, { type, frequency: freq });
  const g = new GainNode(ctx, { gain: vol });
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  n.connect(f).connect(g).connect(master);
  n.start(t, Math.random());
  n.stop(t + dur);
}
const melody = (notes: number[], step: number) => notes.forEach((n, i) => tone(n, n, 0.5, 0.2, 'triangle', i * step));

const SOUNDS: Record<string, () => void> = {
  nehmen: () => tone(420, 640, 0.09, 0.16, 'triangle'),
  ablegen: () => tone(300, 150, 0.12, 0.2, 'triangle'),
  ventil: () => { tone(700, 480, 0.12, 0.08, 'square'); tone(480, 720, 0.12, 0.08, 'square', 0.12); },
  laden: () => { burst(700, 0.15, 0.4); tone(160, 90, 0.2, 0.35, 'triangle', 0.08); },
  abschuss: () => { burst(1200, 0.7, 0.5, 'bandpass'); tone(260, 60, 0.6, 0.3); },
  gegnerschuss: () => { tone(880, 880, 0.12, 0.13, 'square'); tone(880, 880, 0.12, 0.13, 'square', 0.18); },
  kontakt: () => { tone(1250, 1180, 1.1, 0.2); tone(1250, 1180, 0.8, 0.06, 'sine', 0.35); },
  treffer: () => { burst(420, 0.9, 1.1); tone(120, 32, 0.8, 0.8); },
  abgewehrt: () => { burst(300, 0.8, 0.6); melody([523, 784], 0.09); },
  leck: () => { burst(2600, 0.4, 0.4, 'bandpass'); tone(240, 110, 0.18, 0.3, 'square'); },
  repariert: () => melody([523, 659, 784], 0.07),
  feuer: () => burst(800, 0.5, 0.45),
  'feuer-aus': () => burst(3500, 0.6, 0.25, 'highpass'),
  'motor-aus': () => tone(150, 28, 1.3, 0.5, 'sawtooth'),
  'motor-an': () => { tone(35, 120, 0.8, 0.4, 'sawtooth'); melody([392, 523], 0.1); },
};

export const onEvent = (e: GameEvent) => SOUNDS[e.kind]?.();
export const onEnd = (won: boolean) => (won ? melody([392, 523, 659, 784, 1047], 0.15) : melody([392, 349, 311, 262, 196], 0.24));

/** Dauergeräusche an den Spielstand anpassen. Ohne Spielstand wird es still. */
export function ambience(s: Snapshot | null): void {
  if (!ctx) return;
  const set = (name: string, v: number) => loops[name].gain.setTargetAtTime(v, ctx!.currentTime, 0.15);
  const busy = (kind: string) => s?.players.some((p) => p.busy === kind) ?? false;
  set('tiefe', s ? 0.2 : 0);
  set('motor', s && !s.motor.broken ? 0.085 : 0);
  set('leck', s ? Math.min(0.12, s.leaks.length * 0.03) : 0);
  set('feuer', s ? Math.min(0.2, s.fires.reduce((a, f) => a + f.size, 0) * 0.07) : 0);
  set('ventil', s?.valves.some(Boolean) ? 0.2 : 0);
  set('loescher', busy('feuer') ? 0.09 : 0);
  if (!s) return;
  const t = ctx.currentTime;
  if ((s.motor.broken || s.waterTotal > 75) && t > nextAlarm) {
    nextAlarm = t + 2.4;
    tone(520, 390, 0.4, 0.09, 'square');
    tone(520, 390, 0.4, 0.09, 'square', 0.5);
  }
  if ((busy('leck') || busy('motor')) && t > nextHammer) {
    nextHammer = t + 0.36;
    tone(1500, 900, 0.06, 0.12, 'square');
    burst(1800, 0.05, 0.22, 'bandpass');
  }
  if (s.fires.length && t > nextCrackle) {
    nextCrackle = t + 0.06 + Math.random() * 0.3;
    burst(1500 + Math.random() * 1500, 0.03, 0.2, 'bandpass');
  }
}

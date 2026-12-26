import { io } from 'socket.io-client';
import type { JoinReply, PlayerView, RoomInfo, Snapshot } from '../shared/types.ts';

const TOKEN = 'ehzw-platz';
const DELAY = 110; // So viel Millisekunden zeigen wir andere Spieler verspätet, damit sie flüssig laufen.

// Ohne Adresse verbindet sich Socket.IO mit dem Server, von dem die Seite kommt.
export const socket = io({ autoConnect: false });

export const net = {
  me: '',
  room: null as RoomInfo | null,
  snap: null as Snapshot | null,
  buffer: [] as Snapshot[],
  rtt: 60,
  seq: 0,
  offset: Infinity,
  joined: false,
};

type Handlers = {
  room: () => void;
  state: (s: Snapshot) => void;
  online: (on: boolean) => void;
  lost: (reason: string) => void;
};
let handlers: Handlers;

interface Saved { token: string; code: string }
function read(store: Storage): Saved | null {
  try {
    return JSON.parse(store.getItem(TOKEN) ?? 'null');
  } catch {
    return null;
  }
}
/** Platz aus einem geschlossenen Tab, falls es einen gibt. */
export const savedSeat = () => read(localStorage);

function forget(): void {
  const mine = read(sessionStorage);
  sessionStorage.removeItem(TOKEN);
  if (!mine || read(localStorage)?.token === mine.token) localStorage.removeItem(TOKEN);
  net.joined = false;
  net.room = net.snap = null;
  net.buffer = [];
}

async function call(event: string, data: object): Promise<JoinReply> {
  let reply: JoinReply;
  try {
    reply = await socket.timeout(6000).emitWithAck(event, data);
  } catch {
    return { ok: false, error: 'Der Server antwortet nicht. Versuch es gleich noch einmal.' };
  }
  if (reply.ok) {
    const seat = JSON.stringify({ token: reply.token, code: reply.code });
    sessionStorage.setItem(TOKEN, seat);
    localStorage.setItem(TOKEN, seat);
    net.me = reply.id;
    net.joined = true;
    net.buffer = [];
    net.offset = Infinity;
  }
  return reply;
}

export const create = (name: string) => call('create', { name });
export const join = (name: string, code: string) => call('join', { name, code });
export const rejoin = (token: string) => call('rejoin', { token });
export function leave(): void {
  socket.emit('leave', {});
  forget();
}
export function sendKeys(keys: number): void {
  if (net.joined && socket.connected) socket.emit('input', { seq: ++net.seq, keys });
}

export function start(h: Handlers): void {
  handlers = h;
  socket.on('connect', async () => {
    const seat = read(sessionStorage);
    if (seat) {
      const reply = await rejoin(seat.token);
      if (!reply.ok && socket.connected) {
        forget();
        handlers.lost(reply.error);
      }
    }
    const old = net.joined ? null : read(localStorage);
    if (old && !(await socket.emitWithAck('seat', old))) {
      localStorage.removeItem(TOKEN);
      if (!net.joined) handlers.lost('');
    }
    handlers.online(true);
  });
  socket.on('disconnect', () => handlers.online(false));
  socket.on('ersetzt', () => {
    sessionStorage.removeItem(TOKEN);
    net.joined = false;
    net.room = net.snap = null;
    handlers.lost('Du spielst jetzt in einem anderen Tab weiter.');
  });
  socket.on('room', (r: RoomInfo) => {
    if (r.phase !== 'spiel' && r.phase !== 'ende') {
      net.snap = null;
      net.buffer = [];
      net.offset = Infinity;
    }
    net.room = r;
    handlers.room();
  });
  socket.on('state', (s: Snapshot) => {
    const o = performance.now() - s.t;
    net.offset = o < net.offset ? o : net.offset + (o - net.offset) * 0.02;
    net.snap = s;
    net.buffer.push(s);
    if (net.buffer.length > 30) net.buffer.shift();
    handlers.state(s);
  });
  setInterval(async () => {
    if (!socket.connected) return;
    const t = performance.now();
    try {
      await socket.timeout(4000).emitWithAck('echo');
      net.rtt += (performance.now() - t - net.rtt) * 0.3;
    } catch { /* nächster Versuch folgt */ }
  }, 2000);
  socket.connect();
}

/** Zwischenbild zu einem Zeitpunkt kurz in der Vergangenheit. */
export function interpolated(): { a: Snapshot; b: Snapshot; f: number } | null {
  const buf = net.buffer;
  if (buf.length === 0) return null;
  const t = performance.now() - net.offset - DELAY;
  let i = buf.length - 1;
  while (i > 0 && buf[i].t > t) i--;
  const a = buf[i];
  const b = buf[Math.min(i + 1, buf.length - 1)];
  const f = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 1;
  return { a, b, f };
}

export const mine = (s: Snapshot | null = net.snap): PlayerView | undefined => s?.players.find((p) => p.id === net.me);

import { afterAll, beforeAll, expect, test } from 'vitest';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { createApp } from '../server/app.ts';
import { KEY } from '../shared/movement.ts';
import type { JoinReply, RoomInfo, Snapshot } from '../shared/types.ts';

let app: ReturnType<typeof createApp>;
let url: string;
const sockets: Socket[] = [];

beforeAll(async () => {
  app = createApp();
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(app.http.address() as AddressInfo).port}`;
});
afterAll(async () => {
  sockets.forEach((s) => s.disconnect());
  await app.close();
});

function client(): Socket {
  const s = io(url, { forceNew: true, transports: ['websocket'] });
  sockets.push(s);
  return s;
}
const ask = (s: Socket, event: string, data: object = {}): Promise<JoinReply> => s.timeout(3000).emitWithAck(event, data);
function until<T>(s: Socket, event: string, ok: (d: T) => boolean): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Kein passendes "${event}"`)), 4000);
    s.on(event, function handler(d: T) {
      if (!ok(d)) return;
      clearTimeout(timer);
      s.off(event, handler);
      resolve(d);
    });
  });
}
function must(r: JoinReply) {
  if (!r.ok) throw new Error(r.error);
  return r;
}
async function pair() {
  const a = client();
  const b = client();
  const ra = must(await ask(a, 'create', { name: 'Anna' }));
  const rb = must(await ask(b, 'join', { name: 'Ben', code: ra.code }));
  return { a, b, ra, rb };
}
async function running() {
  const p = await pair();
  const started = until<RoomInfo>(p.a, 'room', (r) => r.phase === 'spiel');
  p.a.emit('ready', { ready: true });
  p.b.emit('ready', { ready: true });
  await started;
  return p;
}

test('Raumcode hat vier Ziffern, falscher Code und leerer Name werden abgelehnt', async () => {
  const { ra } = await pair();
  expect(ra.code).toMatch(/^\d{4}$/);
  const c = client();
  expect((await ask(c, 'join', { name: 'Cem', code: '0000' })).ok).toBe(false);
  expect((await ask(c, 'join', { name: '   ', code: ra.code })).ok).toBe(false);
});

test('Höchstens vier Personen, jede mit eigener Farbe', async () => {
  const { a, ra } = await pair();
  for (const name of ['Cem', 'Dana']) must(await ask(client(), 'join', { name, code: ra.code }));
  expect((await ask(client(), 'join', { name: 'Eva', code: ra.code })).ok).toBe(false);
  const colors = app.manager.rooms.get(ra.code)!.info().members.map((m) => m.color);
  expect(new Set(colors).size).toBe(4);
  a.disconnect();
});

test('Start erst, wenn alle bereit sind. Danach kann niemand Neues dazukommen', async () => {
  const { a, b, ra } = await pair();
  const room = app.manager.rooms.get(ra.code)!;
  a.emit('ready', { ready: true });
  await until<RoomInfo>(b, 'room', (r) => r.members.some((m) => m.ready));
  expect(room.phase).toBe('lobby');
  b.emit('ready', { ready: true });
  await until<RoomInfo>(b, 'room', (r) => r.phase === 'spiel');
  expect((await ask(client(), 'join', { name: 'Cem', code: ra.code })).ok).toBe(false);
});

test('Beide sehen dieselbe Bewegung, und nur Eingaben zählen', async () => {
  const { a, b, ra } = await running();
  const first = await until<Snapshot>(b, 'state', () => true);
  const x0 = first.players.find((p) => p.id === ra.id)!.x;
  a.emit('input', { seq: 1, keys: KEY.right, x: 9999 });
  const moved = await until<Snapshot>(b, 'state', (s) => s.players.find((p) => p.id === ra.id)!.x > x0 + 40);
  expect(moved.players.find((p) => p.id === ra.id)!.x).toBeLessThan(x0 + 120);
});

test('Wiederbeitritt mit demselben Platz nach Verbindungsabbruch', async () => {
  const { a, b, rb } = await running();
  const gone = until<RoomInfo>(a, 'room', (r) => r.members.some((m) => !m.online));
  b.disconnect();
  await gone;
  const again = client();
  const r = must(await ask(again, 'rejoin', { token: rb.token }));
  expect(r.id).toBe(rb.id);
  await until<RoomInfo>(a, 'room', (i) => i.members.every((m) => m.online));
  await until<Snapshot>(again, 'state', (s) => s.players.length === 2);
});

test('Nach 60 Sekunden ist der Platz weg', async () => {
  const { a, b, ra, rb } = await running();
  const gone = until<RoomInfo>(a, 'room', (r) => r.members.some((m) => !m.online));
  b.disconnect();
  await gone;
  const room = app.manager.rooms.get(ra.code)!;
  const lostAt = room.members.find((m) => m.id === rb.id)!.lostAt;
  room.step(0, lostAt + 59_000);
  expect(room.members).toHaveLength(2);
  room.step(0, lostAt + 60_000);
  expect(room.members).toHaveLength(1);
  expect((await ask(client(), 'rejoin', { token: rb.token })).ok).toBe(false);
});

test('Kaputte Nachrichten bringen den Server nicht zum Absturz', async () => {
  const { a, b } = await running();
  for (const junk of [null, 5, 'x', [], { seq: 'a', keys: {} }, { keys: 1e99 }]) {
    a.emit('input', junk);
    a.emit('join', junk);
    a.emit('ready', junk);
  }
  a.emit('test', { call: 'removePlayer' }); // ohne Testmodus wirkungslos
  await until<Snapshot>(b, 'state', (s) => s.players.length === 2);
});

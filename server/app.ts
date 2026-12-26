import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { Server, type Socket } from 'socket.io';
import sirv from 'sirv';
import { MAX_PLAYERS, RoomManager, cleanName, type Member, type Room } from './rooms.ts';
import type { JoinReply } from '../shared/types.ts';

const TICK_HZ = 40;
const SEND_EVERY = 2; // 20 Spielstände pro Sekunde

export function createApp(options: { testMode?: boolean } = {}) {
  const manager = new RoomManager();
  const dist = fileURLToPath(new URL('../dist', import.meta.url));
  mkdirSync(dist, { recursive: true });
  const serve = sirv(dist, {
    etag: true,
    setHeaders: (res, path) => {
      res.setHeader('Cache-Control', path.startsWith('/assets/') ? 'public,max-age=31536000,immutable' : 'no-cache');
    },
  });
  const http = createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok');
      return;
    }
    serve(req, res, () => {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Nicht gefunden');
    });
  });
  const io = new Server(http, { maxHttpBufferSize: 10_000, pingInterval: 5000, pingTimeout: 8000 });

  io.on('connection', (socket: Socket) => {
    let room: Room | null = null;
    let member: Member | null = null;

    const enter = (r: Room, m: Member): JoinReply => {
      room = r;
      member = m;
      socket.join(r.code);
      return { ok: true, code: r.code, token: m.token, id: m.id };
    };
    const leave = () => {
      if (room && member && member.socket === socket.id) {
        socket.leave(room.code);
        room.remove(member.id);
      }
      room = member = null;
    };
    // Nur gültige Antwort-Funktionen aufrufen, damit kaputte Nachrichten den Server nicht stören.
    const on = (event: string, fn: (data: any) => unknown) => {
      socket.on(event, (...args: unknown[]) => {
        const reply = args.at(-1);
        const result = fn(args[0] && typeof args[0] !== 'function' ? args[0] : {});
        if (typeof reply === 'function') reply(result);
      });
    };
    const active = () => (room && member?.socket === socket.id ? { room, member } : null);

    on('create', (d): JoinReply => {
      const name = cleanName(d.name);
      if (!name) return { ok: false, error: 'Bitte gib einen Namen ein.' };
      leave();
      const r = manager.create();
      if (!r) return { ok: false, error: 'Der Server ist gerade voll. Versuch es später noch einmal.' };
      return enter(r, r.add(name, socket.id));
    });

    on('join', (d): JoinReply => {
      const name = cleanName(d.name);
      if (!name) return { ok: false, error: 'Bitte gib einen Namen ein.' };
      const r = manager.rooms.get(String(d.code));
      if (!r) return { ok: false, error: 'Diesen Raum gibt es nicht. Prüf den Code.' };
      if (r.phase !== 'lobby') return { ok: false, error: 'Dort läuft schon eine Runde.' };
      if (r.members.length >= MAX_PLAYERS) return { ok: false, error: 'Der Raum ist voll.' };
      leave();
      return enter(r, r.add(name, socket.id));
    });

    on('rejoin', (d): JoinReply => {
      const found = manager.byToken(d.token);
      if (!found) return { ok: false, error: 'Dein Platz ist nicht mehr frei.' };
      const old = found.member.socket;
      if (old && old !== socket.id) {
        io.to(old).emit('ersetzt');
        io.in(old).socketsLeave(found.room.code);
      }
      found.room.reconnect(found.member, socket.id);
      return enter(found.room, found.member);
    });

    on('seat', (d) => manager.byToken(d.token) !== null);
    on('ready', (d) => {
      const a = active();
      if (a) a.room.setReady(a.member, d.ready === true);
    });
    on('input', (d) => {
      const a = active();
      if (a && Number.isInteger(d.seq) && Number.isInteger(d.keys)) a.room.sim?.setInput(a.member.id, d.seq, d.keys & 63);
    });
    on('restart', () => active()?.room.restart());
    on('leave', leave);
    on('echo', () => true);
    if (options.testMode) {
      on('test', (d) => {
        const sim = active()?.room.sim as any;
        if (sim && typeof sim[d.call] === 'function') return sim[d.call](...(d.args ?? [])) ?? true;
        return false;
      });
    }

    socket.on('disconnect', () => {
      if (room && member?.socket === socket.id) room.disconnect(member, Date.now());
    });
  });

  let last = performance.now();
  let rest = 0;
  let tick = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    rest = Math.min(rest + (now - last) / 1000, 0.25);
    last = now;
    while (rest >= 1 / TICK_HZ) {
      rest -= 1 / TICK_HZ;
      tick++;
      manager.step(1 / TICK_HZ, Date.now());
      const send = tick % SEND_EVERY === 0;
      for (const room of manager.rooms.values()) {
        if (room.dirty) {
          room.dirty = false;
          io.to(room.code).emit('room', room.info());
        }
        if (send && room.sim && room.phase === 'spiel') {
          io.to(room.code).emit('state', room.sim.snapshot(Math.round(tick * 1000 / TICK_HZ)));
        }
      }
    }
  }, 1000 / TICK_HZ / 2);

  return {
    http,
    io,
    manager,
    async close() {
      clearInterval(timer);
      await io.close();
    },
  };
}

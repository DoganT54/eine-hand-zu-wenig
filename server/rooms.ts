import { randomInt, randomUUID } from 'node:crypto';
import { Sim } from './sim.ts';
import type { RoomInfo } from '../shared/types.ts';

export const MAX_PLAYERS = 4;
export const MIN_PLAYERS = 2;
export const REJOIN_MS = 60_000;
const MAX_ROOMS = 500;

export interface Member {
  id: string;
  token: string;
  name: string;
  color: number;
  ready: boolean;
  socket: string | null; // null = Verbindung verloren
  lostAt: number;
}

export function cleanName(raw: unknown): string {
  const s = typeof raw === 'string' ? raw : '';
  return s.replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14);
}

export class Room {
  code: string;
  phase: RoomInfo['phase'] = 'lobby';
  members: Member[] = [];
  sim: Sim | null = null;
  dirty = true; // Lobby-Daten müssen neu verschickt werden

  constructor(code: string) {
    this.code = code;
  }

  add(name: string, socket: string): Member {
    const used = new Set(this.members.map((m) => m.color));
    const color = [0, 1, 2, 3].find((c) => !used.has(c)) ?? 0;
    const m: Member = {
      id: randomUUID().slice(0, 8), token: randomUUID(), name, color, ready: false, socket, lostAt: 0,
    };
    this.members.push(m);
    this.dirty = true;
    return m;
  }

  remove(id: string): void {
    this.members = this.members.filter((m) => m.id !== id);
    this.sim?.removePlayer(id);
    this.dirty = true;
    this.maybeStart();
  }

  setReady(m: Member, ready: boolean): void {
    if (this.phase !== 'lobby') return;
    m.ready = ready;
    this.dirty = true;
    this.maybeStart();
  }

  maybeStart(): void {
    if (this.phase !== 'lobby' || this.members.length < MIN_PLAYERS) return;
    if (!this.members.every((m) => m.ready && m.socket)) return;
    this.sim = new Sim(this.members.map((m) => m.id));
    this.phase = 'spiel';
    this.dirty = true;
  }

  /** Nach dem Ende zurück in die Lobby. */
  restart(): void {
    if (this.phase !== 'ende') return;
    this.phase = 'lobby';
    this.sim = null;
    for (const m of this.members) m.ready = false;
    this.dirty = true;
  }

  disconnect(m: Member, now: number): void {
    m.socket = null;
    m.lostAt = now;
    if (this.phase === 'lobby') m.ready = false;
    this.sim?.setOnline(m.id, false);
    this.dirty = true;
  }

  reconnect(m: Member, socket: string): void {
    m.socket = socket;
    this.sim?.setOnline(m.id, true);
    this.dirty = true;
  }

  step(dt: number, now: number): void {
    for (const m of [...this.members]) {
      if (!m.socket && now - m.lostAt >= REJOIN_MS) this.remove(m.id);
    }
    // Sind alle weg, wartet das Boot.
    if (this.phase === 'spiel' && this.sim && this.members.some((m) => m.socket)) {
      this.sim.step(dt);
      if (this.sim.result) {
        this.phase = 'ende';
        this.dirty = true;
      }
    }
  }

  info(): RoomInfo {
    return {
      code: this.code,
      phase: this.phase,
      members: this.members.map((m) => ({
        id: m.id, name: m.name, color: m.color, ready: m.ready, online: m.socket !== null,
      })),
      result: this.sim?.result ?? null,
      stats: this.phase === 'ende' ? this.sim!.stats : null,
    };
  }
}

export class RoomManager {
  rooms = new Map<string, Room>();

  create(): Room | null {
    if (this.rooms.size >= MAX_ROOMS) return null;
    let code: string;
    do code = String(randomInt(1000, 10000));
    while (this.rooms.has(code));
    const room = new Room(code);
    this.rooms.set(code, room);
    return room;
  }

  byToken(token: unknown): { room: Room; member: Member } | null {
    if (typeof token !== 'string') return null;
    for (const room of this.rooms.values()) {
      const member = room.members.find((m) => m.token === token);
      if (member) return { room, member };
    }
    return null;
  }

  step(dt: number, now: number): void {
    for (const room of this.rooms.values()) {
      room.step(dt, now);
      if (room.members.length === 0) this.rooms.delete(room.code);
    }
  }
}

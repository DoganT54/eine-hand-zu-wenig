import type { ItemKind } from './map.ts';

export interface PlayerView {
  id: string;
  x: number;
  y: number;
  dir: 1 | -1;
  ladder: number | null;
  keys: number;
  ack: number; // Nummer der letzten verarbeiteten Eingabe
  carry: ItemKind | null;
  helm: boolean;
  busy: string | null; // was die Figur gerade tut
  online: boolean;
}
export interface Leak { id: number; room: number; x: number; y: number; progress: number }
export interface Fire { id: number; room: number; x: number; size: number; heat: number }
export interface Item { id: number; kind: ItemKind; x: number; deck: 0 | 1 }
export interface Contact {
  id: number;
  kind: 'mine' | 'jaeger' | 'schuss' | 'torpedo';
  dist: number; // Entfernung vor dem Bug, 0 = am Boot
  depth: number; // Tiefe, 0 oben bis 100 unten
}
export interface GameEvent {
  kind: string;
  x?: number;
  y?: number;
  room?: number;
}

export interface Snapshot {
  t: number;
  players: PlayerView[];
  water: number[]; // 0 bis 100 je Raum
  waterTotal: number; // 100 = Boot verloren
  leaks: Leak[];
  fires: Fire[];
  valves: boolean[];
  motor: { hp: number; broken: boolean };
  pump: { on: boolean; boost: boolean };
  items: Item[];
  tubes: number;
  depth: number;
  remaining: number; // Sekunden Fahrt bis zum Hafen
  sonar: boolean;
  contacts: Contact[];
  events: GameEvent[];
  result: 'sieg' | 'niederlage' | null;
}

export interface MemberInfo {
  id: string;
  name: string;
  color: number;
  ready: boolean;
  online: boolean;
}
export interface Stats { leaks: number; fires: number; kills: number; hits: number; seconds: number }
export interface RoomInfo {
  code: string;
  phase: 'lobby' | 'spiel' | 'ende';
  members: MemberInfo[];
  result: 'sieg' | 'niederlage' | null;
  stats: Stats | null;
}
export type JoinReply =
  | { ok: true; code: string; token: string; id: string }
  | { ok: false; error: string };

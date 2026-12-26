import { FLOOR, HELM_X, ITEM_NAME, MOTOR_X, PUMP_X, RACKS, ROOMS, R_BRIDGE, R_ENGINE, R_PUMP, R_STORE, R_TORPEDO, TUBE_X, deckAt, roomAt } from './map.ts';
import type { PlayerView, Snapshot } from './types.ts';

export const MAX_TUBES = 2;
const REACH = 34;

export type World = Pick<Snapshot, 'leaks' | 'fires' | 'items' | 'valves' | 'motor' | 'tubes'>;
export interface Target {
  kind: 'leck' | 'feuer' | 'laden' | 'gegenstand' | 'regal' | 'motor' | 'ventil' | 'steuer' | 'schuss' | 'pumpe' | 'info';
  id: number;
  hold: boolean;
  label: string;
}

/** Was würde E gerade tun? Der Server führt es aus, der Browser zeigt es als Hinweis an. */
export function findTarget(p: Pick<PlayerView, 'x' | 'y' | 'ladder' | 'helm' | 'carry'>, w: World): Target | null {
  if (p.helm) return { kind: 'steuer', id: 0, hold: false, label: 'Steuer verlassen' };
  if (p.ladder !== null) return null;
  const deck = deckAt(p.y);
  if (p.y !== FLOOR[deck]) return null;
  const room = roomAt(p.x, p.y);
  const near = (x: number) => Math.abs(p.x - x);
  const nearest = <T extends { x: number; room: number }>(list: T[], reach: number): T | undefined =>
    list.filter((e) => e.room === room && near(e.x) <= reach).sort((a, b) => near(a.x) - near(b.x))[0];

  const leak = nearest(w.leaks, 46);
  const fire = nearest(w.fires, 110);
  if (p.carry === 'platte' && leak) return { kind: 'leck', id: leak.id, hold: true, label: 'halten: Leck abdichten' };
  if (p.carry === 'loescher' && fire) return { kind: 'feuer', id: fire.id, hold: true, label: 'halten: Feuer löschen' };
  if (p.carry === 'torpedo' && room === R_TORPEDO && near(TUBE_X) <= 46 && w.tubes < MAX_TUBES) {
    return { kind: 'laden', id: 0, hold: false, label: 'Torpedo laden' };
  }

  const options: { t: Target; d: number }[] = [];
  const add = (x: number, kind: Target['kind'], label: string, id = 0, hold = false, reach = REACH) => {
    if (near(x) <= reach) options.push({ t: { kind, id, hold, label }, d: near(x) + (kind === 'info' ? 100 : 0) });
  };
  const info = (x: number, label: string, reach = REACH) => add(x, 'info', label, 0, false, reach);

  if (!p.carry) {
    for (const i of w.items) if (i.deck === deck) add(i.x, 'gegenstand', `${ITEM_NAME[i.kind]} aufheben`, i.id);
  }
  add(ROOMS[room].valveX, 'ventil', w.valves[room] ? 'Ventil zudrehen' : 'Ventil öffnen (Raum fluten)', room, false, 26);
  if (room === R_STORE) {
    RACKS.forEach((r, i) => {
      const verb = p.carry === r.kind ? 'zurücklegen' : p.carry ? 'dafür nehmen' : 'nehmen';
      add(r.x, 'regal', `${ITEM_NAME[r.kind]} ${verb}`, i);
    });
  }
  if (room === R_ENGINE && (w.motor.hp < 100 || w.motor.broken)) {
    if (w.fires.some((f) => f.room === R_ENGINE)) info(MOTOR_X, 'Erst das Feuer löschen', 50);
    else if (p.carry) info(MOTOR_X, 'Hände frei machen (Q)', 50);
    else add(MOTOR_X, 'motor', 'halten: Motor reparieren', 0, true, 50);
  }
  if (room === R_BRIDGE) add(HELM_X, 'steuer', 'Steuer übernehmen', 0, false, 40);
  if (room === R_PUMP) {
    if (w.motor.broken) info(PUMP_X, 'Die Pumpe braucht den Motor', 40);
    else add(PUMP_X, 'pumpe', 'halten: doppelt pumpen', 0, true, 40);
  }
  if (room === R_TORPEDO) {
    if (p.carry === 'torpedo') info(TUBE_X, 'Die Rohre sind voll', 46);
    else if (w.tubes > 0) add(TUBE_X, 'schuss', `Torpedo abfeuern (${w.tubes} geladen)`, 0, false, 46);
    else info(TUBE_X, 'Rohr leer: Torpedo aus dem Lager holen', 46);
  }
  if (leak && p.carry !== 'platte') info(leak.x, 'Leck! Platte aus dem Lager holen', 46);
  if (fire && p.carry !== 'loescher') info(fire.x, 'Feuer! Löscher aus dem Lager holen', 60);

  options.sort((a, b) => a.d - b.d);
  return options[0]?.t ?? null;
}

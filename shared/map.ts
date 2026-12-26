// Der Bauplan des Bootes. Server und Browser benutzen dieselben Zahlen.
export const VIEW_W = 1280;
export const VIEW_H = 720;

export const FLOOR = [350, 560] as const; // Bodenhöhe: Oberdeck, Unterdeck
export const CEIL = [200, 394] as const;
export const DECK_X = [
  [146, 1116],
  [236, 1066],
] as const; // begehbarer Bereich je Deck

export type RoomId = 0 | 1 | 2 | 3 | 4;
export interface RoomDef {
  name: string;
  deck: 0 | 1;
  x0: number;
  x1: number;
  valveX: number;
}

export const ROOMS: readonly RoomDef[] = [
  { name: 'Maschine', deck: 0, x0: 130, x1: 480, valveX: 168 },
  { name: 'Lager', deck: 0, x0: 480, x1: 820, valveX: 520 },
  { name: 'Brücke', deck: 0, x0: 820, x1: 1132, valveX: 850 },
  { name: 'Pumpenraum', deck: 1, x0: 220, x1: 650, valveX: 520 },
  { name: 'Torpedoraum', deck: 1, x0: 650, x1: 1082, valveX: 690 },
];
export const R_ENGINE = 0;
export const R_STORE = 1;
export const R_BRIDGE = 2;
export const R_PUMP = 3;
export const R_TORPEDO = 4;

/** Türen verbinden Räume auf demselben Deck. */
export const DOORS = [
  { a: 0, b: 1, x: 480, deck: 0 },
  { a: 1, b: 2, x: 820, deck: 0 },
  { a: 3, b: 4, x: 650, deck: 1 },
] as const;

/** Leitern verbinden einen oberen (a) mit einem unteren (b) Raum. */
export const LADDERS = [
  { a: 0, b: 3, x: 270 },
  { a: 1, b: 3, x: 590 },
  { a: 2, b: 4, x: 900 },
] as const;

export const MOTOR_X = 385;
export const HELM_X = 1050;
export const PUMP_X = 410;
export const TUBE_X = 1010;

export type ItemKind = 'platte' | 'loescher' | 'torpedo';
export const RACKS: readonly { kind: ItemKind; x: number }[] = [
  { kind: 'platte', x: 650 },
  { kind: 'loescher', x: 712 },
  { kind: 'torpedo', x: 774 },
];
export const ITEM_NAME: Record<ItemKind, string> = {
  platte: 'Platte',
  loescher: 'Löscher',
  torpedo: 'Torpedo',
};

export function deckAt(y: number): 0 | 1 {
  return y < (FLOOR[0] + FLOOR[1]) / 2 ? 0 : 1;
}

export function roomAt(x: number, y: number): RoomId {
  const deck = deckAt(y);
  let best = deck === 0 ? 0 : 3;
  ROOMS.forEach((r, i) => {
    if (r.deck === deck && x >= r.x0) best = i;
  });
  return best as RoomId;
}

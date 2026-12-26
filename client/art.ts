import type * as Phaser from 'phaser';
import { CEIL, DOORS, FLOOR, HELM_X, LADDERS, PUMP_X, RACKS, ROOMS, TUBE_X, VIEW_H, VIEW_W } from '../shared/map.ts';

/** Alle Bilder werden hier gezeichnet. Es gibt keine Bilddateien. */
type C = CanvasRenderingContext2D;
const INK = '#1c1412';
export const PLAYER_COLORS = ['#ff7a45', '#37d5c4', '#ffd84d', '#b48bff'];
export const FRAME = { w: 72, h: 88 };

function texture(scene: Phaser.Scene, key: string, w: number, h: number, draw: (c: C) => void, scale = 2) {
  const t = scene.textures.createCanvas(key, w * scale, h * scale)!;
  const c = t.getContext();
  c.scale(scale, scale);
  c.lineJoin = c.lineCap = 'round';
  draw(c);
  t.refresh();
  return t;
}

function shape(c: C, fill: string | CanvasGradient, line = 3, stroke = INK) {
  c.fillStyle = fill;
  c.fill();
  if (line) {
    c.lineWidth = line;
    c.strokeStyle = stroke;
    c.stroke();
  }
}
function box(c: C, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient, line = 3) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  shape(c, fill, line);
}
function disc(c: C, x: number, y: number, r: number, fill: string | CanvasGradient, line = 3) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  shape(c, fill, line);
}
function path(c: C, pts: number[], color: string, width: number) {
  c.beginPath();
  c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke();
}
/** Rohr mit dunkler Kontur und hellem Streifen. */
function pipe(c: C, pts: number[], color: string, width: number) {
  path(c, pts, INK, width + 5);
  path(c, pts, color, width);
  c.save();
  c.translate(-width * 0.18, -width * 0.18);
  path(c, pts, '#ffffff30', width * 0.25);
  c.restore();
}

function sea(c: C) {
  const g = c.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, '#1d6673');
  g.addColorStop(0.45, '#103e4c');
  g.addColorStop(1, '#07202a');
  c.fillStyle = g;
  c.fillRect(0, 0, VIEW_W, VIEW_H);
  // Lichtstrahlen von oben
  for (const [x, w, a] of [[180, 90, 0.07], [420, 150, 0.06], [820, 110, 0.07], [1080, 170, 0.05]]) {
    const r = c.createLinearGradient(0, 0, 0, 620);
    r.addColorStop(0, `rgba(190,240,225,${a})`);
    r.addColorStop(1, 'rgba(190,240,225,0)');
    c.fillStyle = r;
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x + w, 0);
    c.lineTo(x + w * 0.4 - 90, 620);
    c.lineTo(x - w * 0.9 - 90, 620);
    c.fill();
  }
}

function rocks(c: C, w: number, h: number, color: string, seed: number) {
  // Aus ganzen Wellen zusammengesetzt, damit die Kachel nahtlos ist.
  c.beginPath();
  c.moveTo(0, h);
  for (let x = 0; x <= w; x += 8) {
    const a = (x / w) * Math.PI * 2;
    const y = h * (0.5 - 0.17 * Math.sin(a * 2 + seed) - 0.12 * Math.sin(a * 5 + seed * 2) - 0.06 * Math.abs(Math.sin(a * 9 + seed)));
    c.lineTo(x, y);
  }
  c.lineTo(w, h);
  c.fillStyle = color;
  c.fill();
}

const WALLS = ['#5b4238', '#5a5038', '#33545a', '#3b4c5e', '#54405a'];

function room(c: C, i: number) {
  const r = ROOMS[i];
  const top = CEIL[r.deck];
  const h = FLOOR[r.deck] - top;
  const w = r.x1 - r.x0;
  c.save();
  c.beginPath();
  c.rect(r.x0, top, w, h);
  c.clip();
  c.fillStyle = WALLS[i];
  c.fillRect(r.x0, top, w, h);
  // Wandplatten und Nieten
  c.fillStyle = '#00000022';
  c.fillRect(r.x0, top + h * 0.62, w, h * 0.38);
  for (let x = r.x0 + 70; x < r.x1; x += 70) {
    path(c, [x, top, x, top + h], '#0000002e', 2);
    for (let y = top + 34; y < top + h; y += 26) disc(c, x + 7, y, 1.6, '#00000040', 0);
  }
  path(c, [r.x0, top + h * 0.62, r.x1, top + h * 0.62], '#00000050', 3);
  // Deckenrohr
  pipe(c, [r.x0, top + 11, r.x1, top + 11], '#8d7a55', 7);
  // Lampen mit warmem Licht
  const n = 2;
  for (let k = 0; k < n; k++) {
    const x = r.x0 + (w * (k + 0.5)) / n;
    const g = c.createRadialGradient(x, top + 24, 4, x, top + 40, 150);
    g.addColorStop(0, 'rgba(255,214,130,.55)');
    g.addColorStop(0.4, 'rgba(255,190,100,.17)');
    g.addColorStop(1, 'rgba(255,190,100,0)');
    c.fillStyle = g;
    c.fillRect(r.x0, top, w, h);
    path(c, [x, top + 12, x, top + 20], INK, 4);
    c.beginPath();
    c.arc(x, top + 23, 9, 0, Math.PI);
    shape(c, '#ffe6a3', 2.5);
  }
  c.restore();
}

function sign(c: C, text: string, x: number, y: number) {
  c.font = '15px "Lilita One"';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const w = c.measureText(text).width + 20;
  box(c, x - w / 2, y - 11, w, 22, 5, '#e8d5a4', 2.5);
  c.fillStyle = '#3a2820';
  c.fillText(text, x, y + 1);
}

function boat(c: C) {
  // Turm
  path(c, [610, 122, 610, 84, 632, 84], INK, 13);
  path(c, [610, 122, 610, 84, 632, 84], '#8d7a55', 7);
  c.beginPath();
  c.moveTo(548, 182);
  c.lineTo(568, 120);
  c.lineTo(716, 120);
  c.lineTo(748, 182);
  c.closePath();
  shape(c, '#b9472f', 5);
  path(c, [574, 134, 712, 134], '#f0d59c', 5);
  // Heckflosse und Welle
  pipe(c, [150, 432, 88, 432], '#6d6a66', 10);
  c.beginPath();
  c.moveTo(150, 250);
  c.lineTo(66, 232);
  c.lineTo(74, 330);
  c.lineTo(150, 340);
  c.closePath();
  shape(c, '#93361f', 5);
  // Rumpf
  c.beginPath();
  c.moveTo(102, 240);
  c.quadraticCurveTo(102, 178, 172, 176);
  c.lineTo(1090, 176);
  c.quadraticCurveTo(1178, 178, 1208, 290);
  c.quadraticCurveTo(1222, 350, 1200, 415);
  c.quadraticCurveTo(1176, 578, 1075, 592);
  c.lineTo(270, 592);
  c.quadraticCurveTo(195, 588, 160, 490);
  c.lineTo(108, 380);
  c.closePath();
  const g = c.createLinearGradient(0, 176, 0, 592);
  g.addColorStop(0, '#d05a3b');
  g.addColorStop(0.5, '#ab4129');
  g.addColorStop(1, '#6f2a1d');
  shape(c, g, 6);
  c.save();
  c.clip();
  path(c, [90, 372, 1230, 372], '#f0d59c', 9);
  for (let x = 120; x < 1210; x += 26) {
    disc(c, x, 187, 2.2, '#5d2015', 0);
    disc(c, x, 384, 2, '#5d2015', 0);
    disc(c, x, 578, 2.2, '#4b1a11', 0);
  }
  c.restore();

  ROOMS.forEach((_, i) => room(c, i));

  // Stahlkanten um beide Decks
  for (const [x0, x1, d] of [[130, 1132, 0], [220, 1082, 1]] as const) {
    c.beginPath();
    c.rect(x0, CEIL[d], x1 - x0, FLOOR[d] - CEIL[d]);
    c.lineWidth = 5;
    c.strokeStyle = INK;
    c.stroke();
    c.fillStyle = '#7e6b52';
    c.fillRect(x0, FLOOR[d], x1 - x0, 7);
    path(c, [x0, FLOOR[d] + 8, x1, FLOOR[d] + 8], INK, 3);
  }
  // Türen: Wand mit offenem Durchgang
  for (const d of DOORS) {
    const floor = FLOOR[d.deck];
    const top = CEIL[d.deck];
    const open = floor - 104;
    c.fillStyle = INK;
    c.fillRect(d.x - 7, top, 14, open - top);
    c.fillStyle = '#84715a';
    c.fillRect(d.x - 4, top + 2, 8, open - top - 4);
    c.beginPath();
    c.moveTo(d.x - 15, floor);
    c.lineTo(d.x - 15, open + 10);
    c.quadraticCurveTo(d.x - 15, open, d.x, open);
    c.quadraticCurveTo(d.x + 15, open, d.x + 15, open + 10);
    c.lineTo(d.x + 15, floor);
    c.closePath();
    shape(c, '#00000038', 0);
    c.lineWidth = 9;
    c.strokeStyle = INK;
    c.stroke();
    c.lineWidth = 4;
    c.strokeStyle = '#c79a45';
    c.stroke();
  }
  // Leitern
  for (const l of LADDERS) {
    c.fillStyle = '#17100e';
    c.fillRect(l.x - 24, FLOOR[0] - 1, 48, CEIL[1] - FLOOR[0] + 3);
    for (const s of [-15, 15]) path(c, [l.x + s, FLOOR[0] - 46, l.x + s, FLOOR[1]], INK, 8);
    for (let y = FLOOR[0] - 32; y < FLOOR[1]; y += 17) {
      path(c, [l.x - 15, y, l.x + 15, y], INK, 7);
      path(c, [l.x - 15, y, l.x + 15, y], '#d9b05a', 3.5);
    }
    for (const s of [-15, 15]) path(c, [l.x + s, FLOOR[0] - 46, l.x + s, FLOOR[1]], '#d9b05a', 4);
  }

  // Maschine
  let f: number = FLOOR[0];
  pipe(c, [330, 262, 330, 212], '#a5623f', 12);
  pipe(c, [442, 270, 442, 212], '#a5623f', 12);
  box(c, 318, f - 88, 136, 80, 12, '#6f7f78', 4);
  box(c, 310, f - 14, 152, 14, 4, '#46524e', 3);
  box(c, 328, f - 102, 26, 22, 5, '#8d9c93');
  box(c, 422, f - 102, 26, 22, 5, '#8d9c93');
  for (let y = f - 72; y < f - 20; y += 12) path(c, [424, y, 446, y], '#3a4541', 4);

  // Lager: Regalfächer
  box(c, 618, f - 94, 188, 94, 5, '#4a3524', 4);
  for (const r of RACKS) {
    box(c, r.x - 27, f - 86, 54, 78, 4, '#2c1f16', 2.5);
    path(c, [r.x - 26, f - 44, r.x + 26, f - 44], '#7b5a3a', 5);
    c.save();
    c.translate(r.x, f - 63);
    c.scale(0.8, 0.8);
    ITEMS[r.kind](c);
    c.translate(0, 48);
    ITEMS[r.kind](c);
    c.restore();
  }

  // Brücke: Bullaugen, Pult, Sehrohr
  for (const x of [990, 1090]) {
    disc(c, x, 254, 22, '#c79a45', 3.5);
    disc(c, x, 254, 15, '#2c7f8d', 3);
    c.beginPath();
    c.arc(x, 254, 10, Math.PI, Math.PI * 1.5);
    c.lineWidth = 3;
    c.strokeStyle = '#a9e4df';
    c.stroke();
  }
  pipe(c, [948, 212, 948, 268], '#8d7a55', 9);
  box(c, 934, 266, 28, 15, 5, '#46524e');
  c.beginPath();
  c.moveTo(HELM_X + 22, f);
  c.lineTo(HELM_X + 26, f - 54);
  c.lineTo(HELM_X + 74, f - 64);
  c.lineTo(HELM_X + 74, f);
  c.closePath();
  shape(c, '#6b4a2f', 4);
  disc(c, HELM_X + 42, f - 40, 7, '#8fce5a', 2.5);
  disc(c, HELM_X + 61, f - 42, 7, '#ea5a41', 2.5);
  path(c, [HELM_X, f, HELM_X, f - 44], INK, 13);
  path(c, [HELM_X, f, HELM_X, f - 44], '#8d7a55', 7);

  // Pumpenraum
  f = FLOOR[1];
  pipe(c, [PUMP_X - 44, f - 34, PUMP_X - 96, f - 34, PUMP_X - 96, CEIL[1] + 14], '#4b8f9a', 14);
  pipe(c, [PUMP_X + 44, f - 26, 480, f - 26, 480, CEIL[1] + 14], '#4b8f9a', 14);
  box(c, PUMP_X - 48, f - 62, 96, 54, 14, '#3f7f8a', 4);
  box(c, PUMP_X - 56, f - 14, 112, 14, 4, '#27464d', 3);
  box(c, PUMP_X - 14, f - 92, 28, 32, 5, '#57a2ad');

  // Torpedoraum
  box(c, TUBE_X - 22, f - 82, 100, 28, 12, '#7c8a92', 4);
  box(c, TUBE_X - 22, f - 44, 100, 28, 12, '#7c8a92', 4);
  for (const y of [f - 82, f - 44]) box(c, TUBE_X - 32, y - 3, 16, 34, 6, '#c79a45', 3.5);
  box(c, 770, f - 40, 86, 40, 4, '#5b4630', 4);
  path(c, [772, f - 20, 854, f - 20], '#38291b', 3);

  sign(c, 'Maschine', 225, 236);
  sign(c, 'Lager', 555, 236);
  sign(c, 'Brücke', 870, 236);
  sign(c, 'Pumpenraum', 445, 428);
  sign(c, 'Torpedoraum', 790, 428);
}

const ITEMS: Record<string, (c: C) => void> = {
  platte(c) {
    box(c, -17, -13, 34, 26, 4, '#aeb9bd', 3);
    path(c, [-10, 6, 4, -8], '#e6eef0', 3);
    for (const [x, y] of [[-12, -8], [12, -8], [-12, 8], [12, 8]]) disc(c, x, y, 2, '#4b5559', 0);
  },
  loescher(c) {
    box(c, -9, -12, 18, 30, 7, '#e2412f', 3);
    box(c, -5, -19, 10, 8, 2, '#33302f', 2.5);
    path(c, [4, -16, 14, -14, 15, -2], INK, 4);
    path(c, [-5, -4, 5, -4], '#ffe6c9', 4);
  },
  torpedo(c) {
    c.beginPath();
    c.moveTo(-22, -7);
    c.lineTo(12, -8);
    c.quadraticCurveTo(26, -6, 26, 0);
    c.quadraticCurveTo(26, 6, 12, 8);
    c.lineTo(-22, 7);
    c.closePath();
    shape(c, '#7d9a4c', 3);
    c.beginPath();
    c.moveTo(-18, -6);
    c.lineTo(-29, -13);
    c.lineTo(-27, 13);
    c.lineTo(-18, 6);
    c.closePath();
    shape(c, '#53682f', 3);
    path(c, [10, -6, 10, 6], '#f0d59c', 4);
  },
};

/** Eine Matrosin oder ein Matrose. Jede Farbe hat auch eine eigene Kopfbedeckung. */
function sailor(c: C, who: number, pose: string, step: number) {
  const color = PLAYER_COLORS[who];
  const skin = ['#f2c39b', '#8f5b3d', '#e0a274', '#c98d62'][who];
  const back = pose === 'climb';
  const swing = pose === 'walk' ? Math.sin((step / 4) * Math.PI * 2) : 0;
  const bob = pose === 'walk' ? Math.abs(swing) * 2 : 0;
  c.translate(FRAME.w / 2, FRAME.h - 6 - bob);
  // Beine
  const legs = back ? [[-7, step ? -10 : 0], [7, step ? 0 : -10]] : [[-6 + swing * 9, 0], [6 - swing * 9, 0]];
  for (const [x, y] of legs) {
    path(c, [x < 0 ? -5 : 5, -22, x, y - 5 + bob], INK, 13);
    path(c, [x < 0 ? -5 : 5, -22, x, y - 5 + bob], '#3b4d63', 8);
    box(c, x - 6, y - 6 + bob, back ? 12 : 16, 8, 3, '#2b2320', 2.5);
  }
  // hinterer Arm
  const arm = (x: number, hx: number, hy: number) => {
    path(c, [x, -39, hx, hy], INK, 12);
    path(c, [x, -39, hx, hy], color, 7);
    disc(c, hx, hy, 4.5, skin, 2.5);
  };
  if (back) {
    arm(-11, -15, step ? -56 : -44);
    arm(11, 15, step ? -44 : -56);
  } else if (pose === 'walk') arm(-9, -9 - swing * 11, -24);
  else if (pose === 'work') arm(-7, 14, step ? -34 : -42);
  else arm(-10, -14, -24);
  // Jacke
  box(c, -14, -46, 28, 28, 10, color, 3.5);
  if (!back) {
    path(c, [3, -42, 3, -22], '#00000045', 2.5);
    disc(c, 7, -36, 1.8, '#fff3d6', 0);
    disc(c, 7, -28, 1.8, '#fff3d6', 0);
  }
  if (!back) {
    if (pose === 'walk') arm(8, 9 + swing * 11, -24);
    else if (pose === 'work') arm(9, 21, step ? -26 : -46);
    else if (pose === 'carry') arm(8, 19, -30);
    else arm(9, 13, -24);
  }
  // Kopf
  disc(c, 1, -57, 12.5, skin, 3.5);
  if (!back) {
    disc(c, 5, -58, 1.9, INK, 0);
    disc(c, 11, -58, 1.9, INK, 0);
    path(c, [5, -51, 10, -51.5], INK, 2);
    disc(c, 13.5, -54.5, 2.6, skin, 2);
  }
  // Kopfbedeckungen
  if (who === 0) {
    c.beginPath();
    c.moveTo(-18, -58);
    c.quadraticCurveTo(-10, -62, -10, -66);
    c.quadraticCurveTo(0, -80, 12, -66);
    c.quadraticCurveTo(14, -63, 20, -62);
    c.closePath();
    shape(c, color, 3);
  } else if (who === 1) {
    c.beginPath();
    c.arc(1, -62, 13, Math.PI, 0);
    c.closePath();
    shape(c, color, 3);
    path(c, [-11, -62, 13, -62], '#f6ead0', 5);
    disc(c, 0, -77, 5, '#f6ead0', 2.5);
  } else if (who === 2) {
    box(c, -14, -74, 30, 11, 5, '#fbf3df', 3);
    box(c, -11, -66, 25, 6, 2, '#2d3b57', 2.5);
    if (!back) path(c, [8, -60.5, 19, -60], INK, 4);
    disc(c, 4, -69, 2.6, color, 1.5);
  } else {
    c.beginPath();
    c.arc(1, -60, 13, Math.PI * 1.02, -0.05);
    c.closePath();
    shape(c, color, 3);
    for (const x of [-4, 3, 9]) disc(c, x, -67 + Math.abs(x - 3) * 0.2, 1.7, '#fff3d6', 0);
    path(c, [-12, -60, -20, -55], INK, 7);
    path(c, [-12, -60, -20, -55], color, 3.5);
  }
}

export const POSES: [string, number][] = [
  ['idle', 0], ['walk', 0], ['walk', 1], ['walk', 2], ['walk', 3], ['climb', 0], ['climb', 1], ['work', 0], ['work', 1], ['carry', 0],
];

function wheel(c: C, r: number, spokes: number, color: string, handles: boolean) {
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    const l = handles ? r * 1.35 : r;
    path(c, [0, 0, Math.cos(a) * l, Math.sin(a) * l], INK, handles ? 8 : 7);
    path(c, [0, 0, Math.cos(a) * l, Math.sin(a) * l], color, handles ? 4 : 3.5);
  }
  c.beginPath();
  c.arc(0, 0, r, 0, Math.PI * 2);
  c.lineWidth = 8;
  c.strokeStyle = INK;
  c.stroke();
  c.lineWidth = 4;
  c.strokeStyle = color;
  c.stroke();
  disc(c, 0, 0, r * 0.28, '#f0d59c', 2.5);
}

export function createArt(scene: Phaser.Scene): void {
  texture(scene, 'sea', VIEW_W, VIEW_H, sea, 1);
  texture(scene, 'rocks1', 1280, 150, (c) => rocks(c, 1280, 150, '#0b303b', 1), 1);
  texture(scene, 'rocks2', 1280, 130, (c) => rocks(c, 1280, 130, '#05181f', 4), 1);
  texture(scene, 'boat', VIEW_W, VIEW_H, boat);
  texture(scene, 'vignette', VIEW_W, VIEW_H, (c) => {
    const g = c.createRadialGradient(640, 370, 380, 640, 360, 820);
    g.addColorStop(0, 'rgba(3,10,14,0)');
    g.addColorStop(1, 'rgba(3,10,14,.72)');
    c.fillStyle = g;
    c.fillRect(0, 0, VIEW_W, VIEW_H);
  }, 0.5);
  for (const [k, draw] of Object.entries(ITEMS)) {
    texture(scene, k, 68, 52, (c) => {
      c.translate(34, 26);
      draw(c);
    });
  }
  PLAYER_COLORS.forEach((_, who) => {
    const t = texture(scene, `sailor${who}`, FRAME.w * POSES.length, FRAME.h, (c) => {
      POSES.forEach(([pose, step], i) => {
        c.save();
        c.translate(FRAME.w * i, 0);
        sailor(c, who, pose, step);
        c.restore();
      });
    });
    POSES.forEach(([pose, step], i) => t.add(pose + step, 0, FRAME.w * 2 * i, 0, FRAME.w * 2, FRAME.h * 2));
  });
  const wheels: [string, number, number, string, boolean][] = [
    ['valve', 13, 4, '#ea5a41', false], ['helm', 19, 8, '#c98d4b', true], ['fly', 25, 5, '#c79a45', false], ['pumpwheel', 14, 3, '#f0d59c', false],
  ];
  for (const [k, r, n, color, handles] of wheels) {
    texture(scene, k, 70, 70, (c) => {
      c.translate(35, 35);
      wheel(c, r, n, color, handles);
    });
  }
  texture(scene, 'prop', 24, 120, (c) => {
    c.beginPath();
    c.ellipse(12, 32, 8, 28, 0, 0, Math.PI * 2);
    shape(c, '#c79a45', 4);
    c.beginPath();
    c.ellipse(12, 88, 8, 28, 0, 0, Math.PI * 2);
    shape(c, '#a87d33', 4);
    disc(c, 12, 60, 8, '#6d6a66', 4);
  });
  texture(scene, 'crack', 48, 48, (c) => {
    c.translate(24, 24);
    c.beginPath();
    c.moveTo(-17, -3);
    c.lineTo(-7, -7);
    c.lineTo(-9, -17);
    c.lineTo(1, -8);
    c.lineTo(12, -15);
    c.lineTo(8, -3);
    c.lineTo(18, 3);
    c.lineTo(6, 6);
    c.lineTo(8, 17);
    c.lineTo(-2, 8);
    c.lineTo(-12, 13);
    c.lineTo(-8, 3);
    c.closePath();
    shape(c, '#0f3a4a', 7);
    shape(c, '#0f3a4a', 2.5, '#c9f1fb');
  });
  texture(scene, 'mine', 60, 60, (c) => {
    c.translate(30, 30);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      path(c, [0, 0, Math.cos(a) * 25, Math.sin(a) * 25], INK, 8);
    }
    disc(c, 0, 0, 18, '#46404a', 4);
    disc(c, -6, -6, 4, '#ea5a41', 2);
  });
  texture(scene, 'jaeger', 150, 80, (c) => {
    c.beginPath();
    c.moveTo(60, 26);
    c.lineTo(68, 6);
    c.lineTo(94, 6);
    c.lineTo(100, 26);
    shape(c, '#3a4650', 4);
    c.beginPath();
    c.ellipse(76, 44, 68, 21, 0, 0, Math.PI * 2);
    shape(c, '#4b5a66', 5);
    disc(c, 32, 42, 7, '#ffcf5a', 3);
    disc(c, 58, 42, 5, '#ffcf5a', 3);
    path(c, [20, 54, 120, 56], '#2b343c', 3);
  });
}

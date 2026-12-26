import { ITEM_NAME, VIEW_H, VIEW_W } from '../shared/map.ts';
import { findTarget } from '../shared/interact.ts';
import type { JoinReply, Snapshot } from '../shared/types.ts';
import { PLAYER_COLORS } from './art.ts';
import { input, releaseAll } from './input.ts';
import * as api from './net.ts';
import { mine, net, savedSeat, socket } from './net.ts';
import { isMuted, toggleMute } from './sound.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const setText = (el: Element, text: string) => {
  if (el.textContent !== text) el.textContent = text;
};
const NAME = 'ehzw-name';
const SEEN = 'ehzw-anleitung';
let lastPhase = '';
const TOTAL = 480;

function show(section: 'start' | 'lobby' | 'end' | null): void {
  $('menu').hidden = section === null;
  for (const s of ['start', 'lobby', 'end']) $(`s-${s}`).hidden = s !== section;
  $('hud').hidden = section !== null;
  $('b-leave').hidden = section === 'start';
  input.enabled = section === null;
  if (section !== null) releaseAll();
}

function showStart(error = ''): void {
  show('start');
  setText($('e-start'), error);
  const seat = savedSeat();
  $('b-return').hidden = !seat;
  if (seat) setText($('b-return'), `Zurück in Raum ${seat.code}`);
}

async function enter(action: () => Promise<JoinReply>): Promise<void> {
  const buttons = document.querySelectorAll<HTMLButtonElement>('#s-start button');
  buttons.forEach((b) => (b.disabled = true));
  setText($('e-start'), '');
  const reply = await action();
  buttons.forEach((b) => (b.disabled = false));
  if (!reply.ok) setText($('e-start'), reply.error);
}

export function renderRoom(): void {
  const room = net.room;
  if (!room) return showStart();
  const help = $<HTMLDialogElement>('help');
  if (room.phase === 'spiel' && lastPhase === 'lobby') help.close();
  if (room.phase === 'lobby' && !localStorage.getItem(SEEN)) {
    localStorage.setItem(SEEN, '1');
    help.showModal();
  }
  lastPhase = room.phase;
  if (room.phase === 'spiel') {
    show(null);
    return;
  }
  if (room.phase === 'ende') {
    show('end');
    const won = room.result === 'sieg';
    setText($('end-title'), won ? 'Hafen erreicht!' : 'Voll Wasser');
    setText($('end-text'), won
      ? 'Nass, müde, aber alle an Land. Gut gemacht.'
      : 'Das Boot liegt auf Grund. Ihr seid rechtzeitig ausgestiegen.');
    const s = room.stats;
    const rows: [string, string][] = s ? [
      ['Unterwegs', clock(s.seconds)], ['Lecks abgedichtet', String(s.leaks)], ['Feuer gelöscht', String(s.fires)],
      ['Gegner zerstört', String(s.kills)], ['Treffer eingesteckt', String(s.hits)],
    ] : [];
    $('stats').replaceChildren(...rows.flatMap(([k, v]) => {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = k;
      dd.textContent = v;
      return [dt, dd];
    }));
    return;
  }
  show('lobby');
  setText($('code'), room.code);
  const slots = [0, 1, 2, 3].map((i) => {
    const m = room.members[i];
    const li = document.createElement('li');
    if (!m) {
      li.className = 'free';
      li.textContent = 'Platz frei';
      return li;
    }
    const dot = document.createElement('i');
    dot.style.setProperty('--c', PLAYER_COLORS[m.color]);
    const state = document.createElement('b');
    state.textContent = !m.online ? 'getrennt' : m.ready ? 'bereit' : 'noch nicht';
    li.append(dot, m.id === net.me ? `${m.name} (du)` : m.name, state);
    return li;
  });
  $('members').replaceChildren(...slots);
  const me = room.members.find((m) => m.id === net.me);
  setText($('b-ready'), me?.ready ? 'Doch noch nicht' : 'Ich bin bereit');
  const waiting = room.members.filter((m) => !m.ready).length;
  setText($('lobby-hint'), room.members.length < 2
    ? 'Ihr braucht mindestens zwei Personen. Schick den Code weiter.'
    : waiting ? 'Es geht los, sobald alle bereit sind.' : 'Leinen los!');
}

const clock = (s: number) => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;

function gauge(id: string, value: number, text: string, bad: boolean): void {
  const el = $(id);
  el.classList.toggle('bad', bad);
  (el.querySelector('.bar i') as HTMLElement).style.width = `${Math.min(100, value)}%`;
  setText(el.querySelector('b')!, text);
}

export function renderHud(s: Snapshot): void {
  gauge('g-water', s.waterTotal, `${Math.round(s.waterTotal)} %`, s.waterTotal > 60);
  gauge('g-motor', s.motor.hp, s.motor.broken ? 'steht' : `${Math.round(s.motor.hp)} %`, s.motor.broken || s.motor.hp < 50);
  setText($('g-time').querySelector('b')!, clock(s.remaining));
  $('g-time').classList.toggle('stopped', s.motor.broken);
  ($('g-time').querySelector('i') as HTMLElement).style.width = `${100 - (s.remaining / TOTAL) * 100}%`;

  const alert = s.waterTotal > 75 ? 'Das Boot läuft voll!'
    : s.motor.broken ? 'Der Motor steht: keine Fahrt, keine Pumpe'
    : s.fires.some((f) => f.room === 0) ? 'Feuer in der Maschine!' : '';
  $('alert').classList.toggle('on', alert !== '');
  if (alert) setText($('alert'), alert);

  const crew = net.room?.members ?? [];
  const box = $('crew');
  while (box.children.length > crew.length) box.lastChild!.remove();
  crew.forEach((m, i) => {
    let row = box.children[i] as HTMLElement | undefined;
    if (!row) {
      row = document.createElement('div');
      row.append(document.createElement('i'), document.createElement('span'), document.createElement('em'));
      box.append(row);
    }
    const p = s.players.find((q) => q.id === m.id);
    row.className = m.online ? '' : 'off';
    (row.children[0] as HTMLElement).style.setProperty('--c', PLAYER_COLORS[m.color]);
    setText(row.children[1], m.name);
    setText(row.children[2], !m.online ? 'getrennt' : p?.helm ? 'Steuer' : p?.carry ? ITEM_NAME[p.carry] : '');
  });

  const p = mine(s);
  $('sonar-off').hidden = s.sonar;
  setText($('ws'), p?.helm ? 'Boot steuern' : 'klettern');
  let target = p && !p.busy ? findTarget(p, s) : null;
  if (target?.kind === 'steuer' && !p?.helm && s.players.some((q) => q.helm)) target = { ...target, kind: 'info', label: 'Das Steuer ist besetzt' };
  const prompt = $('prompt');
  prompt.classList.toggle('none', !target);
  prompt.classList.toggle('info', target?.kind === 'info');
  setText(prompt.querySelector('span')!, target?.label ?? '');
}

/** Der Hinweis schwebt über der eigenen Figur. */
export function placePrompt(at: { x: number; y: number } | null): void {
  const el = $('prompt');
  el.hidden = !at || el.classList.contains('none');
  if (!at) return;
  el.style.left = `${Math.min(85, Math.max(15, (at.x / VIEW_W) * 100))}%`;
  el.style.top = `${(at.y / VIEW_H) * 100}%`;
}

export function setOnline(on: boolean): void {
  $('offline').hidden = on || !net.joined;
}

export function setupUi(): void {
  const name = $<HTMLInputElement>('i-name');
  name.value = localStorage.getItem(NAME) ?? '';
  const myName = () => {
    localStorage.setItem(NAME, name.value.trim());
    return name.value;
  };
  $('b-create').onclick = () => enter(() => api.create(myName()));
  $('f-join').onsubmit = (e) => {
    e.preventDefault();
    void enter(() => api.join(myName(), $<HTMLInputElement>('i-code').value.trim()));
  };
  $('b-return').onclick = () => enter(async () => {
    const seat = savedSeat();
    const reply = await api.rejoin(seat?.token ?? '');
    if (!reply.ok) {
      localStorage.removeItem('ehzw-platz');
      $('b-return').hidden = true;
    }
    return reply;
  });
  $('b-ready').onclick = () => {
    const me = net.room?.members.find((m) => m.id === net.me);
    socket.emit('ready', { ready: !me?.ready });
  };
  $('b-again').onclick = () => socket.emit('restart', {});
  $('b-leave').onclick = () => {
    if (net.room?.phase === 'spiel' && !confirm('Runde wirklich verlassen? Die anderen spielen ohne dich weiter.')) return;
    api.leave();
    showStart();
  };
  const mute = () => setText($('b-mute'), isMuted() ? 'Ton an' : 'Ton aus');
  mute();
  $('b-mute').onclick = () => {
    toggleMute();
    mute();
  };
  const help = $<HTMLDialogElement>('help');
  $('b-help').onclick = () => {
    releaseAll();
    help.showModal();
  };
  $('b-close').onclick = () => help.close();
  help.onclick = (e) => {
    if (e.target === help) help.close();
  };
  // Ein angeklickter Knopf soll danach nicht auf Spieltasten reagieren.
  $('corner').addEventListener('click', () => (document.activeElement as HTMLElement | null)?.blur());
  showStart();
}

export const lost = (reason: string) => showStart(reason);

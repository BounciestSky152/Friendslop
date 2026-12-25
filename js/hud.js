// Everything drawn in HTML on top of the game. Player-supplied strings only ever
// go in through textContent.
import * as THREE from '../vendor/three.module.js';
import { CFG } from './config.js';
import { TASKS, EVENTS } from './sim/protocol.js';
import { GADGETS } from './progress.js';
import { isTouch } from './device.js';

const $ = (id) => document.getElementById(id);
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
const el = (tag, className, text) => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
};
const v = new THREE.Vector3();

export const ROLE_INFO = {
  legs: { title: 'THE LEGS', keys: ['W/S walk · A/D turn', 'Shift run · Space hop', 'C clench the tail'] },
  left: { title: 'LEFT ARM', keys: ['Look where you want your paw', 'Hold click to grab', 'F pocket loot · hold F to feed the head'] },
  right: { title: 'RIGHT ARM', keys: ['Look where you want your paw', 'Hold click to grab', 'F pocket loot · hold F to feed the head'] },
  head: { title: 'THE HEAD', keys: ['Talk to people (your mic)', 'E bite food · 1–4 small talk', 'WASD lean to keep balance'] },
};

export class Hud {
  constructor() {
    this.cache = new Map();
    this.anchored = new Set(); // bubbles, tags and floating numbers
  }

  // Only touch the DOM when something actually changed.
  text(id, value) {
    if (this.cache.get(id) === value) return;
    this.cache.set(id, value);
    $(id).textContent = value;
  }

  show(id, on) {
    $(id).hidden = !on;
  }

  status({ night, stash, eaten, bonus, quota, time, phase, susp, why, room, venue, tasks, mic, muted, noMic }) {
    const haul = stash + eaten + bonus;
    this.text('night', `Night ${night}`);
    this.text('haul', `$${haul} / $${quota}`);
    $('haul-fill').style.width = `${Math.min(100, (haul / quota) * 100)}%`;
    const clock = `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`;
    this.text('clock', phase === 'alley' ? 'Waiting outside' : phase === 'panic' ? `ANIMAL CONTROL ${clock}` : clock);
    $('clock').classList.toggle('alarm', phase === 'panic' || (phase === 'party' && time < 30));
    const waiting = phase === 'alley';
    $('susp-fill').style.width = `${susp}%`;
    // The party's eye opens as they catch on.
    const open = Math.round(waiting ? 8 : 9 + (susp / 100) * 11);
    if (this.cache.get('eye') !== open) {
      this.cache.set('eye', open);
      $('eye-shape').setAttribute('d', `M2 16 Q22 ${16 - open} 42 16 Q22 ${16 + open} 2 16Z`);
      const iris = Math.max(0, Math.min(6.5, open * 0.45 - 0.6));
      $('eye-iris').setAttribute('r', String(iris));
      $('eye-pupil').setAttribute('r', String(iris * 0.45));
    }
    $('susp').classList.toggle('hot', susp > 70);
    this.text('susp-face', waiting ? venue : susp >= 100 ? 'RACCOONS!' : susp > 70 ? 'They KNOW' : susp > 40 ? 'Suspicious…' : susp > 12 ? 'Hmm?' : 'Totally normal');
    this.text('why', waiting ? (isTouch ? 'Tap Shop for the black market' : 'B for the black market') : why ? `They noticed: ${why}` : '');
    this.text('room', room);
    const key = tasks.map((t) => t.join()).join('|');
    if (this.cache.get('tasks') !== key) {
      this.cache.set('tasks', key);
      $('tasks').replaceChildren(
        ...tasks.map(([id, progress, done]) => {
          const t = TASKS[id];
          const count = t.target > 1 && !done ? ` (${Math.floor(progress)}/${t.target})` : '';
          return el('li', done ? 'done' : '', `${t.text}${count}`);
        }),
      );
    }
    $('mic-fill').style.height = `${Math.round(mic * 100)}%`;
    this.text('mic-label', noMic ? 'no mic' : muted ? (isTouch ? 'muted' : 'muted (M)') : mic > 0.75 ? 'SCREAMING' : mic > 0.22 ? 'talking' : mic > 0.04 ? 'whisper' : 'quiet');
  }

  role(roles, crew, players) {
    const key = `${roles.join()}|${crew.map((c) => c.join()).join()}`;
    if (this.cache.get('role') === key) return;
    this.cache.set('role', key);
    const card = $('rolecard');
    card.replaceChildren();
    if (roles.length) {
      const title = roles.length === 4 ? 'THE WHOLE GUY' : roles.map((r) => ROLE_INFO[r].title).join(' + ');
      card.append(el('b', '', title));
      const keys = new Set(roles.flatMap((r) => ROLE_INFO[r].keys));
      if (roles.length === 4) {
        ['WASD walk · Shift run · Space hop', 'Click grab (left/right) · F pocket/feed', 'E bite · 1–4 talk · Q/R lean · C clench'].forEach((k) => card.append(el('span', '', k)));
      } else {
        keys.forEach((k) => card.append(el('span', '', k)));
      }
      card.append(el('span', 'dim', 'G hop out of the coat'));
    } else {
      card.append(el('b', '', 'LOOSE RACCOON'));
      ['WASD run · Shift sprint · Space jump', 'E climb into coat / grab / free friends', 'Click swat things · hold F drag the coat'].forEach((k) => card.append(el('span', '', k)));
    }
    const list = el('div', 'crew');
    for (const [id, part] of crew) {
      const p = players.get(id);
      if (!p) continue;
      const row = el('span', '', `${p.name}: ${part}`);
      row.style.color = hex(p.color);
      list.append(row);
    }
    card.append(list);
  }

  balance(lean, visible) {
    // SVG has no `.hidden` property: the attribute has to be toggled.
    $('balance').toggleAttribute('hidden', !visible);
    if (!visible) return;
    const k = 42 / CFG.guy.fallAt;
    const dot = $('balance-dot');
    dot.setAttribute('cx', String(50 + lean.side * k));
    dot.setAttribute('cy', String(50 - lean.ahead * k));
    const amount = Math.hypot(lean.side, lean.ahead) / CFG.guy.fallAt;
    dot.setAttribute('fill', amount > 0.7 ? '#ff4d6d' : amount > 0.42 ? '#ffc62e' : '#7be04a');
    $('balance').classList.toggle('hot', amount > 0.6);
  }

  mask(mode) {
    if (this.cache.get('mask') === mode) return;
    this.cache.set('mask', mode);
    $('mask').className = mode;
  }

  warnings(list) {
    const key = list.join('|');
    if (this.cache.get('warnings') === key) return;
    this.cache.set('warnings', key);
    $('warnings').replaceChildren(...list.map((w) => el('div', '', w)));
  }

  banner(title, sub = '', seconds = 2.6) {
    const b = $('banner');
    b.replaceChildren(el('b', '', title), el('span', '', sub));
    b.classList.remove('pop');
    void b.offsetWidth;
    b.classList.add('pop');
    b.hidden = false;
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => { b.hidden = true; }, seconds * 1000);
  }

  toast(text, className = '') {
    const t = el('div', className, text);
    $('toasts').append(t);
    while ($('toasts').children.length > 4) $('toasts').firstChild.remove();
    setTimeout(() => t.remove(), 4200);
  }

  chat(name, color, text) {
    const row = el('div');
    const who = el('b', '', `${name}: `);
    who.style.color = hex(color);
    row.append(who, document.createTextNode(text));
    $('chatlog').append(row);
    while ($('chatlog').children.length > 6) $('chatlog').firstChild.remove();
    setTimeout(() => row.remove(), 12000);
  }

  // A DOM element pinned to a point in the world. `where` returns [x,y,z] or null.
  pin(className, text, where, seconds = Infinity, rise = 0) {
    const e = el('div', className, text);
    $('pins').append(e);
    const pin = { e, where, left: seconds, rise, age: 0 };
    this.anchored.add(pin);
    pin.remove = () => { e.remove(); this.anchored.delete(pin); };
    return pin;
  }

  updatePins(dt, camera) {
    for (const pin of this.anchored) {
      pin.left -= dt;
      pin.age += dt;
      if (pin.left <= 0) { pin.remove(); continue; }
      const at = pin.where();
      if (!at) { pin.e.style.display = 'none'; continue; }
      v.set(at[0], at[1] + pin.age * pin.rise, at[2]).project(camera);
      const visible = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      pin.e.style.display = visible ? '' : 'none';
      if (!visible) continue;
      pin.e.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2) * innerWidth}px, ${((1 - v.y) / 2) * innerHeight}px)`;
    }
  }

  clearPins() {
    for (const pin of [...this.anchored]) pin.remove();
  }

  gadgets(inventory, selected) {
    const owned = Object.keys(GADGETS).filter((id) => inventory[id] > 0);
    const key = `${selected}|${owned.map((id) => `${id}${inventory[id]}`).join()}`;
    if (this.cache.get('gadgets') === key) return;
    this.cache.set('gadgets', key);
    const bar = $('gadgets');
    bar.hidden = !owned.length;
    if (!owned.length) return;
    bar.replaceChildren(
      el('small', '', 'Z use · X switch'),
      ...owned.map((id) => el('span', id === selected ? 'on' : '', `${GADGETS[id].name} ×${inventory[id]}`)),
    );
  }

  // The countdown bar for photo time, statues and friends.
  party(event) {
    const bar = $('party');
    bar.hidden = !event;
    if (!event) return;
    const [id, phase, left] = event;
    const def = EVENTS[id];
    this.text('party-title', phase === 'warn' ? `${def.title} ${Math.ceil(left)}` : def.title);
    this.text('party-sub', def.sub);
    const total = phase === 'warn' ? def.warn : def.live;
    $('party-fill').style.width = `${Math.max(0, Math.min(100, (left / total) * 100))}%`;
    bar.classList.toggle('live', phase === 'live');
  }

  flash() {
    const f = $('flash');
    f.classList.remove('go');
    void f.offsetWidth;
    f.classList.add('go');
  }
}

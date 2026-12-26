// On-screen controls.
import { ICONS } from './icons.js';

// They press the same "keys" the keyboard does, so the game
// underneath does not know the difference:
//   left thumb   a floating stick (walk, or lean); push it to the rim to run
//   anywhere     drag to look and aim
//   buttons      whatever your raccoon can do right now
const LOOK = 2.4; // one finger-pixel is worth this many mouse-pixels
const STICK = 58; // stick travel in CSS pixels
const DEAD = 0.34;

// Icon on top, words underneath. Only our own fixed icon markup goes in as HTML.
function dress(b, def, on) {
  const label = on && def.onLabel ? def.onLabel : def.label;
  const icon = def.icon || '';
  const key = `${icon}|${label}`;
  if (b.dataset.look === key) return;
  b.dataset.look = key;
  b.innerHTML = ICONS[icon] || '';
  const words = document.createElement('span');
  words.textContent = label;
  b.append(words);
}

const el = (tag, className, text) => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
};

export class TouchControls {
  // actions: functions for buttons that aren't game keys (menu, mic, ...).
  constructor(root, input, actions = {}) {
    this.root = root;
    this.input = input;
    this.actions = actions;
    this.signature = '';
    this.toggled = new Map(); // button id -> code it is holding down
    this.fingers = new Map(); // pointerId -> { x, y } of a look drag
    this.stick = null; // { id, x, y }
    this.stickKeys = new Set();
    this.stickOn = false;

    this.pad = el('div', 'pad');
    this.base = el('div', 'stick');
    this.knob = el('i');
    this.base.append(this.knob);
    this.base.hidden = true;
    this.groups = { left: el('div', 'cluster left'), right: el('div', 'cluster right'), top: el('div', 'toolbar') };
    root.replaceChildren(this.pad, this.base, this.groups.left, this.groups.right, this.groups.top);

    this.pad.addEventListener('pointerdown', (e) => this.down(e));
    this.pad.addEventListener('pointermove', (e) => this.move(e));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      this.pad.addEventListener(type, (e) => this.up(e));
    }
  }

  down(e) {
    e.preventDefault();
    try { this.pad.setPointerCapture(e.pointerId); } catch { /* the finger already left */ }
    if (this.stickOn && !this.stick && e.clientX < innerWidth * 0.42) {
      this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
      this.base.hidden = false;
      this.base.style.left = `${e.clientX}px`;
      this.base.style.top = `${e.clientY}px`;
      this.steer(0, 0);
    } else {
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
  }

  move(e) {
    if (this.stick?.id === e.pointerId) this.steer(e.clientX - this.stick.x, e.clientY - this.stick.y);
    else this.look(e);
  }

  look(e) {
    const last = this.fingers.get(e.pointerId);
    if (!last) return;
    this.input.dx += (e.clientX - last.x) * LOOK;
    this.input.dy += (e.clientY - last.y) * LOOK;
    last.x = e.clientX;
    last.y = e.clientY;
  }

  up(e) {
    this.fingers.delete(e.pointerId);
    if (this.stick?.id === e.pointerId) this.dropStick();
  }

  steer(dx, dy) {
    const length = Math.hypot(dx, dy);
    const k = length > STICK ? STICK / length : 1;
    this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    const x = (dx * k) / STICK;
    const y = (dy * k) / STICK;
    const want = new Set();
    if (y < -DEAD) want.add('KeyW');
    if (y > DEAD) want.add('KeyS');
    if (x < -DEAD) want.add('KeyA');
    if (x > DEAD) want.add('KeyD');
    if (length > STICK * 1.25) want.add('ShiftLeft');
    this.base.classList.toggle('sprint', want.has('ShiftLeft'));
    for (const code of this.stickKeys) if (!want.has(code)) this.input.release(code);
    for (const code of want) if (!this.stickKeys.has(code)) this.input.press(code);
    this.stickKeys = want;
  }

  dropStick() {
    this.stick = null;
    this.base.hidden = true;
    for (const code of this.stickKeys) this.input.release(code);
    this.stickKeys = new Set();
  }

  isOn(id) {
    return this.toggled.has(id);
  }

  // spec: { stick, left: [button], right: [button], top: [button] } or null.
  // button: { id, label, code | action, type: 'tap' | 'hold' | 'toggle', onLabel }
  update(spec) {
    const signature = spec ? JSON.stringify(spec) : '';
    if (signature === this.signature) return;
    this.signature = signature;
    this.root.hidden = !spec;
    this.stickOn = !!spec?.stick;
    if (!this.stickOn) this.dropStick();

    const all = spec ? [...spec.left, ...spec.right, ...spec.top] : [];
    // Let go of anything whose button has gone away.
    for (const [id, code] of this.toggled) {
      if (all.some((b) => b.id === id)) continue;
      this.toggled.delete(id);
      this.input.release(code);
    }
    for (const [name, box] of Object.entries(this.groups)) {
      const wanted = spec?.[name] || [];
      // Reuse buttons so a finger resting on one survives a relabel.
      const old = new Map([...box.children].map((b) => [b.dataset.id, b]));
      const buttons = wanted.map((def) => old.get(def.id) || this.button(def.id));
      wanted.forEach((def, i) => {
        const b = buttons[i];
        b.def = def;
        const on = this.toggled.has(def.id);
        dress(b, def, on);
        b.classList.toggle('on', on || !!def.lit);
        b.classList.toggle('big', !!def.big);
      });
      for (const [id, b] of old) {
        if (wanted.some((def) => def.id === id)) continue;
        this.release(b);
        b.remove();
      }
      buttons.forEach((b, i) => { if (box.children[i] !== b) box.insertBefore(b, box.children[i] || null); });
    }
  }

  button(id) {
    const b = el('button', 'key');
    b.type = 'button';
    b.dataset.id = id;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { b.setPointerCapture(e.pointerId); } catch { /* the finger already left */ }
      // A finger on a button can still drag to aim.
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.press(b);
    });
    b.addEventListener('pointermove', (e) => this.look(e));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      b.addEventListener(type, (e) => {
        this.fingers.delete(e.pointerId);
        this.release(b);
      });
    }
    return b;
  }

  press(b) {
    const { def } = b;
    if (def.action) {
      this.actions[def.action]?.();
    } else if (def.type === 'hold') {
      b.holding = def.code;
      this.input.press(def.code);
    } else if (def.type === 'toggle') {
      if (this.toggled.has(def.id)) {
        this.input.release(this.toggled.get(def.id));
        this.toggled.delete(def.id);
      } else {
        this.toggled.set(def.id, def.code);
        this.input.press(def.code);
      }
      const on = this.toggled.has(def.id);
      dress(b, def, on);
      b.classList.toggle('on', on);
      this.signature = ''; // other buttons may depend on this
    } else {
      this.input.tap(def.code);
    }
  }

  release(b) {
    if (!b.holding) return;
    this.input.release(b.holding);
    b.holding = null;
  }
}

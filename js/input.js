// Keyboard, mouse and pointer lock (touch controls feed in through press/release).
import { isTouch } from './device.js';

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.dx = 0;
    this.dy = 0;
    this.wheel = 0;
    this.enabled = true;
    this.listeners = [];
    const emit = (type, code, event) => this.emit(type, code, event);

    addEventListener('keydown', (e) => {
      if (!this.enabled || e.target.matches?.('input, textarea')) return;
      if (['Tab', 'Space'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      emit('down', e.code, e);
    });
    addEventListener('keyup', (e) => {
      if (this.keys.delete(e.code)) emit('up', e.code, e);
    });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement !== canvas) {
        this.lock();
        return;
      }
      this.keys.add(`Mouse${e.button}`);
      emit('down', `Mouse${e.button}`, e);
    });
    addEventListener('mouseup', (e) => {
      if (this.keys.delete(`Mouse${e.button}`)) emit('up', `Mouse${e.button}`, e);
    });
    // Capturing the mouse again can report one huge jump: skip that moment.
    let lockedAt = 0;
    document.addEventListener('pointerlockchange', () => { lockedAt = performance.now(); });
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas || performance.now() - lockedAt < 120) return;
      this.dx += e.movementX;
      this.dy += e.movementY;
    });
    addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('blur', () => this.releaseAll());
  }

  emit(type, code, event) {
    this.listeners.forEach((fn) => fn(type, code, event));
  }

  // Phones have no pointer to lock.
  lock() {
    if (!isTouch) this.canvas.requestPointerLock?.()?.catch?.(() => {});
  }

  press(code) {
    if (!this.enabled || this.keys.has(code)) return;
    this.keys.add(code);
    this.emit('down', code);
  }

  release(code) {
    if (this.keys.delete(code)) this.emit('up', code);
  }

  // A quick press. If something else is already holding the key, only fire it.
  tap(code) {
    if (!this.enabled) return;
    if (this.keys.has(code)) {
      this.emit('down', code);
      return;
    }
    this.press(code);
    setTimeout(() => this.release(code), 120);
  }

  releaseAll() {
    for (const code of [...this.keys]) {
      this.keys.delete(code);
      this.listeners.forEach((fn) => fn('up', code));
    }
  }

  on(fn) {
    this.listeners.push(fn);
  }

  held(...codes) {
    return codes.some((c) => this.keys.has(c));
  }

  takeLook() {
    const look = { dx: this.dx, dy: this.dy, wheel: this.wheel };
    this.dx = this.dy = this.wheel = 0;
    return look;
  }
}

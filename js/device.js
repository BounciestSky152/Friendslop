// Phones and tablets: fingers instead of a mouse and keyboard.
export const isTouch = !!globalThis.matchMedia?.('(pointer: coarse)').matches;

// Small line icons for the on-screen buttons. These are fixed strings written
// here, so putting them in with innerHTML is safe.
const svg = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const paw = '<ellipse cx="12" cy="16" rx="5" ry="4.2"/><circle cx="5.5" cy="10.5" r="2"/><circle cx="10" cy="6.5" r="2"/><circle cx="14.6" cy="6.5" r="2"/><circle cx="18.8" cy="10.5" r="2"/>';

export const ICONS = {
  menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
  micOff: svg('<path d="M9 9V6a3 3 0 0 1 6 0v5M9 11a3 3 0 0 0 4.6 2.5M5 11a7 7 0 0 0 11 5.7M19 11a7 7 0 0 1-.4 2.3M12 18v3M4 4l16 16"/>'),
  chat: svg('<path d="M4 5h16v11H10l-5 4v-4H4z"/>'),
  cam: svg('<rect x="3" y="7" width="12" height="10" rx="2"/><path d="m15 11 6-3v8l-6-3"/>'),
  exit: svg('<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>'),
  shop: svg('<path d="M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0"/>'),
  swap: svg('<path d="M4 8h13l-3-3M20 16H7l3 3"/>'),
  jump: svg('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  swat: svg('<path d="M5 19 19 5M9 20l11-11M4 15 15 4"/>'),
  paw: svg(paw),
  climb: svg('<path d="M8 3v18M16 3v18M8 7h8M8 12h8M8 17h8"/>'),
  stand: svg('<circle cx="12" cy="5" r="2.5"/><path d="M12 8v8M8 11h8M12 16l-3 5M12 16l3 5"/>'),
  grab: svg('<path d="M7 12V7a1.6 1.6 0 0 1 3.2 0V5.6a1.6 1.6 0 0 1 3.2 0V7a1.6 1.6 0 0 1 3.2 0v2a1.6 1.6 0 0 1 3.2 0v5a7 7 0 0 1-7 7c-3 0-4.4-1.4-6-4l-2-3.4a1.7 1.7 0 0 1 2.8-1.8L10.2 14V7"/>'),
  pocket: svg('<path d="M4 5h16v7a8 8 0 0 1-16 0zM8 10l4 4 4-4"/>'),
  feed: svg('<path d="M6 3v7a2 2 0 0 0 4 0V3M8 12v9M17 3c-2 2-2.5 6-1 9h1zm0 9v9"/>'),
  bite: svg('<path d="M4 9c2-4 14-4 16 0M4 15c2 4 14 4 16 0M5 9l2.5 2.5L10 9l2 2.5L14 9l2.5 2.5L19 9M7 15l2-2.3 3 2.3 3-2.3 2 2.3"/>'),
  reply: svg('<path d="M4 5h16v11H10l-5 4v-4H4zM8 9h8M8 12h5"/>'),
  hop: svg('<path d="M4 20c2-10 14-10 16 0M9 6l3-3 3 3M12 3v7"/>'),
  clench: svg('<path d="M5 6c4 3 4 9 0 12M19 6c-4 3-4 9 0 12M9 12h6"/>'),
  leanL: svg('<path d="M15 5 8 12l7 7"/>'),
  leanR: svg('<path d="m9 5 7 7-7 7"/>'),
  gadget: svg('<circle cx="11" cy="14" r="7"/><path d="m15.5 8.5 3-3M17 4l3 3M11 10.5v.1"/>'),
  drag: svg('<path d="M12 3v18M3 12h18M8 7l4-4 4 4M8 17l4 4 4-4M7 8l-4 4 4 4M17 8l4 4-4 4"/>'),
};

// Held-key bits sent with every input packet.
export const K = {
  FWD: 1, BACK: 2, LEFT: 4, RIGHT: 8, RUN: 16, FEED: 32, LEANL: 64, LEANR: 128, DRAG: 256,
};

export const TASKS = {
  // Anywhere.
  shake: { text: 'Shake hands with your host', target: 1 },
  eat: { text: 'Eat 3 snacks', target: 3 },
  chat: { text: 'Survive 2 conversations', target: 2 },
  loot: { text: 'Pocket 3 valuables', target: 3 },
  punch: { text: 'Enjoy a glass of punch', target: 1 },
  smash: { text: 'Break something expensive', target: 1 },
  photo: { text: 'Get your photo taken', target: 1 },
  statues: { text: 'Win at musical statues', target: 1 },
  toast: { text: 'Join a toast', target: 1 },
  slip: { text: 'Make a guest slip on a peel', target: 1 },
  // Special to a venue.
  dance: { text: 'Cut a rug on the dance floor', target: 6 },
  diamond: { text: 'Steal THE DIAMOND', target: 1 },
  piano: { text: 'Treat everyone to a piano recital', target: 10 },
  idol: { text: 'Swap the idol without the alarm', target: 1 },
  dino: { text: 'Make the T-Rex extinct again', target: 1 },
  captain: { text: "Steal the captain's hat", target: 1 },
  wave: { text: 'Stay upright through 2 big waves', target: 2 },
  slots: { text: 'Gamble 3 times at the slots', target: 3 },
  vault: { text: 'Open the vault (weigh down a button)', target: 1 },
};
export const ANYWHERE = ['shake', 'eat', 'chat', 'loot', 'punch', 'smash', 'photo', 'statues', 'toast'];
export const TASK_BONUS = 60;

export const EVENTS = {
  photo: { title: 'PHOTO TIME!', sub: 'Hold still and have the head say “cheese”', warn: 4, live: 0 },
  statues: { title: 'MUSICAL STATUES!', sub: 'When the music stops: DO NOT MOVE', warn: 3, live: 5 },
  toast: { title: 'A TOAST!', sub: 'Arms: raise a drink high above your head', warn: 0, live: 12 },
  blackout: { title: 'POWER CUT!', sub: 'Nobody can see a thing. Go nuts.', warn: 0, live: 12 },
  dance: { title: 'DANCE CRAZE!', sub: 'Move and flail like everybody else', warn: 3, live: 7 },
};

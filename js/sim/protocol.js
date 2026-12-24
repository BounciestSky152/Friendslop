// Held-key bits sent with every input packet.
export const K = {
  FWD: 1, BACK: 2, LEFT: 4, RIGHT: 8, RUN: 16, FEED: 32, LEANL: 64, LEANR: 128, DRAG: 256,
};

export const TASKS = {
  shake: { text: "Shake Mrs. Pemberton's hand", target: 1 },
  eat: { text: 'Eat 3 snacks', target: 3 },
  chat: { text: 'Survive 2 conversations', target: 2 },
  dance: { text: 'Cut a rug on the dance floor', target: 6 },
  loot: { text: 'Pocket 3 valuables', target: 3 },
  diamond: { text: 'Steal THE DIAMOND', target: 1 },
  punch: { text: 'Enjoy a glass of punch', target: 1 },
  smash: { text: 'Break something expensive', target: 1 },
};
export const TASK_BONUS = 60;

// What the Quest Raccoon sells. Pay up front from the crew stash, pull it off in
// the very next heist, and collect points (spent on your own raccoon's flair).
//   stat: what counts toward it    mine: only your own raccoon's doing counts
//   end: judged when the night is over, and only if the crew made quota
export const QUESTS = {
  snacks: { text: 'Eat 5 snacks', stat: 'eat', target: 5, cost: 40, points: 3 },
  pockets: { text: 'Pocket 4 valuables', stat: 'loot', target: 4, cost: 50, points: 3 },
  talker: { text: 'Win 3 conversations', stat: 'chat', target: 3, cost: 50, points: 4 },
  menace: { text: 'Smash 3 breakable things', stat: 'smash', target: 3, cost: 30, points: 2 },
  party: { text: 'Win 2 party games', stat: 'party', target: 2, cost: 40, points: 4 },
  slapstick: { text: 'Slip 2 guests on banana peels', stat: 'slip', target: 2, cost: 40, points: 4 },
  headline: { text: 'Steal tonight’s big prize', stat: 'prize', target: 1, cost: 60, points: 5 },
  courier: { text: 'Carry 2 things to the coat in your own mouth', stat: 'mouth', target: 2, cost: 30, points: 3, mine: true },
  nuisance: { text: 'Swat 8 things with your own paws', stat: 'swat', target: 8, cost: 20, points: 2, mine: true },
  steady: { text: 'Make quota without the guy falling apart', end: true, cost: 60, points: 5 },
  smooth: { text: 'Make quota without getting busted', end: true, cost: 60, points: 4 },
  icecold: { text: 'Make quota with suspicion never above 70%', end: true, cost: 70, points: 6 },
  greedy: { text: 'Haul half as much again as the quota', end: true, cost: 60, points: 5 },
};
export const QUEST_SLOTS = 2; // per raccoon, per night
export const QUEST_OFFERS = 4;

// The one-of-a-kind thing in each venue.
export const PRIZES = ['diamond', 'idol', 'captainhat', 'crown'];

export const offerQuests = (random) => random.shuffle(Object.keys(QUESTS)).slice(0, QUEST_OFFERS);

// Whether an end-of-night quest came off.
export function endQuest(id, night) {
  if (!night.met) return false;
  if (id === 'steady') return night.falls === 0;
  if (id === 'smooth') return !night.busted;
  if (id === 'icecold') return night.peak <= 70;
  if (id === 'greedy') return night.haul >= night.quota * 1.5;
  return false;
}

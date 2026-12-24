// Every tuning number in one place. Units are metres, seconds, radians.
export const CFG = {
  maxPlayers: 4,
  snapHz: 20,
  inputHz: 30,

  // The shared body (an inverted pendulum wearing a coat).
  guy: {
    radius: 0.36,
    walk: 1.9,
    run: 3.6,
    back: 1.2,
    turn: 2.3,
    accel: 6,
    stiffness: 13, // muscle pulling the torso upright
    topple: 8, // gravity pulling it over (g / height)
    damping: 1.7,
    fallAt: 0.72, // lean that ends the illusion
    leanInput: 4.6, // how hard the head can counter-lean
    shoulderY: 1.42,
    shoulderX: 0.34,
    mouthY: 1.82,
    eyeY: 2.0,
    reachMin: 0.35,
    reachMax: 1.35,
  },

  raccoon: {
    radius: 0.22,
    walk: 2.9,
    run: 4.7,
    jump: 5.6,
    hitsToCatch: 2,
  },

  round: {
    seconds: 300,
    panicSeconds: 40,
    exitSeconds: 2,
  },

  suspicion: {
    decay: 1.6,
    sight: 9,
    sightAngle: 1.2,
  },
};

export const quotaFor = (night) => 250 + (night - 1) * 200;
export const guestsFor = (night) => Math.min(5 + night, 11);
export const sharpnessFor = (night) => 1 + (night - 1) * 0.18;

export const PLAYER_COLORS = [0xff4d6d, 0x37a7ff, 0x7be04a, 0xffc62e];

// Which body parts each climbing order gets, for 1–4 raccoons in the coat.
export const ROLE_SETS = {
  1: [['legs', 'left', 'right', 'head']],
  2: [['legs', 'left'], ['head', 'right']],
  3: [['legs'], ['left', 'right'], ['head']],
  4: [['legs'], ['left'], ['right'], ['head']],
};

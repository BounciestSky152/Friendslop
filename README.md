# TOTALLY ONE GUY 🦝🧥

**Up to four raccoons. One trench coat. Zero suspicion.**

A co-op friendslop party heist that runs in the browser. You and your friends
are raccoons stacked in a trench coat, gatecrashing fancy parties. Steal the
silverware, feed the head some shrimp, make small talk, and above all **do not
fall over**, because if you do, the guy bursts into raccoons in the middle of
the ballroom.

## How it plays

The order you climb into the coat decides what you control.

| Role | What you do | What you see |
| --- | --- | --- |
| **Legs** | Walk and turn | A buttonhole at knee height. Your friends have to give directions. |
| **Left arm / right arm** | Grab, pocket, feed, shake hands | A gap in the coat |
| **Head** | Talk to guests, bite food, lean to keep balance | Everything |

With two or three players the parts are shared out. Alone, you are the whole guy.

- **Your voice is real.** Proximity voice chat is built in. Guests expect the
  *head* to talk. If your **knees** start talking, they get suspicious.
- **Balance is shared.** Running, sharp turns, heavy loot and bumping into
  people make the guy wobble. The head leans against it.
- **Falling over** spills everyone out as small, squeaky-voiced raccoons. Climb
  back in (in any order you like), or drag the coat somewhere private first.
- **Getting swatted twice** puts a raccoon in the crate until a friend opens it.
- **The dance floor** forgives any amount of flailing.
- **Fill the quota** and walk out of the front door for a harder night.

## Four venues

The host picks the gig. Each one plays differently.

| Venue | What's different |
| --- | --- |
| **The Pemberton Soirée** | A buffet, a piano, a dance floor and THE DIAMOND. Start here. |
| **Museum of Very Old Things** | Blinking laser tripwires (hop or wait), a T-Rex that collapses if you walk into it, and an idol on a pressure plate: put something in its place or set off the alarm. |
| **S.S. Snooty** | The deck rolls and big waves hit. Lean, or spill. Somebody will spin the ship's wheel. Steal the captain's hat. |
| **The Lucky Paw** | Sweeping security cameras (a raccoon can cut the power), slot machines that eat the crew's takings, and a vault that stays open only while a button is weighed down. |

## Party games

Every so often the party interrupts the heist: **photo time** (freeze and say
cheese), **musical statues** (do not move), **a toast** (raise a drink high),
**a dance craze** (now you *have* to flail) and **power cuts** (nobody can see a
thing, go nuts).

## The black market

The crew keeps what it steals (half, after a bad night), and anyone can spend
it, which is the problem. Open it from the results screen, or press **B** in the
alley.

- **Upgrades:** steadier spine, longer arms, soundproof knees, faster shoes,
  thicker fur and more.
- **Gadgets** (Z to use, X to switch): banana peels, stink bombs, wind-up mice
  and spare moustaches.
- **Wardrobe:** hats and coat colours for the guy.

Progress is saved in the host's browser.

## Controls

| | |
| --- | --- |
| Mouse | Look / aim paws |
| WASD, Shift, Space | Walk, run, hop (legs or loose raccoon) |
| WASD (head, without legs) | Lean |
| Hold click | Grab (both arms: left and right mouse) |
| F | Pocket loot / hold to feed the head (loose raccoon: hold to drag the coat) |
| E | Bite (head) / climb in, pick up, free friends (raccoon) |
| 1–4 | Canned small talk, if you have no mic |
| C | Clench that tail back in (legs) |
| G | Hop out of the coat |
| Z / X | Use gadget / switch gadget |
| B | Black market (in the alley) |
| Q / R | Lean (solo) |
| V, M, Tab, Enter, Esc | Security cam, mute, role card, text chat, menu |

## On a phone

Turn it sideways. The left thumb is a floating stick (walk, or lean; push past
the rim to run), dragging anywhere else looks and aims, and the buttons change
with whatever your raccoon can do. Grab and Feed stay on until you tap them
again.

- On iPhone, use **Share → Add to Home Screen** to play full screen.
- The security camera starts off to save battery; tap **Cam** for it.
- If a phone is hosting, keep its screen on and the game in front: switching
  apps freezes the party.
- Phones and computers can play in the same room.

## Play with friends

One person clicks **Start a party** and sends the invite link or 5-letter code.
The host's browser runs the game, so the host should keep the tab open.
Headphones recommended.

### Public rooms

**Play with strangers** lists six open rooms; **Quick join** drops you into the
busiest one with space, or opens an empty one for others to find.

- Strangers hear your mic. Players connect directly to each other, so they can
  also find out your IP address. You can start muted.
- **Esc** lists everyone in the room. Anyone can mute anyone for themselves; the
  host can remove people.
- Public rooms use a fresh crew stash and never touch your saved progress.
- A room lasts as long as the person who opened it stays. When they leave, the
  others can jump back in and the first one there reopens it.
- The next night starts by itself after 45 seconds, and a passenger who stops
  doing anything slides out of the coat.

### Option A: GitHub Pages (easiest)

There is no build step. In the repository's **Settings → Pages**, choose
*Deploy from a branch*, pick the branch containing the game and the `/ (root)`
folder, and share the URL it gives you. Matchmaking uses PeerJS's free public
server; game traffic and voice go directly between players.

### Option B: run it yourself

```bash
npm install
```

```bash
npm start
```

Then open <http://localhost:8080>. This also runs its own matchmaking server.
Browsers only allow microphones on `https` or `localhost`, so for friends on
other machines put it behind an https tunnel.

## For tinkerers

```
js/sim/        the authoritative game (body physics, guests, rules,
               party games, contraptions, gadgets)
js/venues/     one file per venue: floor plan, loot, guests
js/progress.js upgrades, gadgets, wardrobe and their prices
js/client.js   what one player sees and presses
js/config.js   the core tuning numbers
```

```bash
npm test
```

```bash
npm run test:e2e
```

`test:e2e` starts four real browsers that join one party over WebRTC, play and
shop, then tours every venue in a fifth, tries out the public rooms and plays
on an emulated phone. It needs
[Playwright](https://playwright.dev) and Chromium installed, and writes
screenshots to `tests/e2e/out/`.

Libraries in `vendor/` are [three.js](https://threejs.org) (MIT),
[PeerJS](https://peerjs.com) (MIT) and [Rapier](https://rapier.rs) (Apache-2.0);
refresh them with `npm run vendor`. All art and sound is generated by the code.
The game itself is GPL-3.0, see `LICENSE`.

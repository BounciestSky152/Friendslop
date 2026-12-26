// What the guests say, and what the man can say back. Each topic has three
// replies a human might give and three only a raccoon would; a conversation
// offers four of them, between one and three of which are bad ideas.
const topic = (q, good, bad) => ({ q, good, bad });

export const TOPICS = {
  any: [
    topic('So, what do you do for work?',
      ['I’m in waste management.', 'Investments. Very dull ones.', 'I consult. On things.'],
      ['Mostly, I go through bins.', 'Crimes, mainly.', 'What is a “work”?']),
    topic('Have we met? You look… tall.',
      ['I get that a lot. Good genes.', 'Perhaps at the club?', 'It’s the posture.'],
      ['There are four of us in here.', 'I was short this morning.', 'Do not look at my knees.']),
    topic('Lovely weather we are not having.',
      ['Dreadful. Simply dreadful.', 'Good for the roses, though.', 'I blame the government.'],
      ['I sleep outside in it.', 'What is a weather?', 'Rain makes the bins soggy.']),
    topic('Do you smell… garbage?',
      ['It’s a new French cologne.', 'Must be the caterers.', 'How rude. Certainly not.'],
      ['Yes. Delicious.', 'Thank you so much!', 'That’s my lunch. It’s in my hat.']),
    topic('You seem to have a lot of… hands.',
      ['Just the two, I assure you.', 'I gesture when I’m nervous.', 'I’m a pianist.'],
      ['Eight, actually.', 'Those are my friends.', 'Some of them are feet.']),
    topic('Tell me about your childhood.',
      ['Boarding school. Terribly cold.', 'We had a pony named Gerald.', 'Too many nannies to count.'],
      ['I was born in a drainpipe.', 'Which of us?', 'It lasted eight weeks.']),
    topic('What are your thoughts on the economy?',
      ['Buy low, sell high.', 'It’s all interest rates.', 'Terribly volatile.'],
      ['It’s in the dumpster. I checked.', 'Shiny things good.', 'I pay in bottle caps.']),
  ],
  mansion: [
    topic('How do you know the Pembertons?',
      ['We summer together.', 'I sold them their yacht.', 'Old friends from polo.'],
      ['I know their bins intimately.', 'Who?', 'I came in through the cat flap.']),
    topic('Did you try the shrimp?',
      ['Exquisite. My compliments.', 'I’m saving room for cake.', 'Allergic, sadly.'],
      ['All of it. Tails too.', 'I washed it first.', 'It’s in my pocket.']),
    topic('What did you think of the opera?',
      ['The soprano was superb.', 'A bit long, I felt.', 'I wept at the finale.'],
      ['I screamed along outside.', 'Is it edible?', 'The fat lady bit me.']),
  ],
  museum: [
    topic('Which exhibit is your favourite?',
      ['The Egyptian wing, naturally.', 'I adore the landscapes.', 'The gift shop, frankly.'],
      ['The bin by the café.', 'Whichever fits in my coat.', 'The big one. I knocked it over.']),
    topic('Do you have your ticket stub?',
      ['My assistant has it.', 'I’m a founding donor.', 'Must be in my other coat.'],
      ['I ate it.', 'Tickets are for daytime.', 'I came up the drain.']),
    topic('Remarkable vase, isn’t it? Guess its age.',
      ['Ming dynasty, surely.', 'Old enough to know better.', 'Priceless at any age.'],
      ['Let’s drop it and see.', 'Three. Like me.', 'It smells empty.']),
  ],
  cruise: [
    topic('Are you feeling seasick?',
      ['Sea legs of an admiral.', 'A touch. Fresh air helps.', 'Only after the oysters.'],
      ['My legs are a different person.', 'I already was. In your hat.', 'What’s a sea?']),
    topic('Which cabin are you in?',
      ['A suite on the upper deck.', 'Port side. Lovely view.', 'I forget the number.'],
      ['The lifeboat.', 'The one marked CARGO.', 'All of them, at night.']),
    topic('Have you met the captain?',
      ['A charming man.', 'We played bridge last night.', 'Not yet. I should.'],
      ['I want his hat.', 'He swatted me with a mop.', 'Is he the one with the fish?']),
  ],
  casino: [
    topic('Feeling lucky?',
      ['I always bet on red.', 'Luck is for amateurs.', 'Ask me after midnight.'],
      ['I ate a four-leaf clover.', 'I’ve got aces in my fur.', 'Lucky enough to get in here.']),
    topic('Are you counting cards?',
      ['I can barely count to ten.', 'Perish the thought.', 'Only my blessings.'],
      ['With all sixteen fingers.', 'No, eating them.', 'My left arm is.']),
    topic('What’s your game, high roller?',
      ['Baccarat. Strictly baccarat.', 'A spot of roulette.', 'I just enjoy the drinks.'],
      ['Hide and scavenge.', 'Knocking things off tables.', 'Grand larceny.']),
  ],
};

export const dialogFor = (id) => {
  const [set, i] = String(id).split(':');
  return TOPICS[set]?.[Number(i)] || TOPICS.any[0];
};
// Options 0-2 are the good replies, 3-5 the bad ones.
export const isGood = (option) => option < 3;
export const replyText = (id, option) => {
  const d = dialogFor(id);
  return [...d.good, ...d.bad][option] || '';
};

// A topic and four replies to choose from, one to three of them bad.
export function pickDialog(venueId, random, avoid = '') {
  const all = [...TOPICS.any.map((_, i) => `any:${i}`), ...(TOPICS[venueId] || []).map((_, i) => `${venueId}:${i}`)];
  // Lean towards talk about wherever we are.
  const local = all.filter((id) => !id.startsWith('any:') && id !== avoid);
  const id = local.length && random() < 0.5 ? random.pick(local) : random.pick(all.filter((q) => q !== avoid));
  const bad = 1 + random.int(3);
  const good = random.shuffle([0, 1, 2]).slice(0, 4 - bad);
  const options = random.shuffle([...good, ...random.shuffle([3, 4, 5]).slice(0, bad)]);
  return { id, options };
}

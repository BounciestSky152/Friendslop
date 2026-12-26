// The end-of-night report and the four counters in the clubhouse. Player-supplied
// strings only ever go in through textContent.
import { UPGRADES, GADGETS, HATS, COATS, FLAIR, POCKETS, priceOf, fundsFor, newProfile } from './progress.js';
import { QUESTS, QUEST_SLOTS } from './quests.js';
import { isTouch } from './device.js';

const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
const el = (tag, className, text) => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
};
const button = (className, text, onclick) => {
  const b = el('button', className, text);
  b.type = 'button';
  b.onclick = onclick;
  return b;
};
const COUNTERS = { bench: 'The Bench', market: 'Black Market', wardrobe: 'Dress-Up', quests: 'The Quest Raccoon' };

export class Shop {
  constructor(root, actions) {
    this.root = root;
    this.actions = actions; // { buy, equip, next, close }
    this.tab = 'bench';
    this.result = null;
    this.campaign = null;
    this.me = newProfile();
    this.isHost = false;
  }

  get isOpen() {
    return !this.root.hidden;
  }

  // result: the night's results; otherwise `tab` says which counter.
  open({ result = null, tab = 'bench', campaign, me, isHost }) {
    Object.assign(this, { result, campaign, me, isHost });
    this.tab = result ? 'report' : tab;
    this.root.hidden = false;
    this.root.scrollTop = 0;
    clearInterval(this.clock);
    this.until = result?.auto ? Date.now() + result.auto * 1000 : 0;
    if (this.until) this.clock = setInterval(() => this.countdown(), 500);
    this.render();
  }

  update(campaign, me) {
    this.campaign = campaign;
    this.me = me;
    if (this.isOpen && !this.result) this.render();
  }

  close() {
    clearInterval(this.clock);
    this.until = 0;
    this.root.hidden = true;
    this.result = null;
  }

  countdown() {
    const label = this.root.querySelector('#countdown');
    const left = Math.max(0, Math.ceil((this.until - Date.now()) / 1000));
    if (label) label.textContent = `Back to the clubhouse by itself in ${left}s`;
  }

  render() {
    const scroll = this.root.scrollTop;
    const card = el('div', 'card shop');
    if (this.result) card.append(this.report());
    else {
      const bank = el('div', 'bank');
      bank.append(el('span', '', 'Crew stash'), el('b', '', `$${this.campaign.bank}`));
      // You only get to browse the counter you walked up to.
      card.append(el('h2', '', COUNTERS[this.tab]), bank, this[this.tab]());
    }
    card.append(this.footer());
    this.root.replaceChildren(card);
    this.root.scrollTop = scroll;
    if (this.until) this.countdown();
  }

  report() {
    const r = this.result;
    const box = el('div', 'pane');
    const headline = r.met
      ? r.busted ? 'MESSY, BUT PAID' : 'WHAT A NORMAL GUY'
      : r.reason === 'caught' ? 'THE WHOLE CREW GOT CRATED' : 'THE RACCOON UNION IS DISAPPOINTED';
    box.append(el('h2', r.met ? 'win' : 'lose', headline));
    box.append(el('p', 'big', `$${r.haul} of $${r.quota}`));
    box.append(el('p', 'banked', `+$${r.banked} to the stash${r.met ? '' : ' (short of quota)'}`));
    const levels = el('div', 'chips levels');
    for (const p of r.levels) levels.append(el('span', p.up ? 'up' : '', `${p.name} · Lv ${p.level}${p.up ? ' ⬆' : ''}`));
    box.append(levels);
    const rows = el('ul', 'sums');
    rows.append(
      el('li', '', `In the coat: $${r.coatLoot}${r.coatLoot < r.stash ? ` (of $${r.stash}, the rest was left behind)` : ''}`),
      el('li', '', `Eaten: $${r.eaten}`),
      el('li', '', `Objectives and party games: $${r.bonus}`),
    );
    if (r.pounded.length) rows.append(el('li', 'pound', `Taken to the pound: ${r.pounded.join(', ')} (bail −$${r.bail})`));
    box.append(rows);
    const tasks = el('ul', 'tasklist');
    for (const t of r.tasks) tasks.append(el('li', t.done ? 'done' : 'missed', t.text));
    box.append(tasks);
    if (r.quests.length) {
      box.append(el('h3', '', 'Quests'));
      const list = el('ul', 'tasklist');
      for (const q of r.quests) {
        const row = el('li', q.done ? 'done' : 'missed');
        const who = el('b', 'name', `${q.name}: `);
        who.style.color = hex(q.color);
        row.append(who, document.createTextNode(`${q.text}${q.done ? ` (+${q.points} points)` : ''}`));
        list.append(row);
      }
      box.append(list);
    }
    if (r.awards.length) {
      const awards = el('div', 'awards');
      for (const a of r.awards) {
        const row = el('div');
        const who = el('b', '', a.name);
        who.style.color = hex(a.color);
        row.append(el('span', '', a.title), who, el('small', '', a.detail));
        awards.append(row);
      }
      box.append(awards);
    }
    return box;
  }

  // One thing for sale.
  ware(kind, id, name, desc, extra, soldOut) {
    const price = priceOf(this.campaign, kind, id, this.me);
    const row = el('div', 'ware');
    const info = el('div');
    info.append(el('b', '', name), el('small', '', desc));
    let action;
    if (price === null) {
      action = el('span', soldOut === 'NO ROOM' ? 'owned full' : 'owned', soldOut);
    } else {
      action = button('', `$${price}`, () => this.actions.buy(kind, id));
      action.disabled = price > fundsFor(this.campaign, kind, this.me);
      action.id = `buy-${kind}-${id}`;
    }
    row.append(info, ...(extra ? [extra] : []), action);
    return row;
  }

  bench() {
    const c = this.campaign;
    const box = el('div', 'pane wares');
    box.append(el('p', 'dim', 'On the bench tonight. Fresh picks after every job; upgrades last as long as this lobby.'));
    const level = (id) => {
      const n = c.upgrades[id] || 0;
      return el('span', 'pips', '●'.repeat(n) + '○'.repeat(UPGRADES[id].costs.length - n));
    };
    for (const id of c.offers) {
      const u = UPGRADES[id];
      box.append(this.ware('upgrade', id, u.name, u.desc, level(id), c.taken.includes(id) ? 'BOUGHT' : 'MAXED'));
    }
    if (!c.offers.length) box.append(el('p', '', 'You own everything. Show-off.'));
    const owned = Object.keys(c.upgrades);
    if (owned.length) {
      box.append(el('h3', '', 'The crew already has'));
      const list = el('div', 'chips');
      for (const id of owned) list.append(el('span', '', `${UPGRADES[id].name} ${'●'.repeat(c.upgrades[id])}`));
      box.append(list);
    }
    return box;
  }

  market() {
    const box = el('div', 'pane wares');
    box.append(el('p', 'dim', `Carry up to ${POCKETS} items at a time, in any mix. One use each. ${isTouch ? 'Tap the item button to use one' : 'Z uses one, X switches'}.`));
    box.append(el('h3', '', `Your pockets: ${this.me.pockets.length} of ${POCKETS}`));
    const pockets = el('div', 'chips pockets');
    for (let i = 0; i < POCKETS; i++) pockets.append(el('span', this.me.pockets[i] ? '' : 'empty', GADGETS[this.me.pockets[i]]?.name || 'empty pocket'));
    box.append(pockets);
    for (const [id, g] of Object.entries(GADGETS)) {
      const have = this.me.pockets.filter((q) => q === id).length;
      box.append(this.ware('gadget', id, g.name, g.desc, el('span', 'pips', `×${have}`), 'NO ROOM'));
    }
    return box;
  }

  // A grid of things to own and wear.
  rack(kind, title, catalog, { owned, worn, money, price }) {
    const box = el('div');
    box.append(el('h3', '', title));
    const grid = el('div', 'grid');
    for (const [id, item] of Object.entries(catalog)) {
      const have = owned.includes(id);
      const on = worn === id;
      const b = button(on ? 'on' : '', '', () => (have ? this.actions.equip(kind, on && kind === 'flair' ? '' : id) : this.actions.buy(kind, id)));
      b.id = `buy-${kind}-${id}`;
      b.disabled = !have && item.cost > money;
      if (item.color !== undefined) {
        const swatch = el('i');
        swatch.style.background = hex(item.color);
        b.append(swatch);
      }
      b.append(el('b', '', item.name), el('small', '', on ? 'wearing' : have ? 'wear' : price(item.cost)));
      grid.append(b);
    }
    box.append(grid);
    return box;
  }

  wardrobe() {
    const c = this.campaign;
    const box = el('div', 'pane');
    box.append(el('p', 'dim', 'What the guy wears. Paid for by the whole crew.'));
    box.append(this.rack('hat', 'Hats', HATS, { owned: c.hats, worn: c.hat, money: c.bank, price: (n) => `$${n}` }));
    box.append(this.rack('coat', 'Coats', COATS, { owned: c.coats, worn: c.coat, money: c.bank, price: (n) => `$${n}` }));
    return box;
  }

  quests() {
    const c = this.campaign;
    const me = this.me;
    const box = el('div', 'pane wares');
    box.append(el('p', 'dim', `Pay up front, pull it off tonight or lose it. You can hold ${QUEST_SLOTS}.`));
    for (const id of c.quests) {
      const q = QUESTS[id];
      const held = me.quests.some((x) => x.id === id);
      box.append(this.ware('quest', id, q.text, `Worth ${q.points} points`, null, held ? 'TAKEN' : 'FULL'));
    }
    const points = el('div', 'bank');
    points.append(el('span', '', 'Your quest points'), el('b', '', String(me.points)));
    box.append(points);
    box.append(this.rack('flair', 'Dress your own raccoon', FLAIR, { owned: me.flair, worn: me.worn, money: me.points, price: (n) => `${n} points` }));
    return box;
  }

  footer() {
    const foot = el('div', 'foot');
    if (this.until) {
      const label = el('p', 'dim');
      label.id = 'countdown';
      foot.append(label);
    }
    if (!this.result) {
      const back = button('primary', 'Back to the yard', () => this.actions.close());
      back.id = 'close';
      foot.append(back);
    } else if (this.isHost) {
      const go = button('primary', 'Back to the clubhouse', () => this.actions.next());
      go.id = 'next';
      foot.append(go);
    } else {
      foot.append(el('p', 'dim', 'Waiting for the host to head back to the clubhouse…'));
    }
    return foot;
  }
}

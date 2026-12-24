// The end-of-night report and the Raccoon Black Market. Player-supplied strings
// only ever go in through textContent.
import { UPGRADES, GADGETS, HATS, COATS, priceOf } from './progress.js';
import { VENUES, venueById } from './venues/index.js';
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

export class Shop {
  constructor(root, actions) {
    this.root = root;
    this.actions = actions; // { buy, equip, next, venue, close }
    this.tab = 'report';
    this.result = null;
    this.campaign = null;
    this.isHost = false;
    this.venue = 'mansion';
  }

  get isOpen() {
    return !this.root.hidden;
  }

  // result: the night's results, or null when browsing from the alley.
  open({ result = null, campaign, isHost }) {
    Object.assign(this, { result, campaign, isHost });
    this.tab = result ? 'report' : 'upgrades';
    this.venue = campaign.venue;
    this.root.hidden = false;
    clearInterval(this.clock);
    this.until = result?.auto ? Date.now() + result.auto * 1000 : 0;
    if (this.until) this.clock = setInterval(() => this.countdown(), 500);
    this.render();
  }

  update(campaign) {
    this.campaign = campaign;
    if (this.result) this.result.campaign = campaign;
    if (this.isOpen) this.render();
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
    if (label) label.textContent = `Next night starts by itself in ${left}s`;
  }

  render() {
    const scroll = this.root.scrollTop;
    const card = el('div', 'card shop');
    const tabs = el('div', 'tabs');
    for (const [id, name] of [['report', 'Report'], ['upgrades', 'Upgrades'], ['gadgets', 'Gadgets'], ['wardrobe', 'Wardrobe']]) {
      if (id === 'report' && !this.result) continue;
      const b = button(this.tab === id ? 'on' : '', name, () => { this.tab = id; this.render(); });
      b.id = `tab-${id}`;
      tabs.append(b);
    }
    const bank = el('div', 'bank');
    bank.append(el('span', '', 'Crew stash'), el('b', '', `$${this.campaign.bank}`));
    card.append(bank, tabs, this[this.tab](), this.footer());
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
    box.append(el('p', 'banked', `+$${r.banked} to the stash${r.met ? '' : ' (half pay)'}`));
    const rows = el('ul', 'sums');
    rows.append(
      el('li', '', `In the coat: $${r.coatLoot}${r.coatLoot < r.stash ? ` (of $${r.stash}, the rest was left behind)` : ''}`),
      el('li', '', `Eaten: $${r.eaten}`),
      el('li', '', `Objectives and party games: $${r.bonus}`),
    );
    box.append(rows);
    const tasks = el('ul', 'tasklist');
    for (const t of r.tasks) tasks.append(el('li', t.done ? 'done' : 'missed', t.text));
    box.append(tasks);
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
  ware(kind, id, name, desc, extra) {
    const c = this.campaign;
    const price = priceOf(c, kind, id);
    const row = el('div', 'ware');
    const info = el('div');
    info.append(el('b', '', name), el('small', '', desc));
    let action;
    if (price === null) {
      action = el('span', 'owned', kind === 'upgrade' ? 'MAXED' : 'FULL');
    } else {
      action = button('', `$${price}`, () => this.actions.buy(kind, id));
      action.disabled = price > c.bank;
      action.id = `buy-${kind}-${id}`;
    }
    row.append(info, ...(extra ? [extra] : []), action);
    return row;
  }

  upgrades() {
    const box = el('div', 'pane wares');
    for (const [id, u] of Object.entries(UPGRADES)) {
      const level = this.campaign.upgrades[id] || 0;
      const pips = el('span', 'pips', '●'.repeat(level) + '○'.repeat(u.costs.length - level));
      box.append(this.ware('upgrade', id, u.name, u.desc, pips));
    }
    return box;
  }

  gadgets() {
    const box = el('div', 'pane wares');
    box.append(el('p', 'dim', `Used during the party: ${isTouch ? 'tap the gadget button, Swap to switch' : 'Z to use, X to switch'}.`));
    for (const [id, g] of Object.entries(GADGETS)) {
      box.append(this.ware('gadget', id, g.name, g.desc, el('span', 'pips', `×${this.campaign.gadgets[id] || 0}`)));
    }
    return box;
  }

  wardrobe() {
    const c = this.campaign;
    const box = el('div', 'pane');
    for (const [kind, title, catalog] of [['hat', 'Hats', HATS], ['coat', 'Coats', COATS]]) {
      box.append(el('h3', '', title));
      const grid = el('div', 'grid');
      for (const [id, item] of Object.entries(catalog)) {
        const owned = c[`${kind}s`].includes(id);
        const worn = c[kind] === id;
        const b = button(worn ? 'on' : '', '', () => (owned ? this.actions.equip(kind, id) : this.actions.buy(kind, id)));
        b.id = `buy-${kind}-${id}`;
        b.disabled = !owned && item.cost > c.bank;
        if (kind === 'coat') {
          const swatch = el('i');
          swatch.style.background = hex(item.color);
          b.append(swatch);
        }
        b.append(el('b', '', item.name), el('small', '', worn ? 'wearing' : owned ? 'wear' : `$${item.cost}`));
        grid.append(b);
      }
      box.append(grid);
    }
    return box;
  }

  footer() {
    const foot = el('div', 'foot');
    if (this.until) {
      const label = el('p', 'dim');
      label.id = 'countdown';
      foot.append(label);
    }
    if (!this.isHost) {
      foot.append(el('p', 'dim', this.result ? 'Waiting for the host to pick the next gig…' : `Tonight: ${venueById(this.campaign.venue).name}`));
      if (!this.result) foot.append(button('primary', 'Back to the alley', () => this.actions.close()));
      return foot;
    }
    const gigs = el('div', 'gigs');
    for (const v of VENUES) {
      const b = button(this.venue === v.id ? 'on' : '', '', () => { this.venue = v.id; this.render(); });
      b.id = `gig-${v.id}`;
      b.append(el('b', '', v.name), el('small', '', v.blurb));
      gigs.append(b);
    }
    foot.append(el('h3', '', 'Next gig'), gigs);
    const night = this.campaign.night;
    const go = this.result
      ? button('primary', this.result.met ? `Crash night ${night}` : `Try night ${night} again`, () => this.actions.next(this.venue))
      : button('primary', this.venue === this.campaign.venue ? 'Back to the alley' : 'Go there now', () => this.actions.venue(this.venue));
    go.id = 'next';
    foot.append(go);
    return foot;
  }
}

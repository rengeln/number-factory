// The buttons, menus and messages around the factory floor.
import { ACHIEVEMENTS, Achievement, Facts, PAGES, Page } from './achievements';
import {
  BASICS, Basic, Piece, FOR_SALE, Group, NODES, SPECIALS, Special, THINGS, TRACK, UPGRADES, UpgradeDef, Win, aboutOf, awayShare, primeBlock, rangeText, exact, wrongText, RULES, winIds, hasLevel, isBasic, isSpecial, labelOf, levelOf, placeOf, plantNeed, powerOf, packOf, upgradeAbout,
} from './defs';
import { GOAL, eraOf, goalAfter } from './eras';
import { Game, GNode, Prize } from './game';
import { add, cmp, Num, commas, digits, fmt, gte, isBig, milestone, short, sub } from './num';
import { Log, PLAYTEST_EMAIL, mailLink } from './log';
import { fromText, toText } from './save';
import { loadProgress, readProgress, setMode, storeProgress, writeProgress } from './puzzle';
import { sound } from './sound';
import { CALM, Tags, View } from './view';

/** Which numbers show between pieces, remembered on this device. */
const TAG_KEY = 'number-factory.tags';
const TAGS: Record<Tags, { next: Tags; word: string; says: string }> = {
  some: { next: 'all', word: 'Used', says: 'Showing only the numbers that get used' },
  all: { next: 'none', word: 'All', says: 'Showing every number' },
  none: { next: 'some', word: 'None', says: 'Numbers are hidden. Tap a piece to see its own' },
};

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; if (text) put(e, text); return e;
}
const written = new WeakMap<HTMLElement, string>();
/** Set an element's words. ★ (value), ⚡ (power), ⏱ (a pulse) and ◉ (a coin) become drawn icons. */
export function put(e: HTMLElement, t: string) {
  if (written.get(e) === t) return;
  written.set(e, t);
  e.replaceChildren(...t.split(/([★⚡⏱◉])/).filter(Boolean).map(bit => {
    const cls = { '★': 'star', '⚡': 'bolt', '⏱': 'watch', '◉': 'coin' }[bit];
    if (!cls) return bit;
    const i = document.createElement('i'); i.className = cls;
    if (cls === 'watch' || cls === 'coin') { i.role = 'img'; i.ariaLabel = cls === 'coin' ? 'coins' : 'pulse'; } else i.ariaHidden = 'true';
    return i;
  }));
}
/** How long to leave a message up, in milliseconds: long enough for somebody who is still learning to read. */
const readFor = (text: string) => Math.max(3000, Math.min(8000, 1000 + 450 * text.split(' ').length));
/** Restart a one-off CSS animation. */
export function play(e: Element, cls: string) { e.classList.remove(cls); void (e as HTMLElement).offsetWidth; e.classList.add(cls); }
/** Stars burst out of something on the page. */
export function burst(from: Element, n = 14, reach = 130) {
  if (CALM) return;
  const r = from.getBoundingClientRect(), home = from.closest('dialog') ?? document.body;
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i'), a = (i / n) * Math.PI * 2 + Math.random() * 0.5, d = reach * (0.5 + Math.random() * 0.6);
    s.className = 'star spark'; s.style.left = `${r.left + r.width / 2}px`; s.style.top = `${r.top + r.height / 2}px`;
    home.append(s);
    s.animate([{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) scale(1.3) rotate(${200 - Math.random() * 400}deg)`, opacity: 1, offset: 0.7 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d + 40}px)) scale(0)`, opacity: 0 }],
      { duration: 600 + Math.random() * 350, easing: 'cubic-bezier(.1,.8,.4,1)' }).onfinish = () => s.remove();
  }
}
const CHEST = '<svg viewBox="-56 -48 112 96" width="190" aria-hidden="true"><g stroke="#26314a" stroke-width="5" stroke-linejoin="round"><rect x="-46" y="-6" width="92" height="44" rx="8" fill="#a8562a"/><path class="lid" d="M-46-6v-10q0-22 22-22h48q22 0 22 22v10z" fill="#c8743c"/><rect x="-11" y="-14" width="22" height="24" rx="5" fill="#ffd23d"/></g></svg>';

/** Pages that fill the screen. Only one is open at a time. */
const SHEETS = ['tree', 'awards', 'shop', 'things', 'puzzles'] as const;
type Sheet = (typeof SHEETS)[number];
export const openSheet = () => SHEETS.find(p => !$(p).hidden);
export const turnTo = (page?: Sheet) => { for (const p of SHEETS) $(p).hidden = p !== page; };
/** Where to look for an object. */
const WHERE = { shop: '🛒 In the Shop', box: '🔓 In a puzzle box', chest: '🧰 In a treasure chest', secret: '🤫 A secret! Try things with Entanglers' };
/** The colour of what an object changes. */
const tint = (u: UpgradeDef) => (u.group === 'factory' ? NODES.exit : u.group === 'power' ? NODES.plant : NODES[u.group]);

/** Phones have no room for long number names. The same test as in style.css. */
export const SMALL = matchMedia('(max-width: 640px), (max-height: 480px)');
/** "a Mirror", or "2 Entanglers" for pieces that come in pairs. */
const some = (t: Special) => (packOf(t) > 1 ? `${packOf(t)} ${NODES[t].name}s` : `a ${NODES[t].name}`);
const brief = (n: Num) => (SMALL.matches ? short(n) : fmt(n));

/** Says which piece it is for, since many pieces have a "Level up". An object's own name is enough. */
const fullName = (u: UpgradeDef) => (!u.boxed && isBasic(u.group as Basic) && !u.name.includes(NODES[u.group as Basic].name) ? `${NODES[u.group as Basic].name}: ${u.name}` : u.name);

export class UI {
  view!: View;
  protected cards = new Map<Piece, { root: HTMLElement; price: HTMLElement; chip: HTMLElement }>();
  protected ups = new Map<string, { root: HTMLElement; name: HTMLElement; about: HTMLElement; cost: HTMLElement; wish: HTMLElement; ico: HTMLElement }>();
  protected heads = new Map<Group, HTMLElement>();
  /** What there is to spend, shown on the Upgrades page. */
  protected purse = el('div', 'purse');
  /** Wished upgrades already offered, so "Not yet" is respected until the chance comes round again. */
  protected asked = new Set<string>();
  protected groups = new Map<Group, HTMLElement>();
  protected lastMilestone: string;
  /** How many wins were already noticed, and ones waiting for a quiet moment. */
  protected known: number;
  protected won: Win[] = [];
  /** Upgrades already seen to be on sale, and ones waiting to be shown. These are not won: enough stars have been earned. */
  protected seen: Set<string>;
  protected fresh: UpgradeDef[] = [];
  /** Prizes from opened boxes, not shown yet. */
  protected prizes: Prize[] = [];
  /** Achievements already noticed, and medals waiting to be shown. */
  protected had: Set<string>;
  protected medals: Achievement[] = [];
  protected lull = 0;
  protected rows = new Map<string, { root: HTMLElement; fill: HTMLElement; far: HTMLElement }>();
  protected tallies = new Map<Page, HTMLElement>();
  /** What the Shop sells: special pieces and objects, by id. */
  protected wares = new Map<string, { root: HTMLElement; about: HTMLElement; have: HTMLElement; buy: HTMLElement; piece?: HTMLCanvasElement }>();
  protected finds = new Map<string, { root: HTMLElement; ico: HTMLElement; name: HTMLElement; about: HTMLElement; have: HTMLElement }>();
  protected kept = new Map<Special, { root: HTMLElement; piece: HTMLCanvasElement; about: HTMLElement; have: HTMLElement }>();
  /** Things in the Collection when it was last open. */
  protected admired: number;
  protected quiet = 0;
  protected lastGain: Num;
  protected era: number;
  /** The total on screen, rolling towards the real one. */
  protected shown: Num;
  protected nudge = 0;

  constructor(protected game: Game, protected log: Log, protected replace: (g: Game | null) => void) {
    this.lastMilestone = milestone(game.best);
    this.era = eraOf(game.best);
    this.known = game.won;
    this.had = new Set(game.got);
    this.seen = new Set(UPGRADES.filter(u => u.after && game.onSale(u)).map(u => u.id));
    this.admired = this.owned();
    this.lastGain = game.gain;
    this.shown = game.total;
    this.buildShelf();
    this.buildTree();
    this.buildAwards();
    this.buildShop();
    this.buildThings();
    this.buildTools();
    $('treeBtn').onclick = () => this.openTree();
    $('awardBtn').onclick = () => this.openPage('awards');
    $('shopBtn').onclick = () => this.openPage('shop');
    $('thingsBtn').onclick = () => this.openPage('things');
    $('tagBtn').onclick = () => { this.setTags(TAGS[this.view.tags].next); this.toast(TAGS[this.view.tags].says + (this.view.tags !== 'none' && this.view.far ? '. Zoom in to see them' : '')); };
    $('modeBtn').onclick = () => { setMode(true); location.reload(); }; // the factory is saved as the page closes
    $('menuBtn').onclick = () => this.menu();
    $('total').onclick = () => this.digits();
    $('soundBtn').onclick = () => { const on = !(sound.music || sound.effects); sound.set('music', on); sound.set('effects', on); this.speaker(); };
    this.speaker();
    // The panel, shelf and tree make their own sounds.
    document.addEventListener('click', e => {
      const b = (e.target as Element).closest('button');
      if (this.view.placing && !(e.target as Element).closest('#shelf, #floor')) { this.view.cancel(); this.tick(); } // any other button means "never mind"
      if (b && !b.closest('.up, .ware, #tools, #shelf, .chestBtn')) sound.play('tap');
    });
  }
  /** Call once the view is there. */
  start() { const t = localStorage.getItem(TAG_KEY) as Tags; this.setTags(t in TAGS ? t : 'some'); }
  protected setTags(t: Tags) {
    this.view.tags = t;
    localStorage.setItem(TAG_KEY, t);
    const b = $('tagBtn');
    put(b.children[0] as HTMLElement, '12'); put(b.children[1] as HTMLElement, TAGS[t].word);
    b.className = `big ${t}`; b.setAttribute('aria-label', `Numbers between pieces: ${TAGS[t].word}`);
  }
  protected speaker() { put($('soundBtn'), sound.music || sound.effects ? '🔊' : '🔇'); }

  /** Say no, with a buzz. */
  nope = (text: string, shake?: Element) => { this.toast(text); sound.play('no'); if (shake) play(shake, 'nope'); };

  /** Every drawn frame: roll the total towards its real value. */
  frame(dt: number) {
    const now = this.game.total, was = this.shown;
    if (now !== was) {
      if (isBig(now) || isBig(was)) this.shown = now;
      else {
        const gap = now - was, part = (gap * BigInt(Math.max(1, Math.round((1 - Math.exp(-dt * 9)) * 1000)))) / 1000n;
        this.shown = part === 0n ? (gap > -3n && gap < 3n ? now : was + (gap > 0n ? 1n : -1n)) : was + part;
      }
    }
    const total = fmt(this.shown);
    put($('total'), `★${total.length > 9 ? brief(this.shown) : total}`);
    this.follow();
  }
  /** What each pulse makes, as big and lively as the total. */
  protected score() {
    const g = this.game, now = g.running ? g.gain : 0n, change = cmp(now, this.lastGain);
    put($('gain'), g.running ? `+${brief(now)} ★` : 'Stopped!');
    $('next').classList.toggle('long', $('goal').textContent!.length > 12);
    $('rate').classList.toggle('off', !g.running); $('rate').classList.toggle('long', brief(now).length > 3);
    if (change) play($('rate'), change > 0 ? 'up1' : 'down1');
    this.lastGain = now;
    const { next } = goalAfter(g), prize = $('prize');
    const d = next?.piece && NODES[next.piece], sale = next?.upgrade;
    prize.className = d ? 'chip' : '';
    if (d) { prize.style.setProperty('--c', d.color); prize.style.setProperty('--d', d.dark); }
    put(prize, d ? labelOf(next!.piece!, g.up) : sale ? '🔧' : !next ? '🏆' : cmp(next.at, GOAL) === 0 ? '🏆' : '🌈');
    put($('goal'), !next ? 'Googolplex champion!' : `${SMALL.matches ? '' : d ? 'New piece ' : sale ? 'New upgrade ' : cmp(next.at, GOAL) === 0 ? 'Beat the game ' : 'New colors '}at ${brief(next.at)} ★/⏱`);
  }
  /** A flying star landed on the total. */
  bank() { play($('total'), 'bump'); }

  toast = (text: string, party = false, time = party ? 5000 : readFor(text)) => {
    const t = el('div', party ? 'toast party' : 'toast', text);
    if (!party) $('toasts').querySelectorAll('.toast:not(.party)').forEach(x => x.remove());
    $('toasts').append(t);
    setTimeout(() => t.remove(), time);
  };

  place = (type: Piece, cx: number, cy: number) => {
    const g = this.game;
    if (!g.hasLand(cx, cy)) return this.nope(g.noLand);
    if (g.nodeAt(cx, cy)) return this.nope('That spot is full');
    const made = g.build(type, cx, cy);
    if (!made) return void this.lacks(type);
    this.view.placing = null;
    this.view.thump(made.id, 'place', made.spent || undefined);
    this.view.sel = { kind: 'node', id: made.id };
    this.tick();
  };

  /** Says why a piece can't be put down, if it can't. */
  protected lacks(type: Piece): boolean {
    const g = this.game;
    if (isSpecial(type)) {
      if (g.spare(type) > 0) return false;
      this.nope(`Every ${NODES[type].name} is already on the floor`, this.cards.get(type)!.root);
      return true;
    }
    if (gte(g.total, g.priceOf(type))) return false;
    this.nope(`You need ${fmt(sub(g.priceOf(type), g.total))} ★ more`, this.cards.get(type)!.root);
    return true;
  }

  protected buildShelf() {
    for (const type of [...BASICS, ...SPECIALS]) {
      const d = NODES[type], root = el('button', isSpecial(type) ? 'card special' : 'card'), chip = el('div', 'chip', labelOf(type, this.game.up)), price = el('small');
      chip.style.setProperty('--c', d.color); chip.style.setProperty('--d', d.dark);
      root.setAttribute('aria-label', d.name);
      root.append(chip, price);
      let from: { x: number; y: number } | null = null, dragging = false;
      const drop = () => { from = null; dragging = false; };
      root.onpointerdown = e => { if (e.button) return; this.dropDrag = drop; from = { x: e.clientX, y: e.clientY }; dragging = false; if (e.isTrusted) root.setPointerCapture(e.pointerId); };
      root.onpointermove = e => {
        if (!from) return;
        if (!dragging && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 14) {
          if (this.lacks(type)) { from = null; return; }
          dragging = true; this.view.placing = type; this.view.select(null);
        }
        if (dragging) this.view.ghost = { x: e.clientX, y: e.clientY };
      };
      root.onpointercancel = () => { if (dragging) this.view.placing = null; from = null; dragging = false; this.view.ghost = null; };
      root.onpointerup = e => {
        if (!from) return;
        from = null; this.view.ghost = null;
        if (dragging) {
          dragging = false;
          const over = document.elementFromPoint(e.clientX, e.clientY);
          const c = this.view.cellUnder({ x: e.clientX, y: e.clientY });
          if (over?.id === 'floor') this.place(type, c.cx, c.cy);
          this.view.placing = null;
        } else if (this.view.placing === type) this.view.placing = null;
        else if (!this.lacks(type)) { this.view.placing = type; this.view.select(null); }
      };
      $('shelf').append(root);
      this.cards.set(type, { root, price, chip });
    }
  }

  protected buildTree() {
    const tree = $('tree'), top = el('div', 'top'), close = el('button', 'close', '✕');
    close.setAttribute('aria-label', 'Close upgrades');
    close.onclick = () => { tree.hidden = true; };
    top.append(el('h2', '', '🔧 Upgrades'), this.purse, close);
    tree.replaceChildren(top);
    for (const group of (['factory', ...BASICS] as Group[]).filter(x => FOR_SALE.some(u => u.group === x))) {
      const box = el('section', 'group'), d = isBasic(group as Basic) ? NODES[group as Basic] : null;
      const head = el('h3', '', d ? d.name : 'Whole factory'), grid = el('div', 'grid');
      box.style.setProperty('--c', d ? d.color : '#33405c'); if (d) box.style.setProperty('--d', d.dark);
      box.append(head, grid);
      for (const u of FOR_SALE.filter(x => x.group === group)) {
        const root = el('div', 'up'), ico = el('div', 'ico', u.icon), buy = el('button', 'get'), mid = el('div'), name = el('b'), about = el('span'), cost = el('div', 'cost'), wish = el('button', 'wish');
        mid.append(name, about);
        buy.append(ico, mid, cost);
        root.append(buy, wish);
        buy.onclick = () => {
          const g = this.game, lv = g.up(u.id);
          if (lv >= u.max) return;
          if (this.buy(u)) { burst(cost); play(root, 'bought'); return; }
          this.nope(g.canSeeUpgrade(u.id) ? `You need ${fmt(sub(u.price(lv), g.total))} ★ more` : this.needs(u), root);
          if (!g.wish.has(u.id)) play(wish, 'bump');
        };
        wish.onclick = () => {
          const { wish: list } = this.game;
          if (list.delete(u.id)) sound.play('tap');
          else { list.add(u.id); this.asked.delete(u.id); sound.play('pick'); burst(wish, 8, 70); this.toast(`I'll tell you when you can get it!`); }
          this.tick();
        };
        grid.append(root);
        this.ups.set(u.id, { root, name, about, cost, wish, ico });
      }
      tree.append(box);
      this.groups.set(group, box);
      this.heads.set(group, head);
    }
  }

  protected buy(u: UpgradeDef): boolean {
    if (!this.game.buyUpgrade(u.id)) return false;
    this.toast(`${fullName(u)}!`, false, 1500); // the button says it too, and the next price is underneath
    sound.play('upgrade');
    this.cheer(u);
    this.tick();
    return true;
  }
  /** Everything an upgrade changes hops. */
  protected cheer(u: UpgradeDef) {
    this.view.cheer((n: GNode) => (u.group === 'factory' ? !this.game.isFixed(n.id) : u.group === 'power' ? n.type === 'plant' : n.type === u.group || (n.type === 'box' && isBasic(u.group as Basic)))); // a box's number can change too
  }

  // ---- Achievements and the Shop ----
  protected openPage(id: Sheet) {
    turnTo(id);
    $(id).scrollTop = 0; this.view.cancel(); this.view.select(null); this.tick();
  }
  /** The bar along the top of a full-screen page: its name, what there is to spend, and a way out. */
  protected top(page: string, title: string, purse: HTMLElement) {
    const top = el('div', 'top'), close = el('button', 'close', '✕');
    close.setAttribute('aria-label', 'Close');
    close.onclick = () => { $(page).hidden = true; };
    top.append(el('h2', '', title), purse, close);
    return top;
  }
  protected medalCount = el('div', 'purse');
  protected coinCount = el('div', 'purse');
  protected buildAwards() {
    const page = $('awards');
    page.replaceChildren(this.top('awards', '🏆 Awards', this.medalCount));
    for (const [id, p] of Object.entries(PAGES) as [Page, (typeof PAGES)[Page]][]) {
      const box = el('section', 'group'), head = el('h3', '', p.name), grid = el('div', 'grid');
      box.style.setProperty('--c', p.color);
      for (const a of ACHIEVEMENTS.filter(x => x.page === id)) {
        const root = el('div', 'award'), mid = el('div'), bar = el('div', 'bar'), fill = el('i'), far = el('small');
        mid.append(el('b', '', a.name), el('span', '', a.about));
        if (a.to && a.to > 1) { bar.append(fill); mid.append(bar, far); }
        root.append(el('div', 'ico', a.icon), mid, el('div', 'pay', `${a.coins} ◉`));
        grid.append(root);
        this.rows.set(a.id, { root, fill, far });
      }
      box.append(head, grid); page.append(box);
      this.tallies.set(id, head);
    }
  }
  protected buildShop() {
    const page = $('shop');
    page.replaceChildren(this.top('shop', '🛒 Shop', this.coinCount), el('p', 'more', 'Awards, treasure chests and puzzle boxes give you coins to spend here!'));
    const list = (name: string, color: string, ids: string[]) => {
      const box = el('section', 'group'), grid = el('div', 'grid');
      box.style.setProperty('--c', color);
      box.append(el('h3', '', name), grid); page.append(box);
      for (const id of ids) {
        const u = THINGS.find(x => x.id === id), type = id as Special, name = u ? u.name : NODES[type].name;
        const root = el('div', 'ware'), piece = u ? undefined : el('canvas'), pic = piece ?? this.plate(u!), mid = el('div'), about = el('span', '', u ? upgradeAbout(u, 0, this.game.up) : ''), have = el('small'), buy = el('button', 'buy');
        mid.append(el('b', '', name), about, have);
        root.append(pic, mid, buy);
        buy.onclick = () => {
          const g = this.game, price = g.shopPrice(id);
          if (g.up(id)) return this.nope('You have this one already!', root);
          if (g.coins < price) return this.nope(`You need ${price - g.coins} ◉ more`, root);
          sound.play('tap');
          const d = this.open(el('h2', '', u ? `Buy the ${name}?` : `Buy ${some(type)}?`), el('p', 'digits', `${price} ◉`), el('p', '', `Coins you spend don't come back, but ${u ? 'it is' : packOf(type) > 1 ? 'the pieces are' : 'the piece is'} yours to keep.`),
            this.row(['Buy it!', () => {
              d.close();
              if (!g.shop(id)) return;
              sound.play('treasure'); burst(pic, 24, 190); play(root, 'bought');
              this.toast(u ? `${name}! In your Collection now` : `${name}${packOf(type) > 1 ? 's are' : ' is'} on your shelf!`);
              this.tick();
            }, 'buy yes'], ['Not now', () => d.close()]));
        };
        grid.append(root);
        this.wares.set(id, { root, piece, about, have, buy });
      }
    };
    list('Objects', '#8a2f6b', THINGS.filter(u => u.coins).map(u => u.id));
    list('Special pieces', '#c98a00', SPECIALS);
    page.append(this.unsold);
  }
  /** An object on a coloured plate. */
  protected plate(u: UpgradeDef) { const p = el('div', 'plate', u.icon); p.style.setProperty('--c', tint(u).color); return p; }
  /** Everything found or bought that stays: objects, and special pieces. */
  protected owned() { const g = this.game; return THINGS.reduce((n, u) => n + g.up(u.id), g.found.length + g.bought.length); }
  protected thingCount = el('div', 'purse');
  protected buildThings() {
    const page = $('things');
    page.replaceChildren(this.top('things', '🎒 Collection', this.thingCount));
    const list = (name: string, color: string) => {
      const box = el('section', 'group'), grid = el('div', 'grid');
      box.style.setProperty('--c', color); box.append(el('h3', '', name), grid); page.append(box);
      return grid;
    };
    const objects = list('Objects', '#8a2f6b'), pieces = list('Special pieces', '#c98a00');
    for (const u of THINGS) {
      const root = el('div', 'ware find'), ico = this.plate(u), mid = el('div'), name = el('b'), about = el('span'), have = el('small');
      mid.append(name, about, have); root.append(ico, mid); objects.append(root);
      this.finds.set(u.id, { root, ico, name, about, have });
    }
    for (const type of SPECIALS) {
      const root = el('div', 'ware find'), piece = el('canvas'), mid = el('div'), about = el('span'), have = el('small');
      mid.append(el('b', '', NODES[type].name), about, have); root.append(piece, mid); pieces.append(root);
      this.kept.set(type, { root, piece, about, have });
    }
  }
  protected thingsTick() {
    const g = this.game;
    put(this.thingCount, `${THINGS.filter(u => g.up(u.id)).length} of ${THINGS.length} objects`);
    for (const u of THINGS) {
      const r = this.finds.get(u.id)!, n = g.up(u.id), known = n > 0 || (!!u.coins && g.inShop(u.id)); // the Shop shows what it has anyway
      r.root.classList.toggle('lost', !n);
      put(r.ico, known ? u.icon : '?'); put(r.name, known ? u.name : '???');
      put(r.about, n ? upgradeAbout(u, 0, g.up) : u.coins && !known ? 'It comes to the Shop later' : WHERE[placeOf(u)]);
      put(r.have, n && u.max > 1 ? `You have ${n} of ${u.max}` : '');
    }
    for (const [type, r] of this.kept) {
      const own = g.spare(type) + g.count(type);
      r.root.classList.toggle('lost', !own);
      this.view.preview(r.piece, type);
      put(r.about, own ? `${aboutOf(type, g.up)}${powerOf(type) ? `. Needs ${powerOf(type)} ⚡` : ''}` : 'In a treasure chest');
      put(r.have, own ? `You have ${own}${g.count(type) ? `, ${g.count(type)} on the floor` : ''}` : '');
    }
  }
  /** Notice new medals. They wait for a short lull, so that several earned together share one dialog. */
  protected parade() {
    const g = this.game;
    if (g.got.size > this.had.size) for (const a of ACHIEVEMENTS) if (g.got.has(a.id) && !this.had.has(a.id)) { this.had.add(a.id); this.medals.push(a); this.unseen++; this.lull = performance.now() + 1200; }
    if (!$('awards').hidden) this.medals = [];
  }
  protected medal(pile: Achievement[]) {
    const one = pile.length === 1 ? pile[0] : null, coins = pile.reduce((n, a) => n + a.coins, 0), icon = el('div', 'chip found thing', one ? one.icon : '🏆');
    icon.style.setProperty('--c', '#f2a516'); icon.style.setProperty('--d', '#b87706');
    const list = el('div', 'medals'); for (const a of pile.slice(0, 5)) list.append(el('p', '', `${a.icon} ${a.name}`));
    if (pile.length > 5) list.append(el('p', '', `and ${pile.length - 5} more!`));
    const box = this.open(el('h2', '', one ? `${one.name}${one.name.endsWith('!') ? '' : '!'}` : `${pile.length} awards!`), icon, one ? el('p', '', one.about) : list, el('p', 'keep', `+${coins} ◉ for the Shop`),
      this.row(['Yay!', () => box.close(), 'buy'], ['Show me!', () => { box.close(); this.openPage('awards'); }]));
    this.settle(box);
    sound.play('trick'); burst(icon, 22, 190);
  }
  /** Keep both pages and their buttons up to date. */
  /** Medals earned since the list was last opened. */
  protected unseen = 0;
  protected unsold = el('p', 'more', '🧰 Find a special piece in a treasure chest, and you can buy more of it here!');
  protected awardsTick() {
    const g = this.game, coins = g.coins;
    g.check();
    this.parade();
    const owned = this.owned();
    if (openSheet() === 'things') this.admired = owned;
    $('thingsBtn').hidden = !owned;
    $('thingsCount').hidden = owned <= this.admired; put($('thingsCount'), `${owned - this.admired}`);
    $('awardBtn').hidden = $('shopBtn').hidden = !g.got.size; // nothing to see before the first one
    put($('coinText'), `${coins} ◉`);
    if (!$('awards').hidden) this.unseen = 0;
    $('awardCount').hidden = !this.unseen; put($('awardCount'), `${this.unseen}`);
    $('shopBtn').classList.toggle('ready', [...this.wares.keys()].some(id => g.canShop(id)));
    if (!$('awards').hidden) {
      const facts = new Facts(g);
      put(this.medalCount, `${g.got.size} of ${ACHIEVEMENTS.length} · ${coins} ◉`);
      for (const a of ACHIEVEMENTS) {
        const r = this.rows.get(a.id)!, done = g.got.has(a.id);
        r.root.classList.toggle('done', done);
        if (a.to && a.to > 1) { const n = done ? a.to : Math.max(0, Math.min(a.to, a.count!(facts))); r.fill.style.width = `${(100 * n) / a.to}%`; put(r.far, `${commas(BigInt(n))} of ${commas(BigInt(a.to))}`); }
      }
      for (const [id, head] of this.tallies) { const all = ACHIEVEMENTS.filter(a => a.page === id); put(head, `${PAGES[id].name} · ${all.filter(a => g.got.has(a.id)).length} of ${all.length}`); }
    }
    if (!$('shop').hidden) {
      put(this.coinCount, `${coins} ◉`);
      this.unsold.hidden = SPECIALS.every(t => g.inShop(t));
      this.wares.get(SPECIALS[0])!.root.closest<HTMLElement>('.group')!.hidden = !SPECIALS.some(t => g.inShop(t));
      for (const [id, w] of this.wares) {
        const price = g.shopPrice(id), type = id as Special, done = g.up(id) > 0;
        w.root.hidden = !g.inShop(id);
        if (w.piece) {
          const own = g.spare(type) + g.count(type);
          this.view.preview(w.piece, type);
          put(w.about, `${packOf(type) > 1 ? `You get ${packOf(type)}! ` : ''}${aboutOf(type, g.up)}${powerOf(type) ? `. Needs ${powerOf(type)} ⚡` : ''}`);
          put(w.have, own ? `You have ${own}` : '');
        }
        put(w.buy, done ? '✓ Yours' : `${price} ◉`); w.buy.classList.toggle('poor', !done && coins < price); w.buy.classList.toggle('mine', done);
      }
    }
    if (openSheet() === 'things') this.thingsTick();
  }

  protected openTree() { this.openPage('tree'); }

  /** What an upgrade is waiting for, besides money. */
  protected needs(u: UpgradeDef): string {
    const b = this.game.blocked(u);
    return b && b !== 'box' ? `Get your ${NODES[u.group as Basic].name}s to level ${b.level} first` : '';
  }

  protected wants = (n: GNode) => (n.most !== undefined ? rangeText(n) : n.rule ? RULES[n.rule].about : `exactly ${exact(n.want!)}`);
  /** Tapping a building says what it wants. */
  inspect = (n: GNode) => {
    const g = this.game;
    sound.play('tap');
    if (n.type === 'exit') return this.toast(aboutOf('exit', g.up));
    if (n.type === 'box') {
      const stuck = n.rule === 'prime' ? primeBlock(g.up, g.isUnlocked('round')) : 0;
      if (stuck) return this.toast(`Every number you make is in the ${stuck} times table, so it can't be prime! Level up a Generator or Incrementer`);
      return this.toast(`This box wants ${this.wants(n)}${n.made ? `. ${n.most !== undefined ? short(n.made) : exact(n.made)}? ${wrongText(n, n.made)}` : ''}`);
    }
    const d = g.plantDistance(n);
    this.toast(n.power ? `Working! It gives ${n.power} ⚡` : `Send it a number, ${fmt(plantNeed(d, g.up))} or bigger, to get ${g.plantGives(n)} ⚡`);
  };

  protected buildTools() {
    const chosen = () => { const s = this.view.sel; return s?.kind === 'node' ? this.game.nodes.get(s.id) : undefined; };
    $('clearBtn').onclick = () => this.clear();
    $('turnBtn').onclick = () => { const n = chosen(); if (n && this.game.rotate(n.id)) { sound.play('turn'); this.view.kick(n.id, 3); this.tick(); } };
    $('delBtn').onclick = () => {
      const n = chosen();
      if (!n) return;
      this.view.poof(n); this.game.remove(n.id); this.view.select(null);
      if (n.spent) this.toast(`You got ${fmt(n.spent)} ★ back`); else if (isSpecial(n.type)) this.toast(`${NODES[n.type].name} is back on your shelf`);
    };
    $('landBtn').onclick = () => {
      const g = this.game, s = this.view.sel;
      if (s?.kind !== 'land') return;
      const price = g.chunkPrice(s.x, s.y), got = g.buyChunk(s.x, s.y);
      if (!got) return this.nope(`You need ${fmt(sub(price, g.total))} ★ more`);
      this.view.select(null); this.view.unfold(s.x, s.y); this.view.fit();
      if (got.found) this.treasure(got.found);
    };
    // A long press on a touch screen also asks for a menu; only a real right-click means "never mind".
    addEventListener('contextmenu', e => {
      if ((e.target as Element).closest('input, textarea')) return;
      e.preventDefault();
      if ((e as PointerEvent).pointerType !== 'touch') this.never();
    });
    addEventListener('keydown', e => { if (e.key === 'Escape' && !$<HTMLDialogElement>('dialog').open && !this.never()) turnTo(); });
  }
  /** Stop placing or carrying. */
  protected never() { this.dropDrag(); if (!this.view.cancel()) return false; sound.play('turn'); this.tick(); return true; }
  protected dropDrag: () => void = () => {};

  /** The right-hand edge of the free part of the screen: the big buttons stand in a column there, or in a row on a phone. */
  protected right() { const r = $('peers').getBoundingClientRect(); return r.width && r.left > innerWidth / 2 && innerWidth > 640 ? r.left : innerWidth; }
  /** Keep the big buttons beside whatever is chosen. */
  protected follow() {
    const v = this.view, g = this.game, s = v.placing || v.carrying ? null : v.sel, at = v.spot(s), tools = $('tools');
    tools.hidden = !at;
    if (!s || !at) return;
    const land = s.kind === 'land';
    $('landBtn').hidden = !land; $('delBtn').hidden = land; $('turnBtn').hidden = land || (s.kind === 'node' && g.nodes.get(s.id)?.type === 'pass'); // that one turns itself
    if (land) { const price = g.chunkPrice(s.x, s.y); put($('landCost'), `${short(price)} ★`); $('landBtn').classList.toggle('poor', !gte(g.total, price)); }
    const side = this.right(), w = tools.offsetWidth, h = tools.offsetHeight, panel = document.querySelector('header .score')!.getBoundingClientRect(), floor = $('shelf').getBoundingClientRect().top - 8;
    // Under a piece, or over it if there is no room. Low on land, so what is on it still shows.
    let y = land ? at.y + at.half * 0.56 - h / 2 : at.y + at.half + 10;
    if (!land && y + h > floor) y = at.y - at.half - 10 - h;
    const x = Math.max(8, Math.min(side - w - 8, at.x - w / 2));
    y = Math.min(floor - h, Math.max(x < panel.right + 6 && x + w > panel.left - 6 ? panel.bottom + 6 : 8, y));
    tools.style.transform = `translate(${x}px, ${y}px)`;
  }

  /** What a piece does and where its numbers go in and out: above the card being placed, or out of the way of the chosen piece. */
  protected tip() {
    const v = this.view, g = this.game, tip = $('tip'), card = v.placing, n = !card && !v.carrying && v.sel?.kind === 'node' ? g.nodes.get(v.sel.id) : undefined, type = card ?? n?.type as Piece | undefined;
    tip.hidden = !type;
    if (!type) return;
    put($('tipName'), NODES[type].name);
    put($('tipAbout'), `${aboutOf(type, g.up)}${g.watts(type) ? `. Needs ${g.watts(type)} ⚡` : ''}`);
    put($('tipNow'), !n ? 'Tap a green square' : n.stuck ? (g.hole ? 'Caught in a black hole!' : 'Stuck in a loop!') : n.jam ? 'Jammed! It touches too many ways in or out' : n.type === 'pass' && !n.ins.length ? 'Put it between a way out and a way in' : n.made === null ? 'Waiting for a number' : `Making ${exact(n.made)} now`);
    v.preview($<HTMLCanvasElement>('tipPiece'), type, n?.rot, n);
    tip.classList.toggle('loose', !card);
    const w = tip.offsetWidth, h = tip.offsetHeight, side = this.right(), shelf = $('shelf').getBoundingClientRect(), peers = $('peers').getBoundingClientRect();
    const low = side === innerWidth && peers.width ? Math.min(shelf.top, peers.top) : shelf.top, fit = (x: number) => Math.max(8, Math.min(side - w - 8, x));
    if (card) {
      const c = this.cards.get(card)!.root.getBoundingClientRect(), mid = Math.max(30, Math.min(innerWidth - 30, c.left + c.width / 2)), x = fit(mid - w / 2);
      tip.style.left = `${x}px`; tip.style.top = `${low - h - 18}px`;
      tip.style.setProperty('--at', `${Math.max(26, Math.min(w - 26, mid - x))}px`);
      return;
    }
    // The first corner that hides neither the piece nor its buttons, starting just above the shelf.
    const at = v.spot(v.sel)!, tools = $('tools').getBoundingClientRect(), panel = document.querySelector('header .score')!.getBoundingClientRect(), y = low - h - 12, middle = panel.left > 100; // on a big screen the score is in the middle, and there is room on its left
    const top = innerWidth > 640 && (!middle || panel.left > w + 16) ? 12 : document.querySelector('header')!.getBoundingClientRect().bottom + 8;
    const box = { l: Math.min(at.x - at.half, tools.left) - 6, r: Math.max(at.x + at.half, tools.right) + 6, t: Math.min(at.y - at.half, tools.top) - 6, b: Math.max(at.y + at.half, tools.bottom) + 6 };
    const spots: [number, number][] = [[fit((side - w) / 2), y], [fit(0), y], [fit(side), y], [fit(middle ? 0 : panel.right + 10), top]];
    const [x, y2] = spots.find(([x, y]) => x > box.r || x + w < box.l || y > box.b || y + h < box.t) ?? [fit(at.x - w / 2), Math.max(8, box.t - h)]; // or else right above the piece
    tip.style.left = `${x}px`; tip.style.top = `${y2}px`;
  }

  /** How to get more power: the easiest Power Plant that isn't working yet. */
  protected feedMe(): string {
    const g = this.game, off = [...g.nodes.values()].filter(n => n.type === 'plant' && !n.power).map(n => g.plantDistance(n));
    return off.length ? `Send ${fmt(plantNeed(Math.min(...off), g.up))} or more to a Power Plant to switch it on!` : 'Buy land with a big ⚡ to get a Power Plant!';
  }
  protected hint(): string {
    const g = this.game;
    if (this.view.placing) return ''; // the card has its own tip
    if (g.hole) return 'A black hole! One Entangler is feeding another. Turn, move or remove a piece on the purple path to fix it';
    if (g.loop) return 'Going round and round! These numbers would never stop. Turn, move or remove a piece on the red path to fix it';
    if (!g.running) return `Not enough power! Your pieces need ${g.demand} ⚡ but you have ${g.supply} ⚡. ${this.feedMe()}`;
    if (g.peak === 0n && !g.gain) return this.view.sel?.kind === 'node' ? 'Tap the blue button to turn the orange arrow to the ★' : 'Tap the yellow Generator';
    if (!g.isUnlocked('inc')) return gte(g.peak, 3n) ? `Put more Generators around the ★ to make ${fmt(g.goal)}!` : 'Every ⏱ makes numbers!';
    if (!g.isUnlocked('round')) return g.count('inc') ? `Make ${fmt(g.goal)} ★/⏱ to win something new!` : 'Try an Incrementer! Numbers turn the corner inside it';
    if (!g.isUnlocked('stacker')) return g.chunks.size === 1 ? 'Round Up goes straight on, so it needs more room. Tap some land next door to buy it!' : `Make ${fmt(g.goal)} ★/⏱ to win something new!`;
    if (!g.working) return `Stackers need ⚡. ${this.feedMe()}`; // the first lesson about power
    const box = g.opened ? null : [...g.nodes.values()].find(n => n.type === 'box');
    if (box) return `The puzzle box wants ${this.wants(box)}`;
    return '';
  }

  /** Refresh everything on screen. Called several times a second. */
  tick() {
    const g = this.game;
    const title = g.owner ? `${g.owner}'s Number Factory` : 'Number Factory';
    put($('title'), title);
    if (document.title !== title) document.title = title;
    this.score();
    if (g.peak === 0n && !g.gain && !this.view.sel && ++this.nudge % 9 === 0) for (const n of g.nodes.values()) if (n.type === 'generator') this.view.kick(n.id, 7); // look at me!
    put($('powerText'), `${g.demand} / ${g.supply}`);
    $('power').hidden = !g.isUnlocked('stacker') && !g.count('plant'); // nothing to say about power before something needs it
    $('power').classList.toggle('short', g.short);

    for (const [type, c] of this.cards) {
      c.root.hidden = !g.isUnlocked(type);
      if (c.root.hidden) continue;
      put(c.chip, labelOf(type, g.up)); c.chip.classList.toggle('two', labelOf(type, g.up).includes(' '));
      const spare = isSpecial(type) ? g.spare(type) : 0, price = isBasic(type) ? g.priceOf(type) : 0n, poor = !gte(g.total, price);
      const watts = powerOf(type) ? ` ${powerOf(type)} ⚡` : '';
      put(c.price, (isSpecial(type) ? `${spare} left` : price === 0n ? 'Free' : `${short(price)} ★`) + watts);
      c.root.classList.toggle('poor', isSpecial(type) ? spare < 1 : poor);
      c.root.classList.toggle('on', this.view.placing === type);
    }
    this.awardsTick();
    let ready = 0;
    put(this.purse, `${fmt(g.total)} ★`);
    for (const u of FOR_SALE) {
      const r = this.ups.get(u.id)!, lv = g.up(u.id), done = lv >= u.max, open = g.canSeeUpgrade(u.id), can = g.canBuy(u.id), wished = g.wish.has(u.id);
      if (can) ready++; else this.asked.delete(u.id);
      r.root.hidden = !g.onSale(u); // not won yet
      const main = u.id === `${u.group}.val`, { levels, cost } = done ? { levels: 0, cost: 0n } : g.offer(u);
      put(r.name, main ? `Level ${lv + 1} ➜ ${lv + 1 + levels}` : u.max === Infinity ? (lv ? `${u.name} · level ${lv}` : u.name) : u.max > 1 ? `${u.name} ${lv}/${u.max}` : u.name);
      const stop = g.blocked(u);
      put(r.about, `${upgradeAbout(u, Math.max(0, lv + levels - 1), g.up)}`);
      put(r.cost, done ? '✓' : open ? `${fmt(cost)} ★` : stop && stop !== 'box' ? `🔒 Level ${stop.level}` : '');
      if (main) put(r.ico, labelOf(u.group as Basic, g.up));
      r.root.className = `up${main ? ' main' : ''}${done ? ' done' : can ? ' can' : open ? '' : ' locked'}${wished ? ' wished' : ''}`;
      r.wish.hidden = done || (can && !wished);
      put(r.wish, wished ? '❤️' : '🤍'); r.wish.setAttribute('aria-label', wished ? 'Stop wishing for this' : 'Wish for this'); r.wish.setAttribute('aria-pressed', String(wished));
    }
    for (const [group, head] of this.heads) if (hasLevel(group)) put(head, `${NODES[group].name} · level ${levelOf(group, g.up)}`);
    for (const [group, box] of this.groups) box.hidden = !FOR_SALE.some(u => u.group === group && g.onSale(u)) || (isBasic(group as Basic) && !g.isUnlocked(group as Basic));
    $('treeBtn').hidden = !FOR_SALE.some(u => g.up(u.id) || g.onSale(u)); // one less thing to look at until there is something in it
    $('treeBtn').classList.toggle('ready', ready > 0);
    $('treeCount').hidden = !ready; put($('treeCount'), `${ready}`);
    if (this.view.sel?.kind === 'node' && !g.nodes.has(this.view.sel.id)) this.view.sel = null;
    const h = this.hint();
    $('hint').hidden = !h; put($('hint'), h);

    this.tip();
    $('clearBtn').classList.toggle('away', !g.pieces.length || !!this.view.sel || !!this.view.placing || !!this.view.carrying); // out of the way of a chosen piece, and of what is said about it
    $('modeBtn').classList.toggle('away', !!this.view.sel || !!this.view.placing || this.view.carrying);
    document.documentElement.style.setProperty('--under', `${document.querySelector('header')!.getBoundingClientRect().bottom}px`); // clear of the panel, however tall it is
    for (const u of FOR_SALE) if (u.after && !this.seen.has(u.id) && g.onSale(u)) { this.seen.add(u.id); this.fresh.push(u); }
    while (this.known < g.won) this.won.push(TRACK[this.known++]);
    // Wait until nobody is in the middle of something.
    if (!this.view.busy && !$<HTMLDialogElement>('dialog').open && !openSheet() && performance.now() > this.quiet) {
      const wish = [...g.wish].find(id => g.canBuy(id) && !this.asked.has(id));
      if (this.won.length) { const w = this.won.shift()!; if (w.piece) this.prize(w.piece); else this.sale(...winIds(w).map(id => UPGRADES.find(u => u.id === id)!)); }
      else if (this.prizes.length) this.reveal(this.prizes.shift()!);
      else if (this.fresh.length) this.sale(this.fresh.shift()!);
      else if (wish) this.offer(UPGRADES.find(u => u.id === wish)!);
      else if (this.medals.length && performance.now() > this.lull) this.medal(this.medals.splice(0));
    }

    const now = milestone(g.best);
    if (now !== this.lastMilestone) {
      this.lastMilestone = now;
      const era = eraOf(g.best);
      if (era > this.era) this.advance(era, now);
      else if (now) { this.toast(this.reached(now), true); sound.play('milestone'); this.view.party(); }
    }
  }

  protected reached = (what: string) => `🎉 You made a ${what} in one ⏱!`.replace(/a (?=[aeiou])/, 'an ');
  /** A new era: colours melt, a whoosh builds, then the new track drops with a party. */
  protected advance(era: number, name: string) {
    this.era = era;
    this.quiet = performance.now() + 4500;
    this.view.paint.go(era); this.view.eraNow = era;
    sound.setEra(era, true);
    setTimeout(() => {
      this.toast(this.reached(name), true);
      this.view.party(true);
      play($('flash'), 'go');
      if (gte(this.game.best, GOAL)) this.win();
    }, 1500);
  }

  // ---- Dialogs ----
  protected win() {
    sound.play('win');
    const cup = el('div', 'cup', '🏆'), who = this.game.owner || 'You';
    const d = this.open(cup, el('h2', 'winner', `${who} beat the game!`), el('p', 'digits', 'You made a GOOGOLPLEX!'),
      el('p', '', 'That is a 1 with a googol zeros after it. There is not enough room in the whole universe to write it down.'),
      this.row(['Keep playing', () => { clearInterval(more); d.close(); }, 'buy']));
    d.classList.add('gold');
    d.addEventListener('close', () => { clearInterval(more); d.classList.remove('gold'); }, { once: true });
    burst(cup, 30, 260);
    const more = setInterval(() => { burst(cup, 18, 240); this.view.party(true); }, 1600);
  }
  protected open(...kids: (HTMLElement | string)[]) {
    const d = $<HTMLDialogElement>('dialog');
    d.oncancel = null;
    d.replaceChildren(...kids);
    if (!d.open) d.showModal();
    return d;
  }
  protected row(...buttons: [string, (b: HTMLElement) => void, string?][]) {
    const r = el('div', 'row');
    for (const [text, go, cls] of buttons) { const b = el('button', cls ?? 'big', text); b.onclick = () => go(b); r.append(b); }
    return r;
  }

  askName(done: () => void) {
    const input = el('input'); input.maxLength = 16; input.value = this.game.owner; input.autocomplete = 'off';
    input.setAttribute('aria-label', 'Name');
    const go = () => { this.game.owner = input.value.trim(); d.close(); done(); };
    input.onkeydown = e => { if (e.key === 'Enter') go(); };
    const d = this.open(el('h2', '', 'Who owns this factory?'), input, this.row(['Start!', go, 'buy']));
    input.focus();
  }

  away(text: string) { const d = this.open(el('h2', '', 'Welcome back!'), el('p', 'digits', `Your factory made ${text} ★`),
    el('p', '', `It worked at ${+(100 * awayShare(this.game.up) * (this.game.up('away.bear') ? 2 : 1)).toFixed(1)}% while you were away.${this.game.canSeeUpgrade('away') ? ' Night shift 🌙 in Upgrades makes it work harder!' : ''}`), this.row(['Yay!', () => d.close(), 'buy'])); }

  /** A dialog that opens by itself ignores taps at first, so busy fingers don't answer it by accident. */
  protected settle(d: HTMLElement) { d.style.pointerEvents = 'none'; setTimeout(() => { d.style.pointerEvents = ''; }, 500); }
  /** Something wished for can be bought now. */
  protected offer(u: UpgradeDef) {
    const g = this.game, { levels, cost } = g.offer(u), icon = el('div', 'chip found', u.icon), d = isBasic(u.group as Basic) ? NODES[u.group as Basic] : NODES.exit;
    icon.style.setProperty('--c', d.color); icon.style.setProperty('--d', d.dark);
    this.asked.add(u.id);
    const box = this.open(el('h2', '', '❤️ Your wish is ready!'), icon, el('p', 'digits', fullName(u)), el('p', '', upgradeAbout(u, g.up(u.id) + levels - 1, g.up)),
      this.row([`Buy it! ${fmt(cost)} ★`, () => { burst(icon, 22, 190); box.close(); this.buy(u); }, 'buy yes'], ['Not yet', () => box.close()]));
    this.settle(box);
    sound.play('milestone'); burst(icon, 16, 170);
  }

  /** A new upgrade goes on sale, or a few that come together. */
  protected sale(...all: UpgradeDef[]) {
    const u = all[0], names = all.map(x => `${NODES[x.group as Basic]?.name}s`).join(' and ');
    const g = this.game, icon = el('div', 'chip found', u.icon), d = isBasic(u.group as Basic) ? NODES[u.group as Basic] : NODES.exit;
    icon.style.setProperty('--c', d.color); icon.style.setProperty('--d', d.dark);
    const box = this.open(el('h2', '', hasLevel(u.group) ? `You can level up ${names}!` : `New upgrade: ${fullName(u)}!`), icon, ...all.flatMap(x => [el('p', '', upgradeAbout(x, g.up(x.id), g.up)), el('p', 'digits', `${fmt(x.price(g.up(x.id)))} ★`)]),
      this.row(['Show me!', () => { box.close(); this.openTree(); this.ups.get(u.id)!.root.scrollIntoView({ block: 'center' }); }, 'buy yes'], ['Later', () => box.close()]));
    this.settle(box);
    sound.play('treasure'); this.view.party(); burst(icon, 26, 210);
  }

  /** A new kind of piece, won for good. */
  protected prize(type: Basic) {
    const d = NODES[type], chip = el('div', 'chip found', labelOf(type, this.game.up)), card = this.cards.get(type)!.root;
    chip.style.setProperty('--c', d.color); chip.style.setProperty('--d', d.dark);
    const box = this.open(el('h2', '', `New piece: ${d.name}!`), chip, el('p', '', aboutOf(type, this.game.up) + (powerOf(type) ? `. Needs ${powerOf(type)} ⚡ from a Power Plant` : '')),
      this.row(['Yay!', () => box.close(), 'buy']));
    box.addEventListener('close', () => { card.scrollIntoView({ inline: 'center' }); play(card, 'fresh'); burst(card, 16); }, { once: true });
    this.settle(box);
    sound.play('treasure'); this.view.party(); burst(chip, 26, 210);
  }

  /** Three knocks open the chest. */
  protected treasure(prize: Prize) {
    const chest = el('button', 'chestBtn'); chest.innerHTML = CHEST; chest.setAttribute('aria-label', 'Open the chest');
    const show = () => this.reveal(prize);
    let knocks = 0;
    chest.onclick = () => {
      play(chest, 'knock'); burst(chest, 5 + knocks * 4, 110);
      if (++knocks < 3) { sound.play('knock'); return; }
      sound.play('treasure'); this.view.party(); show();
    };
    this.open(el('h2', '', 'A treasure chest!'), chest, el('p', '', 'Tap it to open it!')).oncancel = e => { e.preventDefault(); show(); };
  }
  /** A box on the floor burst open. Its prize is shown as soon as nobody is in the middle of something. */
  opened = (prize: Prize) => { this.prizes.push(prize); };
  /** Shows what was in a chest or box. */
  protected reveal(prize: Prize) {
    if ('piece' in prize) return this.prize(prize.piece);
    if (!('upgrade' in prize || 'special' in prize)) {
      const pile = el('div', 'chip found thing', '◉');
      put(pile, '◉'); pile.style.setProperty('--c', '#7a4a12'); pile.style.setProperty('--d', '#4f2e08');
      const box = this.open(el('h2', '', `${prize.coins} coins!`), pile, el('p', '', 'Spend them in the Shop'), this.row(['Yay!', () => box.close(), 'buy']));
      this.settle(box); burst(pile, 26, 210);
      return;
    }
    const g = this.game, u = 'upgrade' in prize ? UPGRADES.find(x => x.id === prize.upgrade)! : null, type = 'special' in prize ? prize.special : null;
    const d = type ? NODES[type] : tint(u!), chip = el('div', type ? 'chip found' : 'chip found thing', type ? labelOf(type, g.up) : u!.icon);
    chip.style.setProperty('--c', d.color); chip.style.setProperty('--d', d.dark);
    const box = this.open(el('h2', '', u ? `${u.name}!` : `You found ${some(type!)}!`), chip,
      el('p', '', u ? upgradeAbout(u, g.up(u.id) - 1, g.up) : aboutOf(type!, g.up) + (powerOf(type!) ? `. Needs ${powerOf(type!)} ⚡` : '')),
      ...(u ? [el('p', 'keep', u.boxed ? '🎒 It is in your Collection' : '🔧 You can make it better on the Upgrades page')] : []), ...('coins' in prize && prize.coins ? [el('p', 'keep', `And ${prize.coins} ◉ for the Shop!`)] : []), this.row(['Yay!', () => box.close(), 'buy']));
    if (u) box.addEventListener('close', () => { sound.play('upgrade'); this.cheer(u); }, { once: true });
    this.settle(box);
    burst(chip, 26, 210);
  }

  protected digits() {
    const g = this.game, n = digits(g.total);
    const d = this.open(el('h2', '', fmt(g.total)), el('p', 'digits', isBig(g.total) ? 'Too many digits to show!' : commas(g.total)),
      el('p', '', `${isBig(g.total) ? 'About ' : ''}${fmt(n)} digit${n === 1n ? '' : 's'}`),
      el('p', '', `Most in one ⏱: ${fmt(g.best)} ★`), this.row(['OK', () => d.close(), 'buy']));
  }

  protected toggle(what: 'music' | 'effects'): [string, (b: HTMLElement) => void] {
    const say = () => `${what === 'music' ? '🎵 Music' : '🔔 Sounds'}: ${sound[what] ? 'on' : 'off'}`;
    return [say(), b => { sound.set(what, !sound[what]); put(b, say()); this.speaker(); }];
  }

  protected menu() {
    const box = el('textarea'); box.value = btoa(encodeURIComponent(JSON.stringify({ ...JSON.parse(toText(this.game)), puzzles: { ...writeProgress(loadProgress()), layouts: {} } }))); // puzzles solved are kept safe too
    box.setAttribute('aria-label', 'Save code');
    const d = this.open(el('h2', '', 'Menu'),
      this.row(['Keep playing', () => d.close(), 'buy'], ['Find my factory', () => { this.view.fit(); d.close(); }], ['Change name', () => this.askName(() => {})]),
      this.row(this.toggle('music'), this.toggle('effects')),
      el('h3', '', 'For grown-ups: save code'), el('p', '', 'Copy this code to keep your factory safe. To bring one back, paste its code here, then press Load code.'), box,
      this.row(
        ['Copy code', () => this.copy(box)],
        ['Load code', () => {
          let g: Game, solved: Set<number>;
          try { const text = decodeURIComponent(atob(box.value.trim())); g = fromText(text).game; solved = readProgress(JSON.parse(text).puzzles).solved; } catch { return void d.append(el('p', '', 'That code did not work. Nothing was changed.')); }
          this.confirm("Replace this factory with the one in the code? You can't undo this.", () => { const p = loadProgress(); solved.forEach(n => p.solved.add(n)); storeProgress(p); this.replace(g); });
        }],
        ['Start over', () => this.confirm("Erase this factory and start again? You can't undo this.", () => this.replace(null)), 'del'],
      ),
      el('h3', '', 'For grown-ups: playtesting'), this.row(['✉️ Send playtest log', () => this.sendLog()]));
  }
  protected copy(box: HTMLTextAreaElement) {
    box.select();
    navigator.clipboard?.writeText(box.value).then(() => this.toast('Copied'), () => document.execCommand('copy')) ?? document.execCommand('copy');
  }
  /** Nothing leaves the device unless a grown-up presses send in their own mail app. */
  protected sendLog() {
    const box = el('textarea'), text = this.log.text(this.game), { url, whole } = mailLink(text);
    box.value = text; box.readOnly = true; box.setAttribute('aria-label', 'Playtest log');
    const d = this.open(el('h2', '', 'Send a playtest log'),
      el('p', '', 'For grown-ups. This helps make the game better. It opens an email for you to check and send.'),
      el('p', '', 'The log says how long things took and what was built. It leaves out the factory name, but the email will show your address. This is all of it:'), box,
      ...(PLAYTEST_EMAIL ? [] : [el('p', '', 'Send it to whoever shared the game with you.')]),
      ...(whole ? [] : [el('p', '', 'This log is too long to fill in for you. The button copies it, so you can paste it into the email.')]),
      this.row(['✉️ Open email', () => { if (!whole) this.copy(box); location.href = url; }, 'buy'], ['Copy log', () => this.copy(box)], ['Close', () => d.close()]));
  }
  protected clear() {
    const all = this.game.pieces, back = all.reduce((sum, n) => add(sum, n.spent), 0n as Num);
    this.confirm(`Take ${all.length === 1 ? 'your piece' : `all ${all.length} pieces`} off the floor?${back ? ` You get ${fmt(back)} ★ back.` : ''}`, () => {
      $<HTMLDialogElement>('dialog').close();
      this.view.cancel(); this.view.select(null);
      all.slice(0, 40).forEach((n, i) => this.view.poof(n, !i)); // one sound, and not too many sparks for a slow tablet
      this.game.clear(); this.tick();
      this.toast(back ? `All clear! You got ${fmt(back)} ★ back` : 'All clear!');
    });
  }
  protected confirm(q: string, yes: () => void) {
    const d = this.open(el('h2', '', q), this.row(['No, keep it', () => d.close(), 'buy'], ['Yes', yes, 'del']));
  }
}

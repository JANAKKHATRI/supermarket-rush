import * as THREE from 'three';
import { Walker } from './Walker';
import { Character } from '../world/Characters';
import { NavGrid, blocked, type Rect } from '../world/Collision';
import { ENTRANCE, OUTSIDE, shelfFront, queueSpot, SHELF_POS, COUNTERS } from '../world/Layout';
import { PRODUCT } from '../data/Products';
import type { GameState } from '../systems/State';
import { activeShelves, lvl, returnUnits, takeFromShelf, unlockedProducts } from '../systems/InventorySystem';
import type { Item } from '../systems/CheckoutSystem';

export type CState = 'entering' | 'walking' | 'picking' | 'toQueue' | 'queued' | 'paying' | 'leaving';
export interface Customer {
  walker: Walker; state: CState; wants: string[]; basket: Item[];
  timer: number; patience: number; maxPatience: number; counter: number; shelf: number; bubble: THREE.Sprite;
}
export interface CustomerEvents {
  say(c: Customer, text: string, bad?: boolean): void;
  litter(x: number, z: number): void;
}

const bubbleCache = new Map<string, THREE.SpriteMaterial>();
function bubbleMat(text: string): THREE.SpriteMaterial {
  let m = bubbleCache.get(text);
  if (m) return m;
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 56, 0, 7); g.fill();
  g.font = '64px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  bubbleCache.set(text, (m = new THREE.SpriteMaterial({ map: t })));
  return m;
}

export class CustomerManager {
  list: Customer[] = [];
  private pool: Customer[] = [];
  queues: Customer[][] = [[], []];
  private spawnIn = 2;

  constructor(private scene: THREE.Scene, private nav: NavGrid, private events: CustomerEvents) {}

  maxCustomers(s: GameState) { return [6, 10, 14][lvl(s, 'capacity')]; }
  inBaskets() { return this.list.reduce((a, c) => a + c.basket.length, 0); }

  private show(c: Customer, text: string) {
    c.bubble.material = bubbleMat(text); c.bubble.visible = true;
  }

  spawn(s: GameState) {
    const stocked = activeShelves(s).map((i) => s.shelves[i].product).filter(Boolean) as string[];
    const pool = unlockedProducts(s);
    // shoppers mostly want what the store is known to carry, sometimes something it lacks
    const weights = pool.map((p) => p.demand * (stocked.includes(p.id) ? 1 : 0.12));
    const wants: string[] = [];
    const n = 1 + Math.floor(Math.random() * 4);
    for (let k = 0; k < n; k++) {
      let r = Math.random() * weights.reduce((a, b) => a + b, 0);
      const i = weights.findIndex((w) => (r -= w) <= 0);
      if (i >= 0) wants.push(pool[i].id);
    }
    let c = this.pool.pop();
    if (!c) {
      const body = new Character();
      const bubble = new THREE.Sprite(bubbleMat('🙂'));
      bubble.scale.set(0.3, 0.3, 1); bubble.position.y = 2.12; body.group.add(bubble);
      c = { walker: new Walker(body, 2), state: 'entering', wants, basket: [], timer: 0, patience: 0, maxPatience: 0, counter: 0, shelf: -1, bubble };
    } else c.walker.body.recolor();
    Object.assign(c, { state: 'entering', wants, basket: [], timer: 0, shelf: -1 });
    c.maxPatience = c.patience = 45 + lvl(s, 'decor') * 12 + s.staff.manager * 8 + Math.random() * 15;
    c.bubble.visible = false;
    c.walker.speed = 1.8 + Math.random() * 0.6;
    c.walker.place({ x: OUTSIDE.x + (Math.random() * 6 - 3), z: OUTSIDE.z });
    c.walker.body.basket.visible = true;
    c.walker.go(this.nav, ENTRANCE);
    this.scene.add(c.walker.body.group);
    this.list.push(c);
    return c;
  }

  private nextShelf(s: GameState, c: Customer) {
    while (c.wants.length) {
      const want = c.wants[0];
      const opts = activeShelves(s).filter((i) => s.shelves[i].product === want);
      const full = opts.filter((i) => s.shelves[i].stock > 0);
      if (opts.length) {
        c.shelf = (full.length ? full : opts)[Math.floor(Math.random() * (full.length || opts.length))];
        c.state = 'walking';
        const f = shelfFront(c.shelf);
        c.walker.go(this.nav, { x: f.x + (Math.random() - 0.5) * 1.2, z: f.z });
        return;
      }
      c.wants.shift();
      this.miss(s, c, want);
    }
    if (!c.basket.length) return this.leave(c, false);
    const open = lvl(s, 'counter2') ? [0, 1] : [0];
    c.counter = open.reduce((a, b) => (this.queues[b].length < this.queues[a].length ? b : a));
    this.queues[c.counter].push(c);
    c.state = 'toQueue';
    c.walker.go(this.nav, queueSpot(c.counter, Math.min(5, this.queues[c.counter].length - 1)));
  }

  private miss(s: GameState, c: Customer, id: string) {
    s.rating = Math.max(1, s.rating - 0.02);
    this.show(c, PRODUCT[id].icon + '❓');
    c.timer = 1.5;
    this.events.say(c, `No ${PRODUCT[id].name} on the shelves`, true);
  }

  private pick(s: GameState, c: Customer) {
    const want = c.wants.shift()!;
    const sh = s.shelves[c.shelf];
    if (sh.product !== want || sh.stock <= 0) this.miss(s, c, want);
    else {
      const price = s.prices[want], fair = PRODUCT[want].price;
      const willingness = 1 - (price / fair - 1) * 1.6;
      if (Math.random() > willingness) { this.show(c, '💸'); this.events.say(c, `${PRODUCT[want].name} is too expensive`, true); s.rating = Math.max(1, s.rating - 0.02); }
      else {
        const n = takeFromShelf(s, c.shelf, Math.random() < 0.3 ? 2 : 1);
        for (let k = 0; k < n; k++) c.basket.push({ product: want, price });
        this.show(c, PRODUCT[want].icon);
      }
    }
    this.nextShelf(s, c);
  }

  leave(c: Customer, happy: boolean) {
    const q = this.queues[c.counter], i = q.indexOf(c);
    if (i >= 0) q.splice(i, 1);
    c.state = 'leaving';
    if (happy) this.show(c, '😊');
    c.walker.go(this.nav, ENTRANCE);
  }

  /** Give up: everything in the basket goes back into stock. */
  abandon(s: GameState, c: Customer) {
    for (const it of c.basket) returnUnits(s, it.product, 1);
    c.basket = [];
    s.stats.lost += 1;
    s.rating = Math.max(1, s.rating - 0.15);
    this.show(c, '😠');
    this.events.say(c, 'A customer gave up waiting!', true);
    this.leave(c, false);
  }

  /** First customer in line who has arrived at the counter. */
  front(counter: number): Customer | null {
    const c = this.queues[counter][0];
    return c && (c.state === 'queued' || c.state === 'paying') && c.walker.path.length === 0 ? c : null;
  }

  update(dt: number, s: GameState, accepting: boolean, obstacles: Rect[], spawnScale: number) {
    if (accepting) {
      this.spawnIn -= dt;
      if (this.spawnIn <= 0) {
        if (this.list.length < this.maxCustomers(s)) this.spawn(s);
        this.spawnIn = ((11 - s.rating - lvl(s, 'decor') * 0.6 - lvl(s, 'capacity')) * (0.7 + Math.random() * 0.6)) * spawnScale;
      }
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      const arrived = c.walker.step(dt, this.nav);
      if (c.bubble.visible && c.state !== 'queued' && (c.timer -= dt) < -1.5) c.bubble.visible = false;
      switch (c.state) {
        case 'entering':
          if (arrived) this.nextShelf(s, c);
          break;
        case 'walking':
          if (arrived) {
            c.state = 'picking'; c.timer = 1.1;
            const p = SHELF_POS[c.shelf];
            c.walker.body.group.rotation.y = Math.atan2(p.x - c.walker.pos.x, p.z - c.walker.pos.z);
          }
          break;
        case 'picking':
          if ((c.timer -= dt) <= 0) {
            if (Math.random() < 0.07) this.events.litter(c.walker.pos.x, c.walker.pos.z + 0.25);
            this.pick(s, c);
          }
          break;
        case 'toQueue':
          if (arrived) c.state = 'queued';
          break;
        case 'queued': {
          const idx = this.queues[c.counter].indexOf(c);
          const spot = queueSpot(c.counter, Math.min(5, idx));
          if (Math.hypot(spot.x - c.walker.pos.x, spot.z - c.walker.pos.z) > 0.15 && arrived) c.walker.go(this.nav, spot);
          else if (arrived) {
            const k = COUNTERS[c.counter];
            c.walker.body.group.rotation.y = idx === 0 ? Math.atan2(k.x - c.walker.pos.x, 0) : 0;
          }
          c.patience -= dt * (idx === 0 ? 0.6 : 1);
          const mood = c.patience / c.maxPatience;
          this.show(c, mood > 0.6 ? '🛒' : mood > 0.3 ? '😐' : '😤');
          if (c.patience <= 0) this.abandon(s, c);
          break;
        }
        case 'paying':
          break;
        case 'leaving':
          if (arrived) {
            if (c.walker.pos.z < OUTSIDE.z - 1) c.walker.go(this.nav, { x: OUTSIDE.x + 8, z: OUTSIDE.z });
            else this.remove(i);
          }
          break;
      }
    }
    // gentle separation so shoppers do not overlap
    for (let i = 0; i < this.list.length; i++) for (let j = i + 1; j < this.list.length; j++) {
      const a = this.list[i].walker.pos, b = this.list[j].walker.pos;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d > 0.001 && d < 0.5) {
        const push = Math.min((0.5 - d) / 2, dt * 0.8) / d;
        if (!blocked(obstacles, a.x - dx * push, a.z - dz * push, 0.25)) { a.x -= dx * push; a.z -= dz * push; }
        if (!blocked(obstacles, b.x + dx * push, b.z + dz * push, 0.25)) { b.x += dx * push; b.z += dz * push; }
      }
    }
  }

  private remove(i: number) {
    const [c] = this.list.splice(i, 1);
    this.scene.remove(c.walker.body.group);
    this.pool.push(c);
  }
  /** Re-route everyone after walls or shelves change. */
  repath() { for (const c of this.list) if (c.walker.path.length && c.walker.goal) c.walker.go(this.nav, c.walker.goal); }
  clear() {
    while (this.list.length) this.remove(this.list.length - 1);
    this.queues = [[], []];
    this.spawnIn = 2;
  }
}

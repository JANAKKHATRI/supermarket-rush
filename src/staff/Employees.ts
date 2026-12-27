import * as THREE from 'three';
import { Walker } from '../customers/Walker';
import { Character } from '../world/Characters';
import { NavGrid, type Pt } from '../world/Collision';
import { cashierSpot, shelfFront, boxSpot } from '../world/Layout';
import { CONFIG } from '../data/GameConfig';
import type { GameState, Box } from '../systems/State';
import * as Inv from '../systems/InventorySystem';
import { placeOrder, caseCost } from '../systems/DeliverySystem';
import { cashierInterval } from '../systems/UpgradeSystem';

export interface StaffHooks {
  cashierWork(counter: number): boolean;      // handle one item; false when nothing to do
  litter(): Pt[];
  clean(i: number): void;
  restocked(shelf: number): void;
  notify(text: string): void;
}
interface Worker { walker: Walker; timer: number; job: number; box: Box | null; phase: number }

export class Employees {
  private workers = new Map<string, Worker>();
  private managerTimer = 5;
  constructor(private scene: THREE.Scene, private nav: NavGrid, private hooks: StaffHooks) {}

  private worker(key: string, shirt: number, at: Pt): Worker {
    let w = this.workers.get(key);
    if (!w) {
      w = { walker: new Walker(new Character(shirt), 2.4), timer: 0, job: -1, box: null, phase: 0 };
      w.walker.place(at);
      this.scene.add(w.walker.body.group);
      this.workers.set(key, w);
    }
    return w;
  }
  /** Units a stocker is holding (they still belong to the warehouse for accounting and saves). */
  held(): Box[] { return [...this.workers.values()].map((w) => w.box).filter((b): b is Box => !!b); }

  private dismiss(key: string, s: GameState) {
    const w = this.workers.get(key);
    if (!w) return;
    if (w.box) s.boxes.push(w.box);
    this.scene.remove(w.walker.body.group);
    this.workers.delete(key);
  }
  clear() {
    for (const w of this.workers.values()) this.scene.remove(w.walker.body.group);
    this.workers.clear();
  }

  update(dt: number, s: GameState) {
    for (let c = 0; c < 2; c++) {
      const key = 'cashier' + c;
      if (s.staff.cashier <= c) { this.dismiss(key, s); continue; }
      const w = this.worker(key, 0x1f7a4d, cashierSpot(c));
      w.walker.body.group.rotation.y = Math.PI / 2;
      w.walker.body.animate(dt, false);
      if ((w.timer -= dt) <= 0) w.timer = this.hooks.cashierWork(c) ? cashierInterval(s) : 0.4;
    }
    if (s.staff.stocker) this.stocker(dt, s); else this.dismiss('stocker', s);
    if (s.staff.cleaner) this.cleaner(dt); else this.dismiss('cleaner', s);
    if (s.staff.manager) {
      const w = this.worker('manager', 0x222831, { x: -7.5, z: -3.4 });
      w.walker.body.animate(dt, false);
      if ((this.managerTimer -= dt) <= 0) { this.managerTimer = 12; this.autoOrder(s); }
    } else this.dismiss('manager', s);
  }

  private stocker(dt: number, s: GameState) {
    const w = this.worker('stocker', 0x2b6cb0, { x: -7, z: -4 });
    const arrived = w.walker.step(dt, this.nav);
    if (!arrived) return;
    if (w.phase === 0) {                                 // choose the emptiest shelf we can refill
      if ((w.timer -= dt) > 0) return;
      let best = -1, ratio = 0.7;
      for (const i of Inv.activeShelves(s)) {
        const sh = s.shelves[i];
        if (!sh.product || !s.boxes.some((b) => b.product === sh.product)) continue;
        const r = sh.stock / Inv.shelfCapacity(s, sh.product);
        if (r < ratio) { ratio = r; best = i; }
      }
      if (best < 0) { w.timer = 1.5; return; }
      w.job = best; w.phase = 1; w.walker.go(this.nav, { x: -7, z: -5 });
    } else if (w.phase === 1) {                          // collect the box
      const i = s.boxes.findIndex((b) => b.product === s.shelves[w.job].product);
      if (i < 0) { w.phase = 0; return; }
      w.box = s.boxes.splice(i, 1)[0];
      w.walker.body.basket.visible = true;
      w.phase = 2; w.walker.go(this.nav, shelfFront(w.job));
    } else if (w.phase === 2) {
      if ((w.timer -= dt) > 0 || !w.box) return;
      const moved = Inv.stockShelf(s, w.job, w.box, 3);
      if (moved) { w.timer = 0.6; this.hooks.restocked(w.job); }
      if (!moved || w.box.qty === 0) {
        if (w.box.qty > 0) s.boxes.push(w.box);
        w.box = null; w.walker.body.basket.visible = false;
        w.phase = 0; w.walker.go(this.nav, { x: -7, z: -4 });
      }
    }
  }

  private cleaner(dt: number) {
    const w = this.worker('cleaner', 0xd69e2e, { x: -2, z: 6.5 });
    if (!w.walker.step(dt, this.nav)) return;
    const spots = this.hooks.litter();
    if (w.phase === 0) {
      if (!spots.length) return;
      w.walker.go(this.nav, spots[0]); w.phase = 1; w.timer = 1.2;
    } else if ((w.timer -= dt) <= 0) {
      const i = spots.findIndex((p) => Math.hypot(p.x - w.walker.pos.x, p.z - w.walker.pos.z) < 1);
      if (i >= 0) this.hooks.clean(i);
      w.phase = 0;
    }
  }

  private autoOrder(s: GameState) {
    const cart: Record<string, number> = {};
    let budget = s.money - 60, space = Inv.warehouseLimit(s) - Inv.usedBoxes(s) - this.held().length;
    const stocked = new Set(Inv.activeShelves(s).map((i) => s.shelves[i].product));
    for (const p of Inv.unlockedProducts(s)) {
      if (!stocked.has(p.id) || space <= 0 || budget < caseCost(p.id)) continue;
      const coming = s.orders.reduce((a, o) => a + o.items.filter((b) => b.product === p.id).length, 0) * CONFIG.caseSize;
      const held = this.held().reduce((a, b) => a + (b.product === p.id ? b.qty : 0), 0);
      if (Inv.warehouseQty(s, p.id) + coming + held < 6) { cart[p.id] = 1; space--; budget -= caseCost(p.id); }
    }
    if (Object.keys(cart).length && !placeOrder(s, cart, this.held().length)) this.hooks.notify('Manager placed a restock order');
  }
}

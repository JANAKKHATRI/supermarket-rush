import { PRODUCT, PRODUCTS } from '../data/Products';
import type { GameState, Box } from './State';

export const lvl = (s: GameState, id: string) => s.upgrades[id] ?? 0;
export const shelfCapacity = (s: GameState, product: string) =>
  Math.round(PRODUCT[product].capacity * (lvl(s, 'deepshelves') ? 1.5 : 1));
export const warehouseLimit = (s: GameState) => [12, 20, 32][lvl(s, 'warehouse')];
export const activeShelves = (s: GameState): number[] => {
  const n = [0, 1, 2, 3, 4, 5, 6, 7];
  if (lvl(s, 'shelves')) n.push(8, 9, 10, 11);
  if (lvl(s, 'expansion')) n.push(12, 13, 14, 15, 16, 17, 18, 19);
  return n;
};
export const unlockedProducts = (s: GameState) =>
  PRODUCTS.filter((p) => p.category === 'basic' || lvl(s, p.category) > 0);

export const warehouseQty = (s: GameState, id: string) =>
  s.boxes.reduce((a, b) => a + (b.product === id ? b.qty : 0), 0);
export const shelfQty = (s: GameState, id: string) =>
  s.shelves.reduce((a, x) => a + (x.product === id ? x.stock : 0), 0);
export const pendingBoxes = (s: GameState) => s.orders.reduce((a, o) => a + o.items.length, 0);
export const usedBoxes = (s: GameState) => s.boxes.length + (s.carried ? 1 : 0) + pendingBoxes(s);

export function pickUpBox(s: GameState, index: number): boolean {
  if (s.carried || !s.boxes[index]) return false;
  s.carried = s.boxes.splice(index, 1)[0];
  return true;
}
export function storeCarried(s: GameState): boolean {
  if (!s.carried) return false;
  s.boxes.push(s.carried);
  s.carried = null;
  return true;
}
/** Can the box go on this shelf? Returns how many units would move, or a reason. */
export function placeable(s: GameState, shelfIndex: number, box: Box): number | string {
  const sh = s.shelves[shelfIndex];
  if (sh.product && sh.product !== box.product && sh.stock > 0) return `This shelf holds ${PRODUCT[sh.product].name}`;
  const room = shelfCapacity(s, box.product) - (sh.product === box.product ? sh.stock : 0);
  return room > 0 ? Math.min(room, box.qty) : 'Shelf is full';
}
export function stockShelf(s: GameState, shelfIndex: number, box: Box, max: number): number {
  const n = placeable(s, shelfIndex, box);
  if (typeof n === 'string') return 0;
  const moved = Math.min(n, max);
  const sh = s.shelves[shelfIndex];
  if (sh.product !== box.product) { sh.product = box.product; sh.stock = 0; }
  sh.stock += moved;
  box.qty -= moved;
  s.stats.restocked += moved;
  return moved;
}
export function takeFromShelf(s: GameState, shelfIndex: number, qty: number): number {
  const sh = s.shelves[shelfIndex];
  const n = Math.min(sh.stock, qty);
  sh.stock -= n;
  return n;
}
/** Put units a shopper did not buy back into the store. */
export function returnUnits(s: GameState, product: string, qty: number) {
  for (const i of activeShelves(s)) {
    const sh = s.shelves[i];
    if (qty > 0 && sh.product === product) {
      const n = Math.min(qty, Math.max(0, shelfCapacity(s, product) - sh.stock));
      sh.stock += n; qty -= n;
    }
  }
  if (qty > 0) {
    const box = s.boxes.find((b) => b.product === product);
    if (box) box.qty += qty; else s.boxes.push({ product, qty });
  }
}
/** Units that exist in the store. Must always equal ledger.received - ledger.sold. */
export const totalUnits = (s: GameState, inBaskets: number) =>
  s.shelves.reduce((a, x) => a + x.stock, 0) + s.boxes.reduce((a, b) => a + b.qty, 0) + (s.carried?.qty ?? 0) + inBaskets;

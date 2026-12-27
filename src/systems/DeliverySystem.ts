import { CONFIG } from '../data/GameConfig';
import { PRODUCT } from '../data/Products';
import { money2, type GameState, type Order } from './State';
import { spend } from './EconomySystem';
import { usedBoxes, warehouseLimit, unlockedProducts } from './InventorySystem';

export const caseCost = (id: string) => money2(PRODUCT[id].wholesale * CONFIG.caseSize);

/** Order `cases` of each product. Returns an error message, or null on success. */
export function placeOrder(s: GameState, cart: Record<string, number>, reservedBoxes = 0): string | null {
  const allowed = new Set(unlockedProducts(s).map((p) => p.id));
  const entries = Object.entries(cart).filter(([id, n]) => allowed.has(id) && Number.isInteger(n) && n > 0);
  if (!entries.length) return 'Your cart is empty';
  const boxes = entries.reduce((a, [, n]) => a + n, 0);
  if (!Number.isSafeInteger(reservedBoxes) || reservedBoxes < 0 || usedBoxes(s) + reservedBoxes + boxes > warehouseLimit(s)) return 'Not enough warehouse space';
  const cost = money2(entries.reduce((a, [id, n]) => a + caseCost(id) * n, 0));
  if (!spend(s, cost)) return 'Not enough money';
  s.stats.purchases = money2(s.stats.purchases + cost);
  const items = entries.flatMap(([id, n]) => Array.from({ length: n }, () => ({ product: id, qty: CONFIG.caseSize })));
  s.orders.push({ items, cost, eta: CONFIG.deliverySeconds });
  return null;
}
export function tickDeliveries(s: GameState, dt: number): Order[] {
  for (const o of s.orders) o.eta -= dt;
  const arrived = s.orders.filter((o) => o.eta <= 0);
  s.orders = s.orders.filter((o) => o.eta > 0);
  for (const o of arrived) for (const b of o.items) {
    s.boxes.push({ ...b });
    s.ledger.received += b.qty;
  }
  return arrived;
}

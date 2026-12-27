import { CONFIG, type Role } from '../data/GameConfig';
import { PRODUCTS } from '../data/Products';

export interface Box { product: string; qty: number }
export interface Shelf { product: string | null; stock: number }
export interface Order { items: Box[]; eta: number; cost: number }
export interface DayStats {
  revenue: number; cogs: number; purchases: number; served: number; lost: number; town: number;
  restocked: number; cleaned: number; sold: Record<string, number>;
}
export interface Objective { type: 'serve' | 'revenue' | 'restock' | 'clean' | 'happy' | 'sell'; target: number; reward: number; product?: string; done: boolean }
export interface GameState {
  version: 1;
  mode: 'normal' | 'challenge';
  money: number; day: number; minute: number; open: boolean; rating: number;
  shelves: Shelf[]; boxes: Box[]; carried: Box | null; orders: Order[];
  prices: Record<string, number>;
  upgrades: Record<string, number>;
  staff: Record<Role, number>;
  stats: DayStats;
  objectives: Objective[];
  town: number[];   // levels of extra self-running shops in town (main shop is Shop 1)
  ledger: { received: number; sold: number };   // used to verify no stock is created or lost
  tutorial: number;
}

export const money2 = (n: number) => Math.round(n * 100) / 100;
export const emptyStats = (): DayStats => ({ revenue: 0, cogs: 0, purchases: 0, served: 0, lost: 0, town: 0, restocked: 0, cleaned: 0, sold: {} });

export function newState(): GameState {
  const shelves: Shelf[] = Array.from({ length: 20 }, () => ({ product: null, stock: 0 }));
  shelves[0] = { product: 'milk', stock: 6 };
  shelves[1] = { product: 'bread', stock: 6 };
  shelves[2] = { product: 'apples', stock: 10 };
  shelves[3] = { product: 'water', stock: 10 };
  const boxes = ['milk', 'bread', 'eggs', 'apples', 'bananas', 'water', 'chips', 'rice']
    .map((product) => ({ product, qty: CONFIG.caseSize }));
  return {
    version: 1, mode: 'normal', money: CONFIG.startMoney, day: 1, minute: CONFIG.openMinute, open: false, rating: 3,
    shelves, boxes, carried: null, orders: [],
    prices: Object.fromEntries(PRODUCTS.map((p) => [p.id, p.price])),
    upgrades: {}, staff: { cashier: 0, stocker: 0, cleaner: 0, manager: 0 },
    stats: emptyStats(), objectives: [], town: [],
    ledger: { received: 32 + 8 * CONFIG.caseSize, sold: 0 },
    tutorial: 0,
  };
}

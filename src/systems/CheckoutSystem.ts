import { money2, type GameState } from './State';
import { lvl } from './InventorySystem';

export interface Item { product: string; price: number }
export interface Transaction {
  items: Item[]; scanned: number; total: number;
  method: 'cash' | 'card'; tendered: number; change: number; options: number[];
}
export function startTransaction(items: Item[]): Transaction {
  const total = money2(items.reduce((a, i) => a + i.price, 0));
  const method = Math.random() < 0.55 ? 'cash' : 'card';
  const step = total < 5 ? 5 : total < 10 ? 10 : 20;
  const tendered = method === 'cash' ? Math.ceil((total + 0.01) / step) * step : total;
  const change = money2(tendered - total);
  const wrong = [money2(change + 1), money2(change > 0.5 ? change - 0.5 : change + 0.5)];
  const options = [change, ...wrong];
  // Fisher-Yates gives an unbiased shuffle; sort with a random comparator is not transitive.
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  return { items, scanned: 0, total, method, tendered, change, options };
}
export function scan(s: GameState, t: Transaction, max = lvl(s, 'scanner') ? 2 : 1): number {
  const n = Math.min(t.items.length - t.scanned, max);
  t.scanned += n;
  return n;
}

import { CONFIG, WAGES, type Role } from '../data/GameConfig';
import { PRODUCT } from '../data/Products';
import { money2, type GameState } from './State';

export interface DayReport {
  day: number; revenue: number; cogs: number; gross: number; rent: number; utilities: number; wages: number;
  net: number; purchases: number; served: number; lost: number; balance: number; bankrupt: boolean; townIncome: number;
}

export function spend(s: GameState, amount: number): boolean {
  if (!Number.isFinite(amount) || amount < 0 || amount > s.money + 1e-9) return false;
  s.money = money2(s.money - amount);
  return true;
}
export function recordSale(s: GameState, items: { product: string; price: number }[]): number {
  // Checkout data is runtime state; validate it before changing money or stock accounting.
  if (!Array.isArray(items) || items.length === 0 || items.some((it) =>
    !it || typeof it.product !== 'string' || !PRODUCT[it.product] ||
    !Number.isFinite(it.price) || it.price < PRODUCT[it.product].wholesale || it.price > PRODUCT[it.product].price * 2
  )) return 0;
  let total = 0;
  for (const it of items) {
    total += it.price;
    s.stats.cogs = money2(s.stats.cogs + PRODUCT[it.product].wholesale);
    s.stats.sold[it.product] = (s.stats.sold[it.product] ?? 0) + 1;
    s.ledger.sold += 1;
  }
  total = money2(total);
  s.money = money2(s.money + total);
  s.stats.revenue = money2(s.stats.revenue + total);
  s.stats.served += 1;
  return total;
}
export const dailyWages = (s: GameState) =>
  (Object.keys(WAGES) as Role[]).reduce((a, r) => a + WAGES[r] * s.staff[r], 0);
export const dailyRent = (s: GameState) => CONFIG.rent + (s.upgrades.expansion ? 35 : 0);

export function closeDay(s: GameState): DayReport {
  const rent = dailyRent(s), utilities = CONFIG.utilities, wages = dailyWages(s);
  s.money = money2(s.money - rent - utilities - wages);
  const gross = money2(s.stats.revenue - s.stats.cogs);
  const stock = s.shelves.some((x) => x.stock > 0) || s.boxes.length > 0 || !!s.carried || s.orders.length > 0;
  return {
    day: s.day, revenue: s.stats.revenue, cogs: s.stats.cogs, gross, rent, utilities, wages,
    net: money2(gross + s.stats.town - rent - utilities - wages), purchases: s.stats.purchases, townIncome: s.stats.town,
    served: s.stats.served, lost: s.stats.lost, balance: s.money,
    bankrupt: s.money < CONFIG.bankruptAt || (!stock && !s.town.length && s.money < 0.3 * CONFIG.caseSize),
  };
}

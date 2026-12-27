import { CONFIG } from '../data/GameConfig';
import { money2, type GameState } from './State';
import { spend } from './EconomySystem';

/**
 * Town expansion: the endless loop. Your main shop is Shop 1 (you run it
 * yourself); every extra shop in town runs itself and pays a daily income
 * while your store is open. There is always a next shop to buy and every
 * shop can always be upgraded, so the game never dead-ends.
 * `state.town[i]` is the level (>= 1) of extra shop i.
 */
export const TOWN_AREAS = [
  'Market Street', 'School Road', 'Bus Stop Corner', 'Park Side', 'Station Road',
  'Riverside', 'Old Town', 'Hill View', 'Lake Side', 'North Gate',
];
export const MAX_TOWN_SHOPS = 50;
export const MAX_SHOP_LEVEL = 100;

const round10 = (n: number) => Math.max(10, Math.round(n / 10) * 10);

/** Display name of extra shop i (0-based): "Shop 2 · Market Street". */
export const townShopName = (i: number) =>
  `Shop ${i + 2} · ${TOWN_AREAS[i] ?? `Town District ${i + 2}`}`;

/** Cost of the next extra shop; scales up so each one is a new goal. */
export const nextShopCost = (s: GameState): number | null =>
  s.town.length >= MAX_TOWN_SHOPS ? null : round10(600 * Math.pow(2.2, s.town.length));

/** Daily income of one extra shop at a level. */
export const shopIncomePerDay = (level: number) => 45 + (level - 1) * 35;

/** Total daily income from all extra town shops. */
export const townIncomePerDay = (s: GameState) =>
  s.town.reduce((a, level) => a + shopIncomePerDay(level), 0);

/** Cost to upgrade extra shop i by one level. */
export const shopUpgradeCost = (s: GameState, i: number): number | null => {
  const level = s.town[i];
  if (level === undefined || level >= MAX_SHOP_LEVEL) return null;
  return round10(150 * Math.pow(level, 1.7) * (1 + 0.4 * i));
};

export function buyTownShop(s: GameState): string | null {
  const cost = nextShopCost(s);
  if (cost === null) return 'Your town empire is complete!';
  if (!spend(s, cost)) return 'Not enough money';
  s.town.push(1);
  return null;
}

export function upgradeTownShop(s: GameState, i: number): string | null {
  const cost = shopUpgradeCost(s, i);
  if (cost === null) return 'Already maxed';
  if (!spend(s, cost)) return 'Not enough money';
  s.town[i] += 1;
  return null;
}

/**
 * Accrue town income for `seconds` of open-store time. Income is paid out
 * in whole $5 chunks so the money counter visibly ticks up; the leftover
 * fraction stays in `bank` for the next call. Returns the new bank and
 * how much was paid into the till.
 */
export function accrueTown(s: GameState, seconds: number, bank: number): { bank: number; paid: number } {
  const perDay = townIncomePerDay(s);
  if (!perDay || !(seconds > 0)) return { bank, paid: 0 };
  bank += (perDay * seconds) / CONFIG.daySeconds;
  const paid = Math.floor(bank / 5) * 5;
  if (paid > 0) {
    bank = money2(bank - paid);
    s.money = money2(s.money + paid);
    s.stats.town = money2(s.stats.town + paid);
  }
  return { bank, paid };
}

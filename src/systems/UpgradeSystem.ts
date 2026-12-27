import { UPGRADE } from '../data/Upgrades';
import { WAGES, type Role } from '../data/GameConfig';
import type { GameState } from './State';
import { spend } from './EconomySystem';
import { lvl } from './InventorySystem';

export const nextCost = (s: GameState, id: string): number | null => UPGRADE[id].costs[lvl(s, id)] ?? null;
export const missingRequirement = (s: GameState, id: string) =>
  (UPGRADE[id].requires ?? []).find((r) => !lvl(s, r)) ?? null;

export function buyUpgrade(s: GameState, id: string): string | null {
  const cost = nextCost(s, id);
  if (cost === null) return 'Already maxed';
  const req = missingRequirement(s, id);
  if (req) return `Requires ${UPGRADE[req].name}`;
  if (!spend(s, cost)) return 'Not enough money';
  s.upgrades[id] = lvl(s, id) + 1;
  return null;
}
/** Seconds per item for a hired cashier: slow at first, faster with training. */
export const cashierInterval = (s: GameState) =>
  [2.6, 2.0, 1.5, 1.0][Math.min(3, lvl(s, 'cashiertraining'))] * (lvl(s, 'scanner') ? 0.8 : 1);

export const staffLimit = (s: GameState, r: Role) => (r === 'cashier' ? 1 + lvl(s, 'counter2') : 1);

/** Hiring costs one day of wages up front; wages are then paid at each day end. */
export function hire(s: GameState, r: Role): string | null {
  if (!lvl(s, 'hiring')) return 'Buy the "Employee hiring" upgrade first';
  if (s.staff[r] >= staffLimit(s, r)) return 'Position filled';
  if (!spend(s, WAGES[r])) return 'Not enough money';
  s.staff[r] += 1;
  return null;
}
export function fire(s: GameState, r: Role) { if (s.staff[r] > 0) s.staff[r] -= 1; }

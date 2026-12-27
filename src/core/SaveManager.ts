import { newState, type GameState } from '../systems/State';
import { PRODUCT } from '../data/Products';
import { CONFIG } from '../data/GameConfig';
import { UPGRADES } from '../data/Upgrades';

const KEY = 'supermarket-rush-save-v1';
const SETTINGS = 'supermarket-rush-settings-v1';
export interface Settings { sfx: number; music: number; quality: 'low' | 'medium' | 'high'; sensitivity: number }
export const defaultSettings = (): Settings => ({
  sfx: 0.7, music: 0.35, sensitivity: 1,
  quality: matchMedia('(pointer: coarse)').matches ? 'medium' : 'high',
});

const read = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string): boolean => { try { localStorage.setItem(k, v); return true; } catch { return false; } };

const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
const integer = (x: unknown, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(x) && (x as number) >= min && (x as number) <= max;
const record = (x: unknown) => !!x && typeof x === 'object' && !Array.isArray(x);
const box = (b: any) => record(b) && typeof b.product === 'string' && !!PRODUCT[b.product] && integer(b.qty, 1, 1_000_000);
const upgradeMax: Record<string, number> = Object.fromEntries(UPGRADES.map((u) => [u.id, u.costs.length]));
const roles = ['cashier', 'stocker', 'cleaner', 'manager'] as const;

/** Validate untrusted browser storage before it can enter the live game state. */
export function parseSave(raw: string): GameState | null {
  try {
    // Avoid parsing arbitrarily large localStorage payloads.
    if (raw.length > 1_000_000) return null;
    const d = JSON.parse(raw);
    const base = newState();
    if (!record(d) || d.version !== 1 || !['normal', 'challenge'].includes(d.mode)) return null;
    if (![d.money, d.rating, d.ledger?.received, d.ledger?.sold].every(num)) return null;
    if (d.money < -1_000_000 || d.money > 1_000_000_000 || d.rating < 0 || d.rating > 5) return null;
    if (!integer(d.day, 1, 1_000_000) || !num(d.minute) || d.minute < 0 || d.minute > 1440 || typeof d.open !== 'boolean' || !integer(d.tutorial, 0, 100)) return null;
    if (!integer(d.ledger.received, 0, 1_000_000_000) || !integer(d.ledger.sold, 0, d.ledger.received)) return null;
    if (!Array.isArray(d.shelves) || d.shelves.length !== 20) return null;
    if (!d.shelves.every((x: any) => record(x) && (x.product === null || (typeof x.product === 'string' && !!PRODUCT[x.product])) && num(x.stock) && x.stock >= 0 && x.stock <= 1_000_000 && (x.product !== null || x.stock === 0))) return null;
    if (!Array.isArray(d.boxes) || d.boxes.length > 256 || !d.boxes.every(box)) return null;
    if (d.carried !== null && !box(d.carried)) return null;
    if (!Array.isArray(d.orders) || d.orders.length > 256 || !d.orders.every((o: any) =>
      record(o) && num(o.eta) && o.eta >= 0 && o.eta <= 86_400 && num(o.cost) && o.cost >= 0 &&
      Array.isArray(o.items) && o.items.length > 0 && o.items.length <= 32 &&
      o.items.every((b: any) => box(b) && b.qty === CONFIG.caseSize) &&
      o.cost === Math.round(o.items.reduce((sum: number, b: any) => sum + PRODUCT[b.product].wholesale * CONFIG.caseSize, 0) * 100) / 100
    )) return null;
    if (!record(d.prices) || !Object.entries(d.prices).every(([id, v]: [string, any]) => !!PRODUCT[id] && num(v) && v >= PRODUCT[id].wholesale && v <= PRODUCT[id].price * 2)) return null;
    if (!record(d.upgrades) || !Object.entries(d.upgrades).every(([id, v]) => id in upgradeMax && integer(v, 0, upgradeMax[id]))) return null;
    const warehouseCapacity = [12, 20, 32][d.upgrades.warehouse ?? 0];
    const pending = d.orders.reduce((sum: number, o: any) => sum + o.items.length, 0);
    // Returned baskets / a stocker-held box can legitimately overflow the limit in a snapshot.
    if (d.boxes.length + (d.carried ? 1 : 0) + pending > warehouseCapacity + 24) return null;
    // The ledger is an integrity check, not just a statistic: saved stock must reconcile exactly.
    const physicalStock = d.shelves.reduce((sum: number, sh: any) => sum + sh.stock, 0) +
      d.boxes.reduce((sum: number, b: any) => sum + b.qty, 0) + (d.carried?.qty ?? 0);
    if (physicalStock !== d.ledger.received - d.ledger.sold) return null;
    if (UPGRADES.some((u) => (d.upgrades[u.id] ?? 0) > 0 && (u.requires ?? []).some((r) => !(d.upgrades[r] > 0)))) return null;
    if (!record(d.staff) || !roles.every((r) => integer(d.staff[r], 0, r === 'cashier' && (d.upgrades.counter2 ?? 0) > 0 ? 2 : 1))) return null;
    if (roles.some((r) => d.staff[r] > 0) && !(d.upgrades.hiring > 0)) return null;
    if (!record(d.stats) || !['revenue', 'cogs', 'purchases', 'served', 'lost', 'restocked', 'cleaned'].every((k) => num(d.stats[k]) && d.stats[k] >= 0) || !record(d.stats.sold) || !Object.entries(d.stats.sold).every(([id, v]) => !!PRODUCT[id] && integer(v, 0, 1_000_000_000))) return null;
    if (!Array.isArray(d.objectives) || d.objectives.length > 6 || !d.objectives.every((o: any) => record(o) && ['serve', 'revenue', 'restock', 'clean', 'happy', 'sell'].includes(o.type) && integer(o.target, 1, 1_000_000) && num(o.reward) && o.reward >= 0 && o.reward <= 1_000_000 && typeof o.done === 'boolean' && (o.type === 'sell' ? (typeof o.product === 'string' && !!PRODUCT[o.product]) : o.product === undefined || (typeof o.product === 'string' && !!PRODUCT[o.product])))) return null;
    // Town shops: absent in old saves (migrate to none), validated when present.
    if (d.town !== undefined && (!Array.isArray(d.town) || d.town.length > 50 ||
      !d.town.every((v: unknown) => integer(v, 1, 100)))) return null;
    if (d.stats.town !== undefined && (!num(d.stats.town) || d.stats.town < 0)) return null;
    return {
      ...base, ...d,
      town: d.town ? [...d.town] : [],
      prices: { ...base.prices, ...d.prices },
      staff: { ...base.staff, ...d.staff },
      stats: { ...base.stats, ...d.stats, sold: { ...d.stats.sold } },
      upgrades: { ...d.upgrades },
    };
  } catch { return null; }
}
export const hasSaveData = () => read(KEY) !== null;
export const loadGame = (): GameState | null => { const r = read(KEY); return r ? parseSave(r) : null; };
export const saveGame = (s: GameState) => write(KEY, JSON.stringify(s));
export const clearSave = () => { try { localStorage.removeItem(KEY); } catch { /* storage unavailable */ } };
export function loadSettings(): Settings {
  const fallback = defaultSettings();
  try {
    const d = JSON.parse(read(SETTINGS) ?? '{}');
    if (!record(d)) return fallback;
    const volume = (v: unknown, otherwise: number) => num(v) ? Math.max(0, Math.min(1, v as number)) : otherwise;
    const sensitivity = num(d.sensitivity) ? Math.max(0.3, Math.min(2.5, d.sensitivity)) : fallback.sensitivity;
    const quality = d.quality === 'low' || d.quality === 'medium' || d.quality === 'high' ? d.quality : fallback.quality;
    return { sfx: volume(d.sfx, fallback.sfx), music: volume(d.music, fallback.music), sensitivity, quality };
  } catch { return fallback; }
}
export const saveSettings = (s: Settings) => write(SETTINGS, JSON.stringify(s));

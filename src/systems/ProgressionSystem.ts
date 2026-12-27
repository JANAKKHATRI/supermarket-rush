import { PRODUCT } from '../data/Products';
import { money2, type GameState, type Objective } from './State';

export function dailyObjectives(s: GameState): Objective[] {
  const d = Math.min(s.day, 10);
  const pool: Objective[] = [
    { type: 'serve', target: 6 + d, reward: 20 + d * 3, done: false },
    { type: 'revenue', target: 40 + d * 15, reward: 20 + d * 4, done: false },
    { type: 'restock', target: 20 + d * 3, reward: 15 + d * 2, done: false },
    { type: 'clean', target: 3, reward: 15, done: false },
    { type: 'sell', product: ['bread', 'milk', 'apples', 'water'][s.day % 4], target: 5 + Math.floor(d / 2), reward: 20 + d * 2, done: false },
    { type: 'happy', target: 8, reward: 30, done: false },
  ];
  // deterministic rotation so reloading does not reroll the objectives
  return [0, 1, 2].map((i) => pool[(s.day - 1 + i * 2) % pool.length]);
}
export function progressOf(s: GameState, o: Objective): number {
  const st = s.stats;
  switch (o.type) {
    case 'serve': return st.served;
    case 'revenue': return Math.floor(st.revenue);
    case 'restock': return st.restocked;
    case 'clean': return st.cleaned;
    case 'sell': return st.sold[o.product!] ?? 0;
    case 'happy': return st.lost === 0 ? st.served : 0;
  }
}
export function objectiveText(o: Objective): string {
  switch (o.type) {
    case 'serve': return `Serve ${o.target} customers`;
    case 'revenue': return `Earn $${o.target} today`;
    case 'restock': return `Restock ${o.target} items`;
    case 'clean': return `Clean up ${o.target} spills`;
    case 'sell': return `Sell ${o.target} × ${PRODUCT[o.product!].name}`;
    case 'happy': return `Serve ${o.target} with nobody leaving unhappy`;
  }
}
export function claimObjectives(s: GameState): Objective[] {
  const done = s.objectives.filter((o) => !o.done && progressOf(s, o) >= o.target);
  for (const o of done) { o.done = true; s.money = money2(s.money + o.reward); }
  return done;
}

export interface Challenge { id: string; name: string; desc: string; seconds: number; target: number; metric: (s: GameState) => number; unit: string }
export const CHALLENGES: Challenge[] = [
  { id: 'rush', name: 'Rush Hour', desc: 'Serve 20 customers in 5 minutes. A cashier and stocker help you.', seconds: 300, target: 20, metric: (s) => s.stats.served, unit: 'served' },
  { id: 'stock', name: 'Stock Sprint', desc: 'Restock 30 items in 2 minutes, on your own.', seconds: 120, target: 30, metric: (s) => s.stats.restocked, unit: 'restocked' },
  { id: 'earner', name: 'Big Earner', desc: 'Take $175 at the tills in 5 minutes.', seconds: 300, target: 175, metric: (s) => Math.floor(s.stats.revenue), unit: '$ revenue' },
  { id: 'profit', name: 'Margin Master', desc: 'Make $80 gross profit in 5 minutes. Tune your prices.', seconds: 300, target: 80, metric: (s) => Math.floor(s.stats.revenue - s.stats.cogs), unit: '$ profit' },
];

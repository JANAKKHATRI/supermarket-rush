export interface Upgrade {
  id: string; name: string; icon: string; desc: string;
  costs: number[];                 // one entry per level
  requires?: string[];             // upgrade ids that need level >= 1
}
export const UPGRADES: Upgrade[] = [
  { id: 'shelves', name: 'Additional shelves', icon: '🗄️', desc: '4 more shelf units in the main aisle', costs: [120] },
  { id: 'warehouse', name: 'Larger warehouse', icon: '🏬', desc: 'Storage limit 12 → 20 → 32 boxes', costs: [90, 220] },
  { id: 'deepshelves', name: 'More storage space', icon: '📦', desc: 'Every shelf holds 50% more', costs: [150] },
  { id: 'scanner', name: 'Faster checkout', icon: '⚡', desc: 'You scan 2 items per press; cashier scans a bit faster', costs: [90] },
  { id: 'counter2', name: 'Second checkout', icon: '🧾', desc: 'A second counter and queue', costs: [200], requires: ['scanner'] },
  { id: 'capacity', name: 'Customer capacity', icon: '👥', desc: 'Up to 6 → 10 → 14 shoppers at once', costs: [100, 260] },
  { id: 'pantry', name: 'Pantry range', icon: '☕', desc: 'Unlock flour, sugar, coffee, tea, oil', costs: [90] },
  { id: 'drinks', name: 'Drinks range', icon: '🥤', desc: 'Unlock juice and soda', costs: [70] },
  { id: 'snacks', name: 'Snacks range', icon: '🍫', desc: 'Unlock chocolate, biscuits, cereal', costs: [130], requires: ['shelves'] },
  { id: 'dairy', name: 'Dairy department', icon: '🧀', desc: 'Unlock cheese and butter', costs: [160], requires: ['shelves'] },
  { id: 'decor', name: 'Store decoration', icon: '🪴', desc: 'Plants and banners: better rating, patient shoppers', costs: [70, 200] },
  { id: 'hiring', name: 'Employee hiring', icon: '🧑‍💼', desc: 'Hire staff from day 1 — a cashier can start right away (slow at first)', costs: [60] },
  { id: 'expansion', name: 'Store expansion', icon: '🏗️', desc: 'New east wing with 8 more shelf units', costs: [750], requires: ['shelves'] },
  { id: 'cashiertraining', name: 'Cashier training', icon: '🎓', desc: 'Your slow cashier scans faster each level', costs: [80, 170, 340], requires: ['hiring'] },
];
export const UPGRADE: Record<string, Upgrade> = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

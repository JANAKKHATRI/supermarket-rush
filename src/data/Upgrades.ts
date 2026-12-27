export interface Upgrade {
  id: string; name: string; icon: string; desc: string;
  costs: number[];                 // one entry per level
  requires?: string[];             // upgrade ids that need level >= 1
}
export const UPGRADES: Upgrade[] = [
  { id: 'shelves', name: 'Additional shelves', icon: '🗄️', desc: '4 more shelf units in the main aisle', costs: [250] },
  { id: 'warehouse', name: 'Larger warehouse', icon: '🏬', desc: 'Storage limit 12 → 20 → 32 boxes', costs: [200, 450] },
  { id: 'deepshelves', name: 'More storage space', icon: '📦', desc: 'Every shelf holds 50% more', costs: [320] },
  { id: 'scanner', name: 'Faster checkout', icon: '⚡', desc: 'Scan 2 items per press; cashiers work faster', costs: [180] },
  { id: 'counter2', name: 'Second checkout', icon: '🧾', desc: 'A second counter and queue', costs: [380], requires: ['scanner'] },
  { id: 'capacity', name: 'Customer capacity', icon: '👥', desc: 'Up to 6 → 10 → 14 shoppers at once', costs: [220, 520] },
  { id: 'pantry', name: 'Pantry range', icon: '☕', desc: 'Unlock flour, sugar, coffee, tea, oil', costs: [200] },
  { id: 'drinks', name: 'Drinks range', icon: '🥤', desc: 'Unlock juice and soda', costs: [150] },
  { id: 'snacks', name: 'Snacks range', icon: '🍫', desc: 'Unlock chocolate, biscuits, cereal', costs: [260], requires: ['shelves'] },
  { id: 'dairy', name: 'Dairy department', icon: '🧀', desc: 'Unlock cheese and butter', costs: [320], requires: ['shelves'] },
  { id: 'decor', name: 'Store decoration', icon: '🪴', desc: 'Plants and banners: better rating, patient shoppers', costs: [160, 420] },
  { id: 'hiring', name: 'Employee hiring', icon: '🧑‍💼', desc: 'Lets you hire staff', costs: [260] },
  { id: 'expansion', name: 'Store expansion', icon: '🏗️', desc: 'New east wing with 8 more shelf units', costs: [1500], requires: ['shelves'] },
];
export const UPGRADE: Record<string, Upgrade> = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

export type Category = 'basic' | 'pantry' | 'drinks' | 'snacks' | 'dairy';
export type Shape = 'box' | 'bottle' | 'round' | 'bag' | 'can';
export interface Product {
  id: string; name: string; icon: string; category: Category;
  wholesale: number; price: number;           // price = default selling price
  capacity: number;                           // units per shelf
  demand: number;                             // relative popularity
  shape: Shape; color: number;
}
const p = (id: string, name: string, icon: string, category: Category, wholesale: number, price: number,
  capacity: number, demand: number, shape: Shape, color: number): Product =>
  ({ id, name, icon, category, wholesale, price, capacity, demand, shape, color });

export const PRODUCTS: Product[] = [
  p('milk', 'Milk', '🥛', 'basic', 0.9, 2, 18, 9, 'box', 0xf2f6ff),
  p('bread', 'Bread', '🍞', 'basic', 1.0, 2.2, 16, 9, 'bag', 0xd9a15b),
  p('eggs', 'Eggs', '🥚', 'basic', 1.6, 3.35, 14, 7, 'box', 0xe8d8b0),
  p('apples', 'Apples', '🍎', 'basic', 0.4, 1.05, 24, 8, 'round', 0xd9382b),
  p('bananas', 'Bananas', '🍌', 'basic', 0.3, 0.85, 24, 8, 'round', 0xf4d23c),
  p('rice', 'Rice', '🍚', 'basic', 1.5, 3.2, 16, 5, 'bag', 0xf1ede0),
  p('water', 'Water', '💧', 'basic', 0.3, 0.9, 24, 8, 'bottle', 0x66c4ee),
  p('chips', 'Chips', '🥔', 'basic', 0.8, 1.95, 18, 7, 'bag', 0xf08a24),
  p('flour', 'Flour', '🌾', 'pantry', 0.9, 1.95, 16, 4, 'bag', 0xded3bb),
  p('sugar', 'Sugar', '🧂', 'pantry', 0.9, 2, 16, 5, 'bag', 0xbfe0ff),
  p('coffee', 'Coffee', '☕', 'pantry', 3.2, 6.9, 14, 6, 'can', 0x6b3f24),
  p('tea', 'Tea', '🍵', 'pantry', 2.0, 4.35, 16, 4, 'box', 0x4f9d55),
  p('oil', 'Cooking oil', '🛢️', 'pantry', 2.6, 5.3, 14, 4, 'bottle', 0xe9c02f),
  p('juice', 'Juice', '🧃', 'drinks', 1.2, 2.75, 18, 6, 'box', 0xff9d2e),
  p('soda', 'Soda', '🥤', 'drinks', 0.6, 1.6, 24, 8, 'can', 0xc92a5b),
  p('chocolate', 'Chocolate', '🍫', 'snacks', 1.1, 2.65, 22, 7, 'box', 0x5a2d18),
  p('biscuits', 'Biscuits', '🍪', 'snacks', 1.0, 2.3, 20, 6, 'box', 0xb9772f),
  p('cereal', 'Cereal', '🥣', 'snacks', 2.2, 4.7, 14, 5, 'box', 0x8b4fd1),
  p('cheese', 'Cheese', '🧀', 'dairy', 2.5, 5.3, 14, 6, 'box', 0xffd24a),
  p('butter', 'Butter', '🧈', 'dairy', 1.8, 3.8, 18, 5, 'box', 0xfff0a0),
];
export const PRODUCT: Record<string, Product> = Object.fromEntries(PRODUCTS.map((x) => [x.id, x]));
export const COLD = new Set(['milk', 'eggs', 'cheese', 'butter', 'juice']);

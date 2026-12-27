import { rect, type Rect, type Pt } from './Collision';

export const SHELF_POS: Pt[] = [
  ...[-5, -1.5].flatMap((z) => [-2.4, 0.4, 3.2, 6].map((x) => ({ x, z }))),   // 0-7 starting shelves
  ...[-2.4, 0.4, 3.2, 6].map((x) => ({ x, z: 2 })),                            // 8-11 "additional shelves"
  ...[-5, -1.5, 2, 5.2].flatMap((z) => [11.8, 15.2].map((x) => ({ x, z }))),   // 12-19 east wing
];
export const SHELF_W = 2.2, SHELF_D = 0.8;
export const shelfFront = (i: number): Pt => ({ x: SHELF_POS[i].x, z: SHELF_POS[i].z + 0.95 });

export const COUNTERS = [{ x: -5.5, z: 4.6 }, { x: -8.5, z: 4.6 }];
export const cashierSpot = (c: number): Pt => ({ x: COUNTERS[c].x - 0.95, z: COUNTERS[c].z });
export const queueSpot = (c: number, i: number): Pt => ({ x: COUNTERS[c].x + 1.05, z: COUNTERS[c].z + 0.2 - i * 0.75 });

export const ENTRANCE: Pt = { x: 2, z: 8 };
export const OUTSIDE: Pt = { x: 2, z: 12 };
export const TERMINAL: Pt = { x: -9.4, z: -3.6 };
export const boxSpot = (i: number): Pt & { y: number } => ({
  x: -9.4 + (i % 4) * 0.85, z: -7.4 + (Math.floor(i / 4) % 4) * 0.8, y: 0.28 + Math.floor(i / 16) * 0.55,
});
export const inWarehouse = (p: Pt) => p.x < -5.3 && p.z < -2.3;

export function obstacles(expanded: boolean, shelves: number[], counters: number): Rect[] {
  const east = expanded ? 18 : 9.5;
  const r: Rect[] = [
    rect((-10 + east) / 2, -8.15, east + 10.6, 0.3),           // back wall
    rect(-10.15, 0, 0.3, 16.6),                                // west wall
    rect(east + 0.15, 0, 0.3, 16.6),                           // east wall
    rect((-10 + 0.8) / 2, 8.15, 10.8, 0.3),                    // front wall, left of the door
    rect((3.2 + east) / 2, 8.15, east - 3.2, 0.3),             // front wall, right of the door
    rect(-5.5, -6.1, 0.2, 3.8),                                // warehouse walls
    rect(-8.75, -2.5, 2.5, 0.2),
    rect(TERMINAL.x - 0.15, TERMINAL.z, 0.7, 1.1),             // order desk
  ];
  for (const i of shelves) r.push(rect(SHELF_POS[i].x, SHELF_POS[i].z, SHELF_W, SHELF_D));
  for (let c = 0; c < counters; c++) r.push(rect(COUNTERS[c].x, COUNTERS[c].z, 0.85, 2.2));
  // keep the player on the pavement / car park
  r.push(rect(2, 14.2, 40, 0.4), rect(-10.5, 11, 0.4, 7), rect(18.5, 11, 0.4, 7));
  return r;
}

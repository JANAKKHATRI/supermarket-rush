export interface Rect { x0: number; x1: number; z0: number; z1: number }
export const rect = (x: number, z: number, w: number, d: number): Rect => ({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });

export const blocked = (rects: Rect[], x: number, z: number, r: number) =>
  rects.some((o) => x > o.x0 - r && x < o.x1 + r && z > o.z0 - r && z < o.z1 + r);

/** Move with sliding: each axis is tried separately, in small steps so nothing tunnels. */
export function slide(rects: Rect[], pos: { x: number; z: number }, dx: number, dz: number, r: number) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.1));
  for (let i = 0; i < n; i++) {
    if (!blocked(rects, pos.x + dx / n, pos.z, r)) pos.x += dx / n;
    if (!blocked(rects, pos.x, pos.z + dz / n, r)) pos.z += dz / n;
  }
}

export interface Pt { x: number; z: number }
const CELL = 0.25, MINX = -11, MINZ = -9, W = 120, H = 92; // covers x -11..19, z -9..14

/** Grid A* used by customers and staff. */
export class NavGrid {
  private solid = new Uint8Array(W * H);
  build(rects: Rect[], radius = 0.28) {
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++)
      this.solid[j * W + i] = blocked(rects, MINX + i * CELL, MINZ + j * CELL, radius) ? 1 : 0;
  }
  private cell(p: Pt): number {
    const i = Math.max(0, Math.min(W - 1, Math.round((p.x - MINX) / CELL)));
    const j = Math.max(0, Math.min(H - 1, Math.round((p.z - MINZ) / CELL)));
    if (!this.solid[j * W + i]) return j * W + i;
    for (let r = 1; r < 8; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      const a = i + di, b = j + dj;
      if (a >= 0 && b >= 0 && a < W && b < H && !this.solid[b * W + a]) return b * W + a;
    }
    return j * W + i;
  }
  private point = (c: number): Pt => ({ x: MINX + (c % W) * CELL, z: MINZ + Math.floor(c / W) * CELL });
  private clear(a: Pt, b: Pt): boolean {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (CELL / 2));
    for (let k = 1; k < n; k++) {
      const x = a.x + ((b.x - a.x) * k) / n, z = a.z + ((b.z - a.z) * k) / n;
      if (this.solid[Math.round((z - MINZ) / CELL) * W + Math.round((x - MINX) / CELL)]) return false;
    }
    return true;
  }
  path(from: Pt, to: Pt): Pt[] | null {
    const start = this.cell(from), goal = this.cell(to);
    const g = new Float32Array(W * H).fill(Infinity), came = new Int32Array(W * H).fill(-1);
    const gx = goal % W, gz = Math.floor(goal / W);
    const h = (c: number) => Math.hypot((c % W) - gx, Math.floor(c / W) - gz);
    const heap: [number, number][] = [[h(start), start]];
    g[start] = 0;
    const push = (f: number, c: number) => {
      heap.push([f, c]);
      for (let i = heap.length - 1; i > 0;) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]]; i = p;
      }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ;) {
          let m = i; const l = 2 * i + 1;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (l + 1 < heap.length && heap[l + 1][0] < heap[m][0]) m = l + 1;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
        }
      }
      return top;
    };
    const done = new Uint8Array(W * H);
    while (heap.length) {
      const [, c] = pop();
      if (c === goal) {
        const cells: Pt[] = [];
        for (let k = c; k !== -1; k = came[k]) cells.push(this.point(k));
        cells.reverse();
        const out: Pt[] = [];
        for (let i = 0; i < cells.length - 1;) {
          let j = cells.length - 1;
          while (j > i + 1 && !this.clear(cells[i], cells[j])) j--;
          out.push(cells[j]); i = j;
        }
        return out;
      }
      if (done[c]) continue;
      done[c] = 1;
      const ci = c % W, cj = Math.floor(c / W);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= W || j >= H) continue;
        const n = j * W + i;
        if (this.solid[n] || (di && dj && (this.solid[cj * W + i] || this.solid[j * W + ci]))) continue;
        const cost = g[c] + (di && dj ? 1.414 : 1);
        if (cost < g[n]) { g[n] = cost; came[n] = c; push(cost + h(n), n); }
      }
    }
    return null;
  }
}

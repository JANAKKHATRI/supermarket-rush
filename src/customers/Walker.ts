import { NavGrid, type Pt } from '../world/Collision';
import { Character } from '../world/Characters';

/** Path following shared by customers and staff, with stuck recovery. */
export class Walker {
  path: Pt[] = [];
  goal: Pt | null = null;
  private stuck = 0;
  private fails = 0;
  private last = { x: 0, z: 0 };
  constructor(public body: Character, public speed: number) {}
  get pos() { return this.body.group.position; }

  place(p: Pt) { this.pos.set(p.x, 0, p.z); this.path = []; this.goal = null; this.stuck = this.fails = 0; }
  go(nav: NavGrid, to: Pt) {
    this.goal = { ...to };
    this.path = nav.path(this.pos, to) ?? [to];
    this.stuck = 0;
    this.last = { x: this.pos.x, z: this.pos.z };
  }
  /** Returns true once the goal is reached. */
  step(dt: number, nav: NavGrid): boolean {
    const next = this.path[0];
    if (!next) { this.body.animate(dt, false); return true; }
    const dx = next.x - this.pos.x, dz = next.z - this.pos.z, d = Math.hypot(dx, dz);
    const move = this.speed * dt;
    if (d <= move + 0.04) {
      this.pos.x = next.x; this.pos.z = next.z; this.path.shift();
      if (!this.path.length) this.fails = 0;
    } else {
      this.pos.x += (dx / d) * move; this.pos.z += (dz / d) * move;
      this.body.group.rotation.y = Math.atan2(dx, dz);
    }
    this.body.animate(dt, true);
    this.stuck += dt;
    if (this.stuck > 2.5) {
      if (Math.hypot(this.pos.x - this.last.x, this.pos.z - this.last.z) < 0.4 && this.goal) {
        if (++this.fails >= 3) { this.pos.x = this.goal.x; this.pos.z = this.goal.z; this.path = []; this.fails = 0; }
        else this.go(nav, this.goal);
      }
      this.stuck = 0;
      this.last = { x: this.pos.x, z: this.pos.z };
    }
    return this.path.length === 0;
  }
}

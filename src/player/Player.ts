import * as THREE from 'three';
import { slide, type Rect } from '../world/Collision';
import { CONFIG } from '../data/GameConfig';
import type { InputManager } from '../core/InputManager';

export class Player {
  pos = { x: -2, z: 1 };
  yaw = 0.8;
  pitch = -0.2;
  private bob = 0;
  reset() { this.pos = { x: -2, z: 1 }; this.yaw = 0.8; this.pitch = -0.2; }

  update(dt: number, input: InputManager, camera: THREE.PerspectiveCamera, obstacles: Rect[], sensitivity: number) {
    const k = input.keys;
    this.yaw -= input.lookX * 0.0023 * sensitivity;
    this.pitch = Math.max(-1.25, Math.min(1.1, this.pitch - input.lookY * 0.0023 * sensitivity));
    input.lookX = input.lookY = 0;
    if (k.has('ArrowLeft')) this.yaw += dt * 2.2;
    if (k.has('ArrowRight')) this.yaw -= dt * 2.2;
    let f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - input.stickY;
    let r = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + input.stickX;
    const m = Math.hypot(f, r);
    if (m > 1) { f /= m; r /= m; }
    const sprint = k.has('ShiftLeft') || k.has('ShiftRight') || input.sprintToggle;
    const speed = sprint ? CONFIG.playerSprint : CONFIG.playerWalk;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    slide(obstacles, this.pos, (-sin * f + cos * r) * speed * dt, (-cos * f - sin * r) * speed * dt, 0.3);
    if (m > 0.05) this.bob += dt * speed * 2.6;
    const fov = sprint && m > 0.05 ? 76 : 70;
    if (Math.abs(camera.fov - fov) > 0.1) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 8); camera.updateProjectionMatrix(); }
    camera.position.set(this.pos.x, 1.62 + (m > 0.05 ? Math.sin(this.bob) * 0.028 : 0), this.pos.z);
    camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  /** Pick the candidate closest to the centre of the view and within reach. */
  focus<T extends { x: number; y: number; z: number }>(list: T[]): T | null {
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    let best: T | null = null, score = 0.62;
    for (const t of list) {
      const dx = t.x - this.pos.x, dz = t.z - this.pos.z, dy = t.y - 1.62, flat = Math.hypot(dx, dz);
      if (flat > CONFIG.reach) continue;
      const facing = flat < 0.2 ? 1 : (dx * fx + dz * fz) / flat;
      if (facing < 0.55) continue;
      const len = Math.hypot(flat, dy) || 1;
      const s = (dx * fx * cp + dy * sp + dz * fz * cp) / len - flat * 0.04;
      if (s > score) { score = s; best = t; }
    }
    return best;
  }
}

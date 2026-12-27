import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { part, merge, painted, contactShadow } from './Materials';

const SHIRTS = [0xc0503a, 0x2e6f94, 0x6f4fa8, 0x2f8f5f, 0xd18e2f, 0xa83f5a, 0x39508f, 0x2a8585, 0xe3e3e0, 0x4a4a52];
const PANTS = [0x2f3b55, 0x3d4a5c, 0x5a4a3a, 0x22252b, 0x6b7280];
const SKIN = [0xf1c7a0, 0xdaa57a, 0xbd8157, 0x8a5636, 0xf7d3bb];
const HAIR = [0x2b1d14, 0x5a3820, 0xc49a54, 0x151518, 0x8f8f8f, 0x8c351c];
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];

interface Look { torso: THREE.BufferGeometry; head: THREE.BufferGeometry; upperArm: THREE.BufferGeometry; foreArm: THREE.BufferGeometry; thigh: THREE.BufferGeometry; shin: THREE.BufferGeometry }
const capsule = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 3, 9);
const sphere = (r: number, w = 12, h = 9) => new THREE.SphereGeometry(r, w, h);
const soft = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 2, r);

/** Each body part is one merged mesh, so a detailed person still costs few draw calls. */
function makeLook(shirt: number): Look {
  const skin = pick(SKIN), hair = pick(HAIR), pants = pick(PANTS), longHair = Math.random() < 0.45;
  const torso = merge([
    part(new THREE.CylinderGeometry(0.19, 0.145, 0.5, 14).scale(1, 1, 0.66), shirt, 0, 0.25),
    part(sphere(0.19).scale(1, 0.42, 0.66), shirt, 0, 0.5),
    part(new THREE.CylinderGeometry(0.15, 0.155, 0.12, 14).scale(1, 1, 0.7), pants, 0, -0.02),
    part(new THREE.CylinderGeometry(0.052, 0.06, 0.1, 10), skin, 0, 0.59),
  ]);
  const head = [
    part(sphere(0.125, 16, 12).scale(0.92, 1.1, 0.98), skin, 0, 0),
    part(sphere(0.022, 6, 5).scale(0.8, 1.1, 1), skin, 0, -0.012, 0.122),
    part(sphere(0.028, 6, 5).scale(0.5, 1, 0.7), skin, -0.114, 0, 0),
    part(sphere(0.028, 6, 5).scale(0.5, 1, 0.7), skin, 0.114, 0, 0),
    part(soft(0.045, 0.008, 0.008, 0.003), 0x9a4a45, 0, -0.058, 0.11),
    part(new THREE.SphereGeometry(0.132, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.46).scale(0.95, 1.1, 1.02), hair, 0, 0.012, -0.008, -0.28),
  ];
  for (const x of [-0.043, 0.043]) head.push(
    part(sphere(0.017, 8, 6).scale(1.2, 0.8, 0.5), 0xffffff, x, 0.018, 0.11),
    part(sphere(0.008, 6, 5), 0x2a1c14, x, 0.018, 0.12),
    part(soft(0.045, 0.009, 0.01, 0.003), hair, x, 0.048, 0.112));
  if (longHair) head.push(part(soft(0.24, 0.24, 0.09, 0.04), hair, 0, -0.07, -0.085));
  return {
    torso, head: merge(head),
    upperArm: merge([part(sphere(0.054, 10, 8), shirt), part(capsule(0.05, 0.17), shirt, 0, -0.11), part(sphere(0.048, 8, 6), shirt, 0, -0.245)]),
    foreArm: merge([part(sphere(0.047, 8, 6), shirt), part(capsule(0.042, 0.18), skin, 0, -0.11), part(sphere(0.043, 8, 6).scale(0.75, 1.2, 1), skin, 0, -0.27)]),
    thigh: merge([part(new THREE.CylinderGeometry(0.083, 0.064, 0.43, 10), pants, 0, -0.215)]),
    shin: merge([part(sphere(0.065, 10, 8), pants), part(new THREE.CylinderGeometry(0.064, 0.05, 0.39, 10), pants, 0, -0.195), part(soft(0.12, 0.085, 0.23, 0.035), 0x26201c, 0, -0.41, 0.045)]),
  };
}
const looks = new Map<string, Look>();
function look(shirt?: number): Look {
  // a limited wardrobe keeps GPU memory flat however many shoppers visit
  const key = shirt !== undefined ? `staff${shirt}` : `shopper${Math.floor(Math.random() * 14)}`;
  let l = looks.get(key);
  if (!l) looks.set(key, (l = makeLook(shirt ?? pick(SHIRTS))));
  return l;
}
const basketGeo = merge([
  part(new THREE.CylinderGeometry(0.19, 0.15, 0.17, 4, 1, true).rotateY(Math.PI / 4).scale(1.15, 1, 0.75), 0xc62b36),
  part(new THREE.CylinderGeometry(0.19, 0.15, 0.17, 4, 1, true).rotateY(Math.PI / 4).scale(1.1, 1, 0.7).scale(-1, 1, 1), 0x8e1f27),
  part(new THREE.BoxGeometry(0.2, 0.012, 0.13), 0x8e1f27, 0, -0.082),
  part(new THREE.TorusGeometry(0.105, 0.01, 5, 14, Math.PI), 0x2d2d33, 0, 0.08),
]);

/** An articulated person with a walk cycle (hips, knees, shoulders, elbows). */
export class Character {
  group = new THREE.Group();
  private rig = new THREE.Group();
  private legs: [THREE.Group, THREE.Group][] = [];
  private arms: [THREE.Group, THREE.Group][] = [];
  private meshes: [THREE.Mesh, keyof Look][] = [];
  private upper = new THREE.Group();
  basket: THREE.Mesh;
  private phase = Math.random() * 6;

  constructor(private shirt?: number) {
    const l = look(shirt);
    const mesh = (name: keyof Look, parent: THREE.Object3D, y = 0) => {
      const m = new THREE.Mesh(l[name], painted); m.position.y = y; parent.add(m); this.meshes.push([m, name]); return m;
    };
    const joint = (parent: THREE.Object3D, x: number, y: number) => { const g = new THREE.Group(); g.position.set(x, y, 0); parent.add(g); return g; };
    this.upper.position.y = 0.93;
    mesh('torso', this.upper);
    mesh('head', this.upper, 0.74);
    for (const side of [-1, 1]) {
      const hip = joint(this.rig, side * 0.085, 0.9), knee = joint(hip, 0, -0.43);
      mesh('thigh', hip); mesh('shin', knee);
      this.legs.push([hip, knee]);
      const shoulder = joint(this.upper, side * 0.208, 0.465), elbow = joint(shoulder, 0, -0.27);
      shoulder.rotation.z = side * 0.09;
      mesh('upperArm', shoulder); mesh('foreArm', elbow);
      this.arms.push([shoulder, elbow]);
    }
    this.basket = new THREE.Mesh(basketGeo, painted);
    this.basket.position.set(0.36, 0.64, 0.12);
    this.basket.visible = false;
    this.rig.add(this.upper, this.basket);
    this.rig.scale.setScalar(0.94 + Math.random() * 0.1);
    this.group.add(this.rig, contactShadow(0.4, 0.4, 0, 0, 0.016));
  }
  recolor() {
    const l = look(this.shirt);
    for (const [m, name] of this.meshes) m.geometry = l[name];
  }
  animate(dt: number, moving: boolean) {
    this.phase += dt * (moving ? 7.5 : 1.6);
    const k = Math.min(1, dt * 12);
    this.legs.forEach(([hip, knee], i) => {
      const p = this.phase + i * Math.PI;
      hip.rotation.x += ((moving ? Math.sin(p) * 0.5 : 0) - hip.rotation.x) * k;
      knee.rotation.x += ((moving ? Math.max(0, Math.cos(p)) * 0.85 : 0) - knee.rotation.x) * k;
    });
    this.arms.forEach(([shoulder, elbow], i) => {
      const carrying = i === 1 && this.basket.visible;
      const swing = moving && !carrying ? Math.sin(this.phase + i * Math.PI) * -0.4 : 0;
      shoulder.rotation.x += (swing - shoulder.rotation.x) * k;
      elbow.rotation.x += ((carrying ? -0.15 : moving ? -0.35 : -0.08) - elbow.rotation.x) * k;
    });
    this.upper.position.y = 0.93 + (moving ? Math.abs(Math.cos(this.phase)) * 0.025 : Math.sin(this.phase) * 0.004);
  }
}

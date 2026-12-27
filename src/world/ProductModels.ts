/** A recognisable model and printed label for each product, built from primitives. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PRODUCT } from '../data/Products';
import { part, merge, canvasTex, painted } from './Materials';

const cyl = (rt: number, rb: number, h: number, s = 10, open = false) => new THREE.CylinderGeometry(rt, rb, h, s, 1, open);
const box = (w: number, h: number, d: number, r = 0.012) => new RoundedBoxGeometry(w, h, d, 1, r);
const ball = (r: number, sx = 10, sy = 7) => new THREE.SphereGeometry(r, sx, sy);

export interface Model { body: THREE.BufferGeometry; label: THREE.BufferGeometry | null; labelMat: THREE.Material | null }
const cache = new Map<string, Model>();

function labelMaterial(id: string, bg: string, fg: string, repeat: boolean) {
  const p = PRODUCT[id];
  const tex = canvasTex(256, 128, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#ffffff55'; g.fillRect(0, 8, 256, 10);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // wrapped labels print the design twice so one copy always faces the aisle
    for (const x of repeat ? [64, 192] : [128]) {
      const w = repeat ? 112 : 236;
      g.font = `${repeat ? 38 : 56}px sans-serif`; g.fillText(p.icon, x, repeat ? 48 : 46);
      g.fillStyle = fg; g.font = `bold ${repeat ? 24 : 38}px sans-serif`; g.fillText(p.name, x, 98, w);
    }
  });
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 });
}
const wrap = (r: number, h: number, y: number) => cyl(r, r, h, 14, true).rotateY(-Math.PI / 2).translate(0, y, 0);
const front = (w: number, h: number, y: number, z: number) => new THREE.PlaneGeometry(w, h).translate(0, y, z);

/** Models sit with their base at y = 0 and are about 0.16 wide. */
export function productModel(id: string): Model {
  let m = cache.get(id);
  if (m) return m;
  const color = PRODUCT[id].color;
  const P: THREE.BufferGeometry[] = [];
  let label: THREE.BufferGeometry | null = null, bg = '#ffffff', fg = '#1a202c', around = false;
  const carton = (body: number, h: number, gable: boolean) => {
    P.push(part(box(0.13, h, 0.12), body, 0, h / 2));
    if (gable) {
      P.push(part(cyl(0.001, 0.092, 0.06, 4), body, 0, h + 0.028, 0, 0, Math.PI / 4));
      P.push(part(box(0.13, 0.025, 0.012, 0.003), body, 0, h + 0.062));
      P.push(part(cyl(0.018, 0.018, 0.018, 8), 0x2b6cb0, 0.025, h + 0.035, 0.038, 0.7));
    }
  };
  const bottle = (body: number, cap: number) => {
    P.push(part(cyl(0.062, 0.062, 0.2), body, 0, 0.1), part(cyl(0.024, 0.062, 0.06), body, 0, 0.23),
      part(cyl(0.022, 0.022, 0.035, 8), body, 0, 0.275), part(cyl(0.026, 0.026, 0.028, 8), cap, 0, 0.3));
  };
  switch (id) {
    case 'milk': carton(0xf7f9fc, 0.22, true); label = front(0.12, 0.11, 0.11, 0.062); bg = '#2f7fd1'; fg = '#fff'; break;
    case 'juice': carton(0xff9d2e, 0.22, true); label = front(0.12, 0.11, 0.11, 0.062); bg = '#ffe9c2'; break;
    case 'water': bottle(0x9fdcf7, 0x1d5fa8); label = wrap(0.064, 0.085, 0.11); bg = '#1d6fb8'; fg = '#fff'; around = true; break;
    case 'oil': bottle(0xf0c531, 0xc53030); label = wrap(0.064, 0.09, 0.1); bg = '#2f6b32'; fg = '#fff'; around = true; break;
    case 'soda': case 'coffee': {
      const r = id === 'soda' ? 0.055 : 0.066, h = id === 'soda' ? 0.16 : 0.19;
      P.push(part(cyl(r, r, h, 14), color, 0, h / 2), part(cyl(r * 0.92, r, 0.012, 14), 0xc9ced6, 0, h + 0.006), part(cyl(r * 0.95, r * 0.95, 0.008, 14), 0xc9ced6, 0, 0.004));
      label = wrap(r + 0.0015, h * 0.66, h * 0.5); bg = id === 'soda' ? '#b91c4c' : '#4a2a16'; fg = '#fff'; around = true; break;
    }
    case 'apples': {
      for (const [x, y, z] of [[-0.036, 0.042, 0.01], [0.038, 0.042, -0.012], [0, 0.1, 0]]) {
        P.push(part(ball(0.044).scale(1, 0.92, 1), y > 0.05 ? 0xc92a1e : 0xe04532, x, y, z));
        P.push(part(cyl(0.004, 0.004, 0.022, 4), 0x5a3a1a, x, y + 0.046, z, 0, 0, 0.25));
      }
      break;
    }
    case 'bananas': {
      for (let k = -1; k <= 1; k++) P.push(part(new THREE.TorusGeometry(0.085, 0.018, 6, 9, 1.9), 0xf6d33c, k * 0.032, 0.105, 0, 0, Math.PI / 2 + k * 0.12, -Math.PI / 2 - 0.95));
      P.push(part(cyl(0.012, 0.016, 0.03, 6), 0x6b5a22, 0, 0.075, -0.07, 0.9));
      break;
    }
    case 'bread': {
      P.push(part(new THREE.CapsuleGeometry(0.055, 0.06, 3, 10).rotateZ(Math.PI / 2).scale(1, 1.15, 1.2), 0xd79a4e, 0, 0.066));
      for (const x of [-0.04, 0, 0.04]) P.push(part(box(0.012, 0.006, 0.09, 0.002), 0xf0cf96, x, 0.13, 0, 0, 0.5));
      label = front(0.09, 0.05, 0.06, 0.069); bg = '#fff7e6'; break;
    }
    case 'eggs': {
      P.push(part(box(0.15, 0.055, 0.11), 0xb9a98c, 0, 0.028));
      for (const x of [-0.048, 0, 0.048]) for (const z of [-0.026, 0.026]) P.push(part(ball(0.022, 8, 6).scale(1, 1.3, 1), 0xf3e2c4, x, 0.066, z));
      label = front(0.11, 0.04, 0.03, 0.0565); bg = '#fff4d6'; break;
    }
    case 'chips': case 'rice': case 'flour': case 'sugar': {
      const main = id === 'chips' ? 0xf08a24 : id === 'rice' ? 0xf1ede0 : id === 'flour' ? 0xe6dcc4 : 0xbfe0ff;
      const h = id === 'chips' ? 0.23 : 0.19;
      P.push(part(box(0.14, h, 0.085, 0.035), main, 0, h / 2));
      P.push(part(box(0.13, 0.03, 0.012, 0.004), main, 0, h + 0.006));
      label = front(0.105, h * 0.55, h * 0.45, 0.0445);
      bg = id === 'chips' ? '#c2410c' : id === 'rice' ? '#276749' : id === 'flour' ? '#92602c' : '#2563a8'; fg = '#fff'; break;
    }
    case 'cheese': {
      const s = new THREE.Shape(); s.moveTo(-0.08, -0.06); s.lineTo(0.08, -0.06); s.lineTo(0.08, 0.06); s.closePath();
      P.push(part(new THREE.ExtrudeGeometry(s, { depth: 0.09, bevelEnabled: false }), 0xffcf3f, 0, 0.06, -0.045));
      for (const [x, y] of [[0.045, 0.045], [0.01, 0.028], [0.06, 0.085]]) P.push(part(cyl(0.012, 0.012, 0.004, 8), 0xe0a81e, x, y, 0.046, Math.PI / 2));
      break;
    }
    case 'butter': P.push(part(box(0.15, 0.06, 0.09), 0xfff0a0, 0, 0.03)); label = front(0.12, 0.045, 0.03, 0.0465); bg = '#f6d94a'; break;
    case 'chocolate': P.push(part(box(0.1, 0.2, 0.03), 0x5a2d18, 0, 0.1)); label = front(0.095, 0.13, 0.11, 0.0165); bg = '#7b2d6b'; fg = '#fff'; break;
    case 'cereal': P.push(part(box(0.15, 0.25, 0.07), 0x8b4fd1, 0, 0.125)); label = front(0.14, 0.19, 0.125, 0.0365); bg = '#f6c945'; break;
    case 'tea': P.push(part(box(0.13, 0.14, 0.09), 0x3f8a46, 0, 0.07)); label = front(0.12, 0.1, 0.07, 0.0465); bg = '#e6f4d9'; fg = '#22542b'; break;
    default: P.push(part(box(0.15, 0.17, 0.08), color, 0, 0.085)); label = front(0.13, 0.12, 0.085, 0.0415); bg = '#fdf1d8';
  }
  m = { body: merge(P), label, labelMat: label ? labelMaterial(id, bg, fg, around) : null };
  cache.set(id, m);
  return m;
}
/** A single loose item, e.g. on the checkout belt. */
export function productMesh(id: string) {
  const m = productModel(id), g = new THREE.Group();
  g.add(new THREE.Mesh(m.body, painted));
  if (m.label) g.add(new THREE.Mesh(m.label, m.labelMat!));
  return g;
}

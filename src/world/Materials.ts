/** Shared materials and procedurally painted textures (no image files to download). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const cache = new Map<string, THREE.MeshStandardMaterial>();
export function surface(color: number, roughness = 0.7, metalness = 0): THREE.MeshStandardMaterial {
  const key = `${color}|${roughness}|${metalness}`;
  let m = cache.get(key);
  if (!m) cache.set(key, (m = new THREE.MeshStandardMaterial({ color, roughness, metalness })));
  return m;
}
/** For merged models that carry their colours per vertex: one material, one draw call. */
export const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });

/** Colour a geometry and move it into place, ready for merging. */
export function part(g: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  out.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
  const c = new THREE.Color(color), n = out.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return out;
}
export const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts)!;

export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function speckle(g: CanvasRenderingContext2D, w: number, h: number, n: number, alpha: number) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${alpha})` : `rgba(255,255,255,${alpha * 1.5})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}
/** Polished porcelain tiles: 4 × 4 tiles of half a metre per texture repeat. */
export function floorTexture(base: string, grout: string) {
  const t = canvasTex(512, 512, (g) => {
    g.fillStyle = base; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * 0.05})`;
      g.fillRect(i * 128, j * 128, 128, 128);
    }
    speckle(g, 512, 512, 3500, 0.07);
    g.strokeStyle = grout; g.lineWidth = 3;
    for (let k = 0; k <= 512; k += 128) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 512); g.moveTo(0, k); g.lineTo(512, k); g.stroke(); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
export function noiseTexture(base: string, n: number, alpha: number) {
  const t = canvasTex(256, 256, (g) => { g.fillStyle = base; g.fillRect(0, 0, 256, 256); speckle(g, 256, 256, n, alpha); });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Soft contact shadow ("ambient occlusion" painted under objects): cheap and works on any device. */
const shadowTex = canvasTex(128, 128, (g) => {
  g.filter = 'blur(14px)'; g.fillStyle = '#000'; g.fillRect(24, 24, 80, 80);
});
const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.45, depthWrite: false });
const shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
export function contactShadow(w: number, d: number, x = 0, z = 0, y = 0.012) {
  const m = new THREE.Mesh(shadowGeo, shadowMat);
  m.scale.set(w * 1.6, 1, d * 1.6); m.position.set(x, y, z); m.renderOrder = 1;
  return m;
}

const cheap = new WeakMap<THREE.Material, THREE.MeshLambertMaterial>();
/**
 * Reflective materials are expensive on weak GPUs. Outside High quality every mesh borrows a
 * simpler twin with the same colour and texture. Safe to call repeatedly; new meshes are picked up.
 */
export function setMaterialDetail(root: THREE.Object3D, rich: boolean, quality: 'low' | 'medium' | 'high') {
  const sharpness = rich ? 8 : quality === 'low' ? 1 : 2;
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (o.renderOrder === 1) o.visible = quality !== 'low';   // soft contact shadows
    const map = (o.material as THREE.MeshBasicMaterial).map;
    if (map && map.anisotropy !== sharpness) { map.anisotropy = sharpness; map.needsUpdate = true; }
    const current = o.material as THREE.Material;
    // the scene assigns fresh Standard materials over time (restocked shelves, rebuilt walls)
    if (current instanceof THREE.MeshStandardMaterial) o.userData.rich = current;
    const full = o.userData.rich as THREE.MeshStandardMaterial | undefined;
    if (!full || !(current instanceof THREE.MeshStandardMaterial || current.userData.cheap)) return;
    if (rich) { o.material = full; return; }
    let twin = cheap.get(full);
    if (!twin) {
      twin = new THREE.MeshLambertMaterial({ color: full.color, map: full.map, vertexColors: full.vertexColors, transparent: full.transparent, opacity: full.opacity, side: full.side, depthWrite: full.depthWrite });
      twin.userData.cheap = true;
      full.addEventListener('dispose', () => twin!.dispose());
      cheap.set(full, twin);
    }
    o.material = twin;
  });
}

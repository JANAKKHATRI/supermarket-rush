import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { surface, painted, part, merge, canvasTex, floorTexture, noiseTexture, contactShadow } from './Materials';
import { productModel, productMesh } from './ProductModels';
import { SHELF_POS, SHELF_W, SHELF_D, COUNTERS, TERMINAL, boxSpot } from './Layout';
import { PRODUCT, COLD } from '../data/Products';
import type { GameState } from '../systems/State';
import { activeShelves, lvl, shelfCapacity } from '../systems/InventorySystem';
import type { Item } from '../systems/CheckoutSystem';

const unit = new THREE.BoxGeometry(1, 1, 1);
const rounded = new RoundedBoxGeometry(1, 1, 1, 2, 0.04);
const LEVELS = [0.205, 0.745, 1.285];
const PRODUCE = new Set(['apples', 'bananas', 'bread']);

function sign(text: string, w: number, h: number, bg = '#17603c', fg = '#fff') {
  const tex = canvasTex(1024, Math.max(64, Math.round((1024 * h) / w)), (g) => {
    const H = g.canvas.height;
    g.fillStyle = bg; g.fillRect(0, 0, 1024, H);
    g.strokeStyle = '#ffffff66'; g.lineWidth = H * 0.04; g.strokeRect(H * 0.08, H * 0.08, 1024 - H * 0.16, H * 0.84);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = H * 0.56;
    g.font = `bold ${size}px sans-serif`;
    while (g.measureText(text).width > 960) g.font = `bold ${(size -= 3)}px sans-serif`;
    g.fillText(text, 512, H / 2);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
}
const glassMat = new THREE.MeshStandardMaterial({ color: 0xcfeaff, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.4, depthWrite: false, side: THREE.DoubleSide });
const glow = (color: number) => new THREE.MeshBasicMaterial({ color });

/** Collects static boxes and merges them per colour, so the building costs few draw calls. */
class Batch {
  private parts = new Map<number, THREE.BufferGeometry[]>();
  box(color: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z);
    (this.parts.get(color) ?? this.parts.set(color, []).get(color)!).push(g);
  }
  geo(color: number, g: THREE.BufferGeometry, x: number, y: number, z: number) {
    const n = g.index ? g.toNonIndexed() : g; n.translate(x, y, z);
    const k = -color - 1;   // kept apart from the indexed boxes, which merge separately
    (this.parts.get(k) ?? this.parts.set(k, []).get(k)!).push(n);
  }
  build(into: THREE.Group, shadows = true) {
    for (const [color, list] of this.parts) {
      const m = new THREE.Mesh(merge(list), surface(color < 0 ? -color - 1 : color, 0.62));
      m.castShadow = shadows; m.receiveShadow = true; into.add(m);
      list.forEach((g) => g.dispose());
    }
    this.parts.clear();
  }
}

interface ShelfView { group: THREE.Group; goods: THREE.InstancedMesh; labels: THREE.InstancedMesh; label: THREE.Mesh; fridge: THREE.Group; wood: THREE.Group; key: string }

export class Supermarket {
  root = new THREE.Group();
  private building = new THREE.Group();
  private extras = new THREE.Group();
  private shelves: ShelfView[] = [];
  private counters: THREE.Group[] = [];
  private boxes = new THREE.Group();
  private belt = [new THREE.Group(), new THREE.Group()];
  private boxKey = '';
  private layoutKey = '';
  private boxMats = new Map<string, THREE.Material>();
  private floorMats: THREE.MeshStandardMaterial[] = [];
  litter: { x: number; z: number; mesh: THREE.Mesh }[] = [];
  private litterGeo = new THREE.CircleGeometry(0.28, 7);
  private litterMat = new THREE.MeshStandardMaterial({ color: 0x6b4a28, roughness: 0.15, transparent: true, opacity: 0.85 });
  openSign!: THREE.Mesh;
  lowDetail = false;
  private ceiling = new THREE.Group();
  private signOpen = sign('OPEN', 1.1, 0.45, '#1f9d55').material;
  private signClosed = sign('CLOSED – press to open', 1.1, 0.45, '#c53030').material;
  private truck = new THREE.Group();
  private truckTime = 0;

  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    this.root.add(this.building, this.ceiling, this.extras, this.boxes, ...this.belt);
    for (let i = 0; i < SHELF_POS.length; i++) this.shelves.push(this.makeShelf(i));
    for (let c = 0; c < 2; c++) this.counters.push(this.makeCounter(c));
    this.makeTruck();
    this.makeOutside();
  }

  private makeShelf(i: number): ShelfView {
    const group = new THREE.Group(); group.position.set(SHELF_POS[i].x, 0, SHELF_POS[i].z);
    const b = new Batch();
    const W = SHELF_W, D = SHELF_D;
    b.box(0xd5dae2, 0, 0.93, 0, W - 0.06, 1.74, 0.04);                          // back panel
    for (const sx of [-1, 1]) {
      b.box(0x6d7686, sx * (W / 2 - 0.025), 0.93, 0, 0.05, 1.86, 0.09);         // uprights
      b.box(0x8b94a3, sx * (W / 2 - 0.025), 0.1, 0, 0.05, 0.2, D);
    }
    for (const side of [-1, 1]) {                                               // double sided
      for (const y of LEVELS) {
        b.box(0xeef1f5, 0, y - 0.018, side * D / 4, W - 0.1, 0.028, D / 2);
        b.box(0xf6c945, 0, y - 0.028, side * (D / 2 + 0.004), W - 0.1, 0.048, 0.012); // price rail
        for (let k = -2; k <= 2; k++) b.box(0xfafafa, k * 0.4, y - 0.028, side * (D / 2 + 0.012), 0.13, 0.038, 0.006);
      }
      b.box(0x3f4654, 0, 0.075, side * (D / 2 - 0.04), W - 0.1, 0.15, 0.04);    // kick plate
    }
    b.box(0x6d7686, 0, 1.85, 0, W, 0.05, 0.12);
    b.build(group);
    group.add(contactShadow(W, D));

    const wood = new THREE.Group(), wb = new Batch();
    for (const sx of [-1, 1]) wb.box(0x9a6a3c, sx * (W / 2 + 0.008), 0.9, 0, 0.02, 1.8, D);
    for (const side of [-1, 1]) for (const y of LEVELS) wb.box(0xa9763f, 0, y + 0.015, side * (D / 2 - 0.008), W - 0.1, 0.06, 0.018);
    wb.box(0x3f7d46, 0, 1.93, 0, W, 0.1, 0.16);
    wb.build(wood);

    const fridge = new THREE.Group(), fb = new Batch();
    fb.box(0xf2f5f8, 0, 1.96, 0, W + 0.06, 0.22, D + 0.1);
    for (const side of [-1, 1]) {
      for (const sx of [-1, -0.333, 0.333, 1]) fb.box(0xaab3c0, sx * (W / 2 - 0.02), 0.99, side * (D / 2 + 0.05), 0.035, 1.72, 0.035);
      for (const y of [0.14, 1.85]) fb.box(0xaab3c0, 0, y, side * (D / 2 + 0.05), W, 0.04, 0.035);
      for (const sx of [-0.62, 0.05, 0.72]) fb.box(0x4a5260, sx, 0.98, side * (D / 2 + 0.075), 0.022, 0.36, 0.022);
      const door = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.04, 1.7), glassMat);
      door.position.set(0, 0.99, side * (D / 2 + 0.048)); door.renderOrder = 2; fridge.add(door);
      const strip = new THREE.Mesh(unit, glow(0xeaf8ff)); strip.scale.set(W - 0.1, 0.025, 0.03); strip.position.set(0, 1.83, side * (D / 2 - 0.03)); fridge.add(strip);
      const name = sign('❄ CHILLED', 1.0, 0.17, '#1d5fa8'); name.position.set(0, 1.96, side * (D / 2 + 0.056)); if (side < 0) name.rotation.y = Math.PI; fridge.add(name);
    }
    fb.build(fridge, false);
    group.add(wood, fridge);

    const goods = new THREE.InstancedMesh(unit, painted, 144), labels = new THREE.InstancedMesh(unit, painted, 144);
    for (const m of [goods, labels]) { m.count = 0; m.visible = false; group.add(m); m.castShadow = false; m.receiveShadow = true; }
    const label = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.27), new THREE.MeshBasicMaterial());
    label.position.set(0, 2.24, 0.004);
    const back = new THREE.Mesh(label.geometry, label.material);   // readable from the other aisle too
    back.rotation.y = Math.PI; back.position.z = -0.008;
    label.add(back);
    group.add(label);
    this.root.add(group);
    return { group, goods, labels, label, fridge, wood, key: '' };
  }

  private makeCounter(c: number) {
    const group = new THREE.Group(); group.position.set(COUNTERS[c].x, 0, COUNTERS[c].z);
    const b = new Batch();
    b.box(0x8a5a33, 0, 0.47, 0, 0.76, 0.78, 2.16);
    for (let z = -0.9; z <= 0.9; z += 0.36) b.box(0x6e4526, 0.385, 0.47, z, 0.012, 0.72, 0.03);
    b.box(0x2a2e36, 0, 0.05, 0, 0.66, 0.1, 2.06);
    b.geo(0xd9dde3, new RoundedBoxGeometry(0.85, 0.07, 2.24, 2, 0.02), 0, 0.89, 0);
    b.box(0x1b1d22, 0.02, 0.93, -0.3, 0.56, 0.012, 1.4);                        // belt
    for (const sx of [-0.27, 0.31]) b.box(0xb9c0ca, sx, 0.95, -0.3, 0.025, 0.03, 1.45);
    b.geo(0x2c313b, new RoundedBoxGeometry(0.34, 0.14, 0.4, 2, 0.03), -0.2, 0.99, 0.75);  // till
    b.box(0x2c313b, -0.24, 1.14, 0.75, 0.05, 0.2, 0.06);
    b.geo(0x1d2128, new RoundedBoxGeometry(0.06, 0.24, 0.34, 2, 0.015), -0.22, 1.31, 0.75);
    b.box(0x20242c, 0.16, 0.945, 0.55, 0.26, 0.025, 0.24);
    b.box(0x2c313b, 0.34, 1.02, 0.95, 0.09, 0.16, 0.07);                        // card reader
    b.build(group);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.2), glow(0x4ade80)); screen.rotation.y = -Math.PI / 2; screen.position.set(-0.253, 1.31, 0.75); group.add(screen);
    const laser = new THREE.Mesh(unit, glow(0xff3030)); laser.scale.set(0.18, 0.006, 0.012); laser.position.set(0.16, 0.962, 0.55); group.add(laser);
    for (const ry of [Math.PI / 2, -Math.PI / 2]) { const s = sign(`CHECKOUT ${c + 1}`, 0.9, 0.24); s.position.set(0, 2.25, 1); s.rotation.y = ry; group.add(s); }
    const pole = new THREE.Mesh(unit, surface(0x9aa3b2, 0.3, 0.7)); pole.scale.set(0.035, 1.22, 0.035); pole.position.set(0, 1.55, 1.04); group.add(pole);
    group.add(contactShadow(0.85, 2.2));
    this.belt[c].position.set(COUNTERS[c].x, 0.94, COUNTERS[c].z);
    this.root.add(group);
    return group;
  }

  private buildBuilding(expanded: boolean, decor: number, warehouse: number) {
    for (const g of [this.building, this.ceiling]) {
      g.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry !== unit && o.geometry !== rounded && !o.userData.shared) o.geometry.dispose();
        // signs paint their own textures: free them, except the reusable open/closed pair
        const m = o instanceof THREE.Mesh ? o.material as THREE.MeshBasicMaterial : null;
        if (m?.map && m !== this.signOpen && m !== this.signClosed) { m.map.dispose(); m.dispose(); } });
      g.clear();
    }
    const east = expanded ? 18 : 9.5, width = east + 10, cx = (east - 10) / 2;
    const floor = (w: number, d: number, x: number, z: number, y: number, tex: THREE.Texture, rough: number) => {
      tex.repeat.set(w / 2, d / 2);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: rough, metalness: 0.05 }));
      this.floorMats.push(m.material);
      m.position.set(x, y, z); m.receiveShadow = true; this.building.add(m);
    };
    for (const m of this.floorMats) { m.map?.dispose(); m.dispose(); }
    this.floorMats = [];
    floor(width, 16, cx, 0, 0, floorTexture('#ded8cc', '#b6ae9f'), 0.22);
    floor(4.4, 5.5, -7.8, -5.25, 0.004, noiseTexture('#9b9a95', 5000, 0.1), 0.9);   // stock room concrete
    const b = new Batch();
    b.box(0x8f8a80, cx, -0.12, 0, width, 0.2, 16);
    b.box(0xf6c945, -7.75, 0.008, -2.62, 4.4, 0.004, 0.1);                      // safety line
    const wall = 0xefe8da, trim = 0x17603c;
    b.box(wall, cx, 1.7, -8.15, width + 0.6, 3.4, 0.3);
    b.box(wall, -10.15, 1.7, 0, 0.3, 3.4, 16.6);
    b.box(wall, east + 0.15, 1.7, 0, 0.3, 3.4, 16.6);
    for (const [x, z, w, d] of [[cx, -7.985, width, 0.03], [-9.985, 0, 0.03, 16], [east - 0.015, 0, 0.03, 16]]) {
      b.box(trim, x, 2.82, z, w, 0.42, d);
      b.box(0xf6c945, x, 2.57, z, w, 0.06, d);
      b.box(0x8b8478, x, 0.08, z, w, 0.16, d);                                  // skirting
    }
    for (const [x0, x1] of [[-10, 0.8], [3.2, east]]) {                          // glass front
      const mid = (x0 + x1) / 2, w = x1 - x0;
      b.box(wall, mid, 0.3, 8.15, w, 0.6, 0.3);
      b.box(wall, mid, 3.0, 8.15, w, 0.8, 0.3);
      for (let x = x0; x <= x1 + 0.01; x += w / Math.max(1, Math.round(w / 1.8))) b.box(0x454c59, x, 1.6, 8.15, 0.07, 2.0, 0.14);
      b.box(0x454c59, mid, 2.2, 8.15, w, 0.05, 0.14);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, 2), glassMat);
      glass.position.set(mid, 1.6, 8.15); glass.renderOrder = 2; this.building.add(glass);
    }
    b.box(wall, 2, 3.0, 8.15, 2.4, 0.8, 0.3);
    for (const x of [0.86, 3.14]) b.box(0x454c59, x, 1.3, 8.15, 0.12, 2.6, 0.2); // door frame
    b.box(0x454c59, 2, 2.56, 8.15, 2.4, 0.1, 0.22);
    b.box(0x2f333b, 2, 0.008, 7.5, 2.2, 0.012, 1.0);                            // door mat
    b.box(0x6b7385, -5.5, 1.1, -6.1, 0.2, 2.2, 3.8);                             // stock room walls
    b.box(0x6b7385, -8.75, 1.1, -2.5, 2.5, 2.2, 0.2);
    b.box(0x596070, -7.5, 1.2, -7.98, 2.4, 2.4, 0.06);                           // delivery shutter
    for (let y = 0.14; y < 2.35; y += 0.14) b.box(0x8b93a3, -7.5, y, -7.93, 2.3, 0.03, 0.03);
    for (const x of [-8.76, -6.24]) b.box(0xf6c945, x, 1.2, -7.93, 0.1, 2.4, 0.06);
    if (warehouse) for (let k = 0; k < warehouse * 2; k++) b.box(0xdd8a2e, -9.9, 0.6 + (k % 2) * 0.8, -5.5 - Math.floor(k / 2) * 1.2, 0.2, 0.08, 1);
    b.box(0x8b5e34, TERMINAL.x - 0.15, 0.76, TERMINAL.z, 0.7, 0.06, 1.1);        // order desk
    for (const dz of [-0.5, 0.5]) b.box(0x6e4526, TERMINAL.x - 0.15, 0.37, TERMINAL.z + dz, 0.66, 0.74, 0.05);
    b.box(0x20242e, TERMINAL.x - 0.34, 0.88, TERMINAL.z, 0.05, 0.18, 0.08);
    b.geo(0x20242e, new RoundedBoxGeometry(0.06, 0.44, 0.68, 2, 0.02), TERMINAL.x - 0.32, 1.17, TERMINAL.z);
    b.box(0x2f333b, TERMINAL.x, 0.805, TERMINAL.z, 0.18, 0.025, 0.46);
    // wire shopping carts and a stack of baskets by the entrance
    for (let k = 0; k < 3; k++) {
      const x = 4.3 + k * 0.62;
      for (let y = 0.55; y <= 0.91; y += 0.12) {
        for (const sx of [-0.23, 0.23]) b.box(0xbcc4d0, x + sx, y, 7.35, 0.014, 0.014, 0.66);
        for (const sz of [-0.33, 0.33]) b.box(0xbcc4d0, x, y, 7.35 + sz, 0.47, 0.014, 0.014);
      }
      for (let dz = -0.33; dz <= 0.34; dz += 0.11) for (const sx of [-0.23, 0.23]) b.box(0xbcc4d0, x + sx, 0.73, 7.35 + dz, 0.01, 0.37, 0.01);
      for (let dx = -0.23; dx <= 0.24; dx += 0.115) for (const sz of [-0.33, 0.33]) b.box(0xbcc4d0, x + dx, 0.73, 7.35 + sz, 0.01, 0.37, 0.01);
      b.box(0xbcc4d0, x, 0.54, 7.35, 0.46, 0.012, 0.66);
      for (const sx of [-0.2, 0.2]) for (const sz of [-0.26, 0.26]) {
        b.box(0x8f98a8, x + sx, 0.33, 7.35 + sz, 0.025, 0.44, 0.025);
        b.geo(0x1f2228, new THREE.CylinderGeometry(0.06, 0.06, 0.04, 10).rotateZ(Math.PI / 2), x + sx, 0.07, 7.35 + sz);
      }
      b.box(0xc62b36, x, 0.98, 7.72, 0.52, 0.045, 0.045);
      b.geo(0xc62b36, new RoundedBoxGeometry(0.5, 0.15, 0.36, 2, 0.04), 0.2, 0.1 + k * 0.16, 7.5);
    }
    if (decor >= 1) for (const [x, z] of [[-4.7, -7.5], [8.8, -7.5], [8.8, 7.3], [-9.4, 7.3]]) {
      b.geo(0xb5652f, new THREE.CylinderGeometry(0.28, 0.2, 0.46, 12), x, 0.23, z);
      for (const [dx, y, dz, r] of [[0, 0.75, 0, 0.34], [0.16, 1.02, 0.08, 0.24], [-0.14, 1.08, -0.06, 0.22], [0, 1.3, 0, 0.18]]) b.geo(y > 1 ? 0x3f9e5a : 0x2f7d44, new THREE.IcosahedronGeometry(r, 1), x + dx, y, z + dz);
      this.building.add(contactShadow(0.5, 0.5, x, z));
    }
    if (decor >= 2) for (let x = -9.5; x < east; x += 0.6) b.geo([0xe4572e, 0xf2a541, 0x2e86ab][Math.abs(Math.round(x / 0.6)) % 3], new THREE.ConeGeometry(0.16, 0.34, 3).rotateZ(Math.PI), x, 2.4, -7.9);
    b.build(this.building);
    // darkening where walls meet the floor
    this.building.add(contactShadow(width * 0.62, 0.45, cx, -8), contactShadow(0.45, 10, -10, 0), contactShadow(0.45, 10, east, 0));

    // suspended ceiling with light panels (hidden when the camera looks in from above)
    const tiles = floorTexture('#e9e7e2', '#c4c1ba'); tiles.repeat.set(width / 2.4, 16 / 2.4);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(width, 16).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ map: tiles, color: 0xd9d9d9 }));
    ceil.position.set(cx, 3.4, 0); this.ceiling.add(ceil);
    this.floorMats.push(ceil.material as unknown as THREE.MeshStandardMaterial);
    const lamps: THREE.BufferGeometry[] = [], halos: THREE.BufferGeometry[] = [];
    for (let x = -7.5; x < east - 1; x += 3.6) for (const z of [-6.4, -3.2, 0.3, 3.8, 6.6]) {
      lamps.push(new THREE.PlaneGeometry(1.3, 0.34).rotateX(Math.PI / 2).translate(x, 3.385, z));
      halos.push(new THREE.PlaneGeometry(1.5, 0.52).rotateX(Math.PI / 2).translate(x, 3.392, z));
    }
    this.ceiling.add(new THREE.Mesh(merge(halos), glow(0x8f949c)), new THREE.Mesh(merge(lamps), glow(0xffffff)));

    const title = sign('FRESH · FRIENDLY · FAST', 6, 0.42); title.position.set(1.5, 2.82, -7.96); this.building.add(title);
    const front = sign('🛒 SUPERMARKET RUSH', 6, 0.7); front.position.set(2, 3.05, 8.32); this.building.add(front);
    const inside = sign('THANK YOU · COME AGAIN', 3, 0.34); inside.position.set(2, 2.95, 7.98); inside.rotation.y = Math.PI; this.building.add(inside);
    for (const [text, color, x, y, z, ry] of [['FARM FRESH 🍎', '#b8432f', 4.5, 1.7, -7.96, 0], ['DAILY DEALS ⭐', '#2563a8', -2.5, 1.7, -7.96, 0], ['BAKERY 🍞', '#92602c', -9.96, 1.8, 0.8, Math.PI / 2]] as const) {
      const s = sign(text, 2.2, 0.8, color); s.position.set(x, y, z); s.rotation.y = ry; this.building.add(s);
    }
    const wh = sign('STOCK ROOM', 1.8, 0.35, '#2d3340'); wh.position.set(-5.38, 2.0, -6); wh.rotation.y = Math.PI / 2; this.building.add(wh);
    const od = sign('ORDERS', 0.66, 0.4, '#2563a8'); od.position.set(TERMINAL.x - 0.283, 1.17, TERMINAL.z); od.rotation.y = Math.PI / 2; this.building.add(od);
    this.openSign = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.45), this.signClosed);
    this.openSign.userData.shared = false;
    this.openSign.position.set(3.85, 1.5, 7.97); this.openSign.rotation.y = Math.PI; this.building.add(this.openSign);
    // contact shadows share one geometry, which must survive rebuilds
    this.building.children.forEach((o) => { if (o.renderOrder === 1) o.userData.shared = true; });
  }

  private makeOutside() {
    const grass = noiseTexture('#6f9a55', 4000, 0.12); grass.repeat.set(30, 25);
    const road = noiseTexture('#4a4e55', 4000, 0.12); road.repeat.set(16, 7);
    for (const [w, d, z, y, tex] of [[60, 50, 0, -0.22, grass], [32, 13, 14.7, -0.1, road]] as const) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
      m.position.set(4, y, z); m.receiveShadow = true; this.extras.add(m);
    }
    const b = new Batch();
    b.box(0xc3beb4, 4, -0.15, 9.2, 32, 0.12, 2);
    for (let x = -9; x <= 18; x += 3) b.box(0xf2f2f2, x, -0.09, 16, 0.1, 0.01, 3.5);
    const colors = [0xb8433f, 0x2e6f94, 0xd9a13b, 0xdfe3e8];
    [-7.5, -4.5, 7.5, 13.5].forEach((x, i) => {
      b.geo(colors[i], new RoundedBoxGeometry(1.7, 0.55, 3.2, 3, 0.2), x, 0.48, 16);
      b.geo(0x243447, new RoundedBoxGeometry(1.45, 0.52, 1.7, 3, 0.2), x, 0.95, 15.85);
      b.geo(colors[i], new RoundedBoxGeometry(1.4, 0.08, 1.2, 2, 0.03), x, 1.22, 15.85);
      for (const sx of [-0.78, 0.78]) for (const sz of [-1.05, 1.05]) b.geo(0x17181b, new THREE.CylinderGeometry(0.3, 0.3, 0.2, 14).rotateZ(Math.PI / 2), x + sx, 0.22, 16 + sz);
      for (const sx of [-0.55, 0.55]) { b.box(0xfff3c4, x + sx, 0.55, 14.39, 0.3, 0.12, 0.02); b.box(0xd62f3c, x + sx, 0.55, 17.61, 0.3, 0.12, 0.02); }
    });
    for (let k = 0; k < 9; k++) {
      const x = -18 + k * 5.5;
      b.geo(0x7a5232, new THREE.CylinderGeometry(0.14, 0.22, 1.8, 8), x, 0.7, -12);
      for (const [dx, y, r] of [[0, 2.3, 1.1], [0.7, 2.0, 0.7], [-0.7, 2.1, 0.75], [0.1, 3.0, 0.7]]) b.geo(y > 2.5 ? 0x46965a : 0x357a48, new THREE.IcosahedronGeometry(r, 1), x + dx, y, -12);
    }
    b.build(this.extras, false);
  }

  private makeTruck() {
    const b = new Batch();
    b.box(0xf4f4f4, 0, 1.4, 0, 3.6, 2, 1.8);
    b.box(0x2e86ab, 2.35, 1.1, 0, 1.1, 1.4, 1.8);
    for (const x of [-1.2, 2.2]) for (const z of [-0.9, 0.9]) b.box(0x222222, x, 0.3, z, 0.7, 0.6, 0.25);
    b.build(this.truck);
    this.truck.visible = false;
    this.truck.position.set(-7.5, 0, -9.6);
    this.root.add(this.truck);
  }
  deliveryArrived() { this.truckTime = 6; this.truck.visible = true; }

  private boxMaterial(id: string) {
    let m = this.boxMats.get(id);
    if (!m) {
      const p = PRODUCT[id];
      const tex = canvasTex(256, 256, (g) => {
        g.fillStyle = '#b98a55'; g.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 900; i++) { g.fillStyle = Math.random() < 0.5 ? '#00000012' : '#ffffff14'; g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 10, 1); }
        g.fillStyle = '#dcc08f99'; g.fillRect(100, 0, 56, 56);                  // tape
        g.strokeStyle = '#7d5a30'; g.lineWidth = 6; g.strokeRect(0, 0, 256, 256);
        g.fillStyle = '#fbfaf6'; g.fillRect(36, 66, 184, 136);
        g.textAlign = 'center'; g.fillStyle = '#222'; g.font = '72px sans-serif'; g.fillText(p.icon, 128, 140);
        g.font = 'bold 30px sans-serif'; g.fillText(p.name, 128, 182, 170);
        g.font = '16px sans-serif'; g.fillText('▲ THIS WAY UP ▲', 128, 236);
      });
      this.boxMats.set(id, (m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 })));
    }
    return m;
  }
  makeBox(id: string) {
    const m = new THREE.Mesh(rounded, this.boxMaterial(id));
    m.scale.set(0.7, 0.5, 0.6); m.castShadow = true;
    return m;
  }

  private updateShelf(i: number, s: GameState, active: boolean) {
    const v = this.shelves[i], data = s.shelves[i];
    v.group.visible = active;
    if (!active) return;
    const id = data.product;
    const key = `${this.lowDetail}|${id}|${data.stock}|${id ? s.prices[id] : 0}|${id ? shelfCapacity(s, id) : 0}`;
    if (key === v.key) return;
    v.key = key;
    v.fridge.visible = !!id && COLD.has(id);
    v.wood.visible = !!id && PRODUCE.has(id);
    const mat = v.label.material as THREE.MeshBasicMaterial;
    mat.map?.dispose();
    mat.map = canvasTex(512, 120, (g) => {
      g.fillStyle = !id ? '#596070' : data.stock ? '#17603c' : '#b42318'; g.fillRect(0, 0, 512, 120);
      g.fillStyle = '#fff'; g.textBaseline = 'middle';
      if (!id) { g.textAlign = 'center'; g.font = 'bold 40px sans-serif'; g.fillText('EMPTY · add any box', 256, 62, 490); return; }
      g.textAlign = 'left'; g.font = 'bold 44px sans-serif'; g.fillText(`${PRODUCT[id].icon} ${PRODUCT[id].name}`, 18, 44, 320);
      g.font = '28px sans-serif'; g.fillText(data.stock ? `${data.stock} of ${shelfCapacity(s, id)} in stock` : 'SOLD OUT', 22, 90);
      g.fillStyle = '#f6c945'; g.fillRect(352, 14, 146, 92);
      g.fillStyle = '#1a202c'; g.textAlign = 'center'; g.font = 'bold 40px sans-serif'; g.fillText(`$${s.prices[id].toFixed(2)}`, 425, 62, 134);
    });
    mat.needsUpdate = true;
    const n = id ? Math.min(data.stock, 36) : 0;
    v.goods.count = v.labels.count = 0;
    v.goods.visible = v.labels.visible = false;
    if (!id || !n) return;
    const model = productModel(id);
    v.goods.geometry = model.body;
    if (model.label) { v.labels.geometry = model.label; v.labels.material = model.labelMat!; }
    const o = new THREE.Object3D();
    let k = 0;
    // every unit shows on both faces, two deep, so the shelf reads as well stocked
    for (const side of [1, -1]) for (const depth of this.lowDetail ? [0.29] : [0.29, 0.12]) for (let u = 0; u < n; u++) {
      o.position.set((-0.93 + Math.floor(u / 3) * 0.169) * side, LEVELS[u % 3], side * depth);
      o.rotation.y = (side > 0 ? 0 : Math.PI) + ((u * 7) % 5 - 2) * 0.035;
      o.scale.setScalar(1);
      o.updateMatrix(); v.goods.setMatrixAt(k, o.matrix); v.labels.setMatrixAt(k, o.matrix); k++;
    }
    v.goods.count = k; v.goods.visible = true;
    v.goods.instanceMatrix.needsUpdate = true; v.goods.computeBoundingSphere();
    if (model.label) { v.labels.count = k; v.labels.visible = true; v.labels.instanceMatrix.needsUpdate = true; v.labels.computeBoundingSphere(); }
  }

  /** Bring the 3D scene in line with the game state (cheap: only rebuilds what changed). */
  sync(s: GameState) {
    const key = `${lvl(s, 'expansion')}|${lvl(s, 'decor')}|${lvl(s, 'warehouse')}`;
    if (key !== this.layoutKey) { this.layoutKey = key; this.buildBuilding(!!lvl(s, 'expansion'), lvl(s, 'decor'), lvl(s, 'warehouse')); }
    const active = new Set(activeShelves(s));
    for (let i = 0; i < this.shelves.length; i++) this.updateShelf(i, s, active.has(i));
    this.counters[1].visible = !!lvl(s, 'counter2');
    this.openSign.material = s.open ? this.signOpen : this.signClosed;
    const bk = s.boxes.map((b) => b.product).join();
    if (bk !== this.boxKey) {
      this.boxKey = bk;
      this.boxes.clear();
      s.boxes.slice(0, 48).forEach((b, i) => {
        const m = this.makeBox(b.product), p = boxSpot(i);
        m.position.set(p.x, p.y, p.z); this.boxes.add(m);
      });
    }
  }

  showBelt(c: number, items: Item[], scanned: number) {
    const g = this.belt[c];
    g.clear();
    items.slice(scanned, scanned + 6).forEach((it, k) => {
      const m = productMesh(it.product);
      m.position.set((k % 2) * 0.2 - 0.08, 0, -0.85 + k * 0.2); g.add(m);
    });
  }

  addLitter(x: number, z: number) {
    if (this.litter.length >= 8) return;
    const mesh = new THREE.Mesh(this.litterGeo, this.litterMat);
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, 0.015, z);
    this.root.add(mesh); this.litter.push({ x, z, mesh });
  }
  removeLitter(i: number) { const [l] = this.litter.splice(i, 1); if (l) this.root.remove(l.mesh); }
  clearLitter() { while (this.litter.length) this.removeLitter(0); }

  update(dt: number, cameraHeight: number) {
    this.ceiling.visible = cameraHeight < 3.3;
    if (this.truckTime > 0) {
      this.truckTime -= dt;
      this.truck.position.x = -7.5 + Math.max(0, this.truckTime - 4) * -8 + Math.max(0, 2 - this.truckTime) * -8;
      if (this.truckTime <= 0) this.truck.visible = false;
    }
  }
}

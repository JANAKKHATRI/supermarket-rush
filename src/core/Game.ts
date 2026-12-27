import * as THREE from 'three';
import { CONFIG, WAGES, type Role } from '../data/GameConfig';
import { PRODUCT } from '../data/Products';
import { UPGRADE } from '../data/Upgrades';
import { newState, emptyStats, money2, type GameState } from '../systems/State';
import * as Inv from '../systems/InventorySystem';
import { recordSale, closeDay, type DayReport } from '../systems/EconomySystem';
import { placeOrder, tickDeliveries } from '../systems/DeliverySystem';
import { buyUpgrade, hire, fire } from '../systems/UpgradeSystem';
import { accrueTown, buyTownShop, upgradeTownShop, townShopName } from '../systems/TownSystem';
import { dailyObjectives, claimObjectives, objectiveText, CHALLENGES, type Challenge } from '../systems/ProgressionSystem';
import { startTransaction, scan, type Transaction } from '../systems/CheckoutSystem';
import * as Save from './SaveManager';
import { AudioManager } from './AudioManager';
import { InputManager } from './InputManager';
import { Player } from '../player/Player';
import { Supermarket } from '../world/Supermarket';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { setMaterialDetail } from '../world/Materials';
import { NavGrid, type Rect } from '../world/Collision';
import { obstacles, SHELF_POS, SHELF_W, COUNTERS, TERMINAL, boxSpot, inWarehouse } from '../world/Layout';
import { CustomerManager, type Customer } from '../customers/CustomerManager';
import { Employees } from '../staff/Employees';
import { UI } from '../ui/UI';
import { Poki } from '../platform/Poki';

export type Screen = 'menu' | 'play' | 'pause' | 'order' | 'inventory' | 'upgrades' | 'staff' | 'town' | 'settings' | 'howto' | 'report' | 'over' | 'challenges' | 'result' | 'confirm';
interface Target { x: number; y: number; z: number; label: string; act: () => void; repeat?: boolean }

export class Game {
  state: GameState = newState();
  screen: Screen = 'menu';
  back: Screen = 'menu';
  settings = Save.loadSettings();
  audio = new AudioManager();
  input: InputManager;
  player = new Player();
  ui: UI;
  report: DayReport | null = null;
  result: { won: boolean; text: string } | null = null;
  challenge: (Challenge & { left: number }) | null = null;
  cart: Record<string, number> = {};
  checkout: { counter: number; customer: Customer; tx: Transaction; wrong: boolean } | null = null;
  target: Target | null = null;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(70, 1, 0.1, 90);
  private sun = new THREE.DirectionalLight(0xfff0d6, 0.95);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x8d8272, 0.9);
  private env: THREE.Texture | null = null;
  world: Supermarket;
  nav = new NavGrid();
  customers: CustomerManager;
  staff: Employees;
  private walls: Rect[] = [];
  private active = false;   // true only while a real game is loaded; menus must never save over it
  private wallKey = '';
  private staffTx: (Transaction | null)[] = [null, null];
  private carried = new THREE.Group();
  private carriedId = '';
  private marker = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.4, 8), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
  private repeatIn = 0;
  private autosaveIn = 10;
  private lastTime = 0;
  private fps = { frames: 0, time: 0, value: 60 };
  private ratioScale = 1;
  private autoReduced = false;   // High was too slow on this device (not saved to settings)
  private detailIn = 0;
  private elapsed = 0;
  private townBank = 0;   // fractional town-shop income not yet paid out

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.settings.quality !== 'low', powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.background = new THREE.Color(0xbfdff5);
    this.scene.fog = new THREE.Fog(0xaedcf5, 35, 80);
    this.scene.add(this.hemi);
    this.sun.position.set(8, 16, 10);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -20; sc.right = sc.top = 20; sc.far = 50;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.002;
    this.scene.add(this.sun, this.camera, this.marker);
    this.marker.rotation.x = Math.PI;
    this.camera.add(this.carried);
    this.carried.position.set(0.33, -0.42, -0.85);
    this.carried.rotation.y = -0.3;
    this.world = new Supermarket(this.scene);
    this.customers = new CustomerManager(this.scene, this.nav, {
      say: (_c, text, bad) => this.ui.toast(text, bad ? 'bad' : 'info'),
      litter: (x, z) => this.world.addLitter(x, z),
    });
    this.staff = new Employees(this.scene, this.nav, {
      cashierWork: (c) => this.cashierWork(c),
      litter: () => this.world.litter,
      clean: (i) => this.clean(i),
      restocked: () => this.audio.play('place'),
      notify: (t) => this.ui.toast(t),
    });
    this.input = new InputManager(canvas);
    this.ui = new UI(uiRoot, this);
    this.input.onPress = (code) => this.press(code);
    this.input.onPointerLockLost = () => { if (this.screen === 'play' && !this.checkout) this.open('pause'); };
    this.input.onTouchDetected = () => this.ui.render();
    addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.save();
        if (this.screen === 'play') this.open('pause');
        this.audio.setMuted(true);
      } else { this.audio.setMuted(false); this.lastTime = 0; }
    });
    addEventListener('pagehide', () => this.save());
    this.applySettings();
    this.rebuild();
    this.world.sync(this.state);
  }

  // ───────────── lifecycle ─────────────
  start() {
    this.ui.render();
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }
  private frame(t: number) {
    const real = this.lastTime ? (t - this.lastTime) / 1000 : 0;
    this.lastTime = t;
    this.adapt(real);
    const dt = Math.min(0.05, real);
    this.elapsed += dt;
    if (this.screen === 'play') this.update(dt);
    else if (this.screen === 'menu') {
      const a = this.elapsed * 0.06;
      this.camera.position.set(1 + Math.sin(a) * 6, 6.5, 6.5);
      this.camera.lookAt(0, 0, -2);
    }
    this.audio.tick();
    if (--this.detailIn <= 0) { this.detailIn = 20; setMaterialDetail(this.scene, this.rich, this.settings.quality); }
    this.world.update(dt, this.camera.position.y);
    this.renderer.render(this.scene, this.camera);
  }
  /** Lower the render resolution if the device cannot keep up, raise it again when it can. */
  private adapt(dt: number) {
    this.fps.frames++; this.fps.time += dt;
    if (this.fps.time < 2) return;
    this.fps.value = Math.round(this.fps.frames / this.fps.time);
    this.fps.frames = 0; this.fps.time = 0;
    if (this.fps.value < 30 && this.rich && this.ratioScale < 0.8 && !document.hidden) { this.autoReduced = true; this.applyDetail(); }
    const next = this.fps.value < 38 ? Math.max(0.55, this.ratioScale - 0.15) : this.fps.value > 55 ? Math.min(1, this.ratioScale + 0.1) : this.ratioScale;
    if (next !== this.ratioScale) { this.ratioScale = next; this.resize(); }
  }
  resize() {
    const q = this.settings.quality;
    const cap = q === 'high' ? 2 : q === 'medium' ? 1.5 : 1;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, cap) * this.ratioScale);
    this.renderer.setSize(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }
  private get rich() { return this.settings.quality === 'high' && !this.autoReduced; }
  applySettings() {
    this.autoReduced = false;
    this.applyDetail();
    this.audio.sfxVolume = this.settings.sfx;
    this.audio.musicVolume = this.settings.music;
    this.audio.apply();
    Save.saveSettings(this.settings);
    this.resize();
  }
  private applyDetail() {
    // reflections and soft fill light from a generated "room"; skipped on Low
    const rich = this.rich;
    if (rich && !this.env) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    }
    this.scene.environment = rich ? this.env : null;
    this.scene.environmentIntensity = 0.42;
    this.hemi.intensity = rich ? 0.7 : 2.25;
    this.sun.intensity = rich ? 0.95 : 1.25;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.shadowMap.enabled = rich;
    this.sun.castShadow = rich;
    setMaterialDetail(this.scene, rich, this.settings.quality);
    if (this.world) this.world.lowDetail = this.settings.quality === 'low';
    this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && !Array.isArray(m)) m.needsUpdate = true; });
  }

  private rebuild() {
    const s = this.state;
    const key = `${Inv.activeShelves(s).length}|${Inv.lvl(s, 'expansion')}|${Inv.lvl(s, 'counter2')}`;
    if (key === this.wallKey) return;
    this.wallKey = key;
    this.walls = obstacles(!!Inv.lvl(s, 'expansion'), Inv.activeShelves(s), Inv.lvl(s, 'counter2') ? 2 : 1);
    this.nav.build(this.walls);
    this.customers.repath();
  }

  private load(state: GameState) {
    this.state = state;
    this.active = true;
    this.customers.clear();
    this.staff.clear();
    this.world.clearLitter();
    this.checkout = null;
    this.staffTx = [null, null];
    this.cart = {};
    this.report = this.result = null;
    this.player.reset();
    this.world.showBelt(0, [], 0); this.world.showBelt(1, [], 0);
    if (!state.objectives.length) state.objectives = dailyObjectives(state);
    state.open = false;
    this.wallKey = '';
    this.rebuild();
    this.world.sync(state);
  }
  newGame() {
    Save.clearSave();
    this.challenge = null;
    this.load(newState());
    this.save();
    void this.play();
  }
  continueGame() {
    const s = Save.loadGame();
    if (!s) { this.ui.toast('The save was damaged, starting a new game', 'bad'); this.newGame(); return; }
    this.challenge = null;
    this.load(s);
    // a day that was interrupted after closing time still needs its report
    if (s.minute >= CONFIG.closeMinute) { this.endDay(); return; }
    void this.play();
  }
  startChallenge(id: string) {
    const c = CHALLENGES.find((x) => x.id === id)!;
    const s = newState();
    s.mode = 'challenge';
    s.tutorial = 99;
    s.money = 500;
    s.upgrades = { shelves: 1, warehouse: 2, scanner: 1, hiring: 1, capacity: id === 'rush' ? 2 : 1 };
    const ids = ['milk', 'bread', 'apples', 'water', 'eggs', 'bananas', 'rice', 'chips'];
    const empty = id === 'stock';
    ids.forEach((p, i) => (s.shelves[i] = { product: p, stock: empty ? 0 : Inv.shelfCapacity(s, p) }));
    s.boxes = [...ids, ...ids].map((product) => ({ product, qty: CONFIG.caseSize }));
    if (id === 'rush') s.staff = { cashier: 1, stocker: 1, cleaner: 1, manager: 1 };
    s.rating = 4;
    s.ledger.received = Inv.totalUnits(s, 0);
    this.load(s);
    this.challenge = { ...c, left: c.seconds };
    s.open = true;
    void this.play();
  }

  async play() {
    this.audio.unlock();
    this.input.reset();
    this.screen = 'play';
    this.input.lock();
    this.lastTime = 0;
    this.ui.render();
    Poki.start();
  }
  /** Ad break at a natural pause (never mid-gameplay), then resume. */
  async breakThenPlay() {
    await Poki.commercialBreak((m) => this.audio.setMuted(m));
    await this.play();
  }
  open(screen: Screen) {
    if (screen === this.screen) return;
    if (screen === 'settings' || screen === 'howto' || screen === 'confirm' || screen === 'challenges') this.back = this.screen;
    if (this.checkout) this.cancelCheckout();
    this.screen = screen;
    this.input.unlock();
    this.input.reset();
    Poki.stop();
    this.audio.play('click');
    this.ui.render();
  }
  quitToMenu() {
    this.save();
    this.active = false;
    this.challenge = null;
    this.customers.clear(); this.staff.clear(); this.world.clearLitter();
    this.open('menu');
  }

  /** What gets written to disk: shoppers' and stockers' goods are returned to stock first. */
  snapshot(): GameState {
    const copy: GameState = JSON.parse(JSON.stringify(this.state));
    for (const c of this.customers.list) for (const it of c.basket) Inv.returnUnits(copy, it.product, 1);
    for (const b of this.staff.held()) copy.boxes.push({ ...b });
    return copy;
  }
  save() {
    if (!this.active || this.state.mode !== 'normal' || this.challenge) return;
    if (!Save.saveGame(this.snapshot()) && !this.warned) { this.warned = true; this.ui.toast('Saving is blocked in this browser', 'bad'); }
  }
  private warned = false;

  // ───────────── simulation ─────────────
  private update(dt: number) {
    const s = this.state;
    this.rebuild();
    this.player.update(dt, this.input, this.camera, this.walls, this.settings.sensitivity);

    if (s.open) {
      if (this.challenge) this.challenge.left -= dt;
      else s.minute = Math.min(CONFIG.closeMinute + 120, s.minute + (dt * (CONFIG.closeMinute - CONFIG.openMinute)) / CONFIG.daySeconds);
    }
    if (s.open && !this.challenge && s.town.length) {
      const r = accrueTown(s, dt, this.townBank);
      this.townBank = r.bank;
      if (r.paid) this.ui.money(r.paid, '🏘️ Town shops');
    }
    const accepting = s.open && (!!this.challenge || s.minute < CONFIG.closeMinute);
    this.customers.update(dt, s, accepting, this.walls, this.challenge?.id === 'rush' || this.challenge?.id === 'earner' || this.challenge?.id === 'profit' ? 0.45 : 1);
    this.staff.update(dt, s);
    for (const order of tickDeliveries(s, dt)) {
      this.world.deliveryArrived();
      this.audio.play('truck');
      this.ui.toast(`🚚 Delivery: ${order.items.length} box${order.items.length > 1 ? 'es' : ''} in the stock room`, 'good');
      this.save();
    }
    // spills slowly hurt the rating
    if (this.world.litter.length > 2) s.rating = Math.max(1, s.rating - dt * 0.002 * (this.world.litter.length - 2));

    this.updateCheckout();
    this.updateTarget(dt);
    this.updateCarried();
    this.updateMarker();
    this.world.sync(s);
    this.tutorial();
    if (!this.challenge) for (const o of claimObjectives(s)) { this.ui.toast(`⭐ ${objectiveText(o)}: +$${o.reward}`, 'good'); this.audio.play('upgrade'); }
    this.ui.update();

    if (this.challenge) {
      const c = this.challenge, value = c.metric(s);
      if (value >= c.target || c.left <= 0) {
        this.result = { won: value >= c.target, text: `${c.name}: ${value} of ${c.target} ${c.unit}` };
        this.audio.play(this.result.won ? 'upgrade' : 'angry');
        this.open('result');
      }
    } else if (s.open && s.minute >= CONFIG.closeMinute) {
      if (s.minute >= CONFIG.closeMinute + 90) { this.cancelCheckout(); this.staffTx = [null, null]; for (const c of [...this.customers.list]) if (c.basket.length) this.customers.abandon(s, c); }
      if (this.customers.list.every((c) => c.state === 'leaving')) this.endDay();
    }
    if ((this.autosaveIn -= dt) <= 0) { this.autosaveIn = 10; this.save(); }
  }

  private endDay() {
    const s = this.state;
    this.customers.clear();
    this.world.clearLitter();
    this.report = closeDay(s);
    if (this.report.bankrupt) {
      Save.clearSave();
      this.staff.clear();
      this.active = false;
      this.screen = 'over';
      this.input.unlock(); Poki.stop(); this.ui.render();
      return;
    }
    s.day += 1; s.minute = CONFIG.openMinute; s.open = false;
    s.stats = emptyStats(); s.objectives = dailyObjectives(s);
    this.screen = 'report';
    this.input.unlock(); Poki.stop(); this.audio.play('cash'); this.ui.render();
    Save.saveGame(this.snapshot());
  }

  // ───────────── interaction ─────────────
  private targets(): Target[] {
    const s = this.state, out: Target[] = [], p = this.player.pos;
    if (inWarehouse(p) && !s.carried) s.boxes.slice(0, 48).forEach((b, i) => {
      const at = boxSpot(i);
      out.push({ x: at.x, y: at.y, z: at.z, label: `Pick up ${PRODUCT[b.product].name} (${b.qty})`, act: () => { if (Inv.pickUpBox(s, i)) this.audio.play('pickup'); } });
    });
    for (const i of Inv.activeShelves(s)) {
      const at = SHELF_POS[i], sh = s.shelves[i];
      const x = Math.max(at.x - SHELF_W / 2 + 0.2, Math.min(at.x + SHELF_W / 2 - 0.2, p.x));
      let label: string;
      if (s.carried) {
        const can = Inv.placeable(s, i, s.carried);
        label = typeof can === 'string' ? can : `Stock ${PRODUCT[s.carried.product].name} (hold)`;
      } else label = sh.product ? `${PRODUCT[sh.product].name}: ${sh.stock}/${Inv.shelfCapacity(s, sh.product)} · bring a box` : 'Empty shelf · bring a box';
      out.push({ x, y: 1, z: at.z, label, repeat: true, act: () => this.stock(i) });
    }
    const counters = Inv.lvl(s, 'counter2') ? 2 : 1;
    for (let c = 0; c < counters; c++) {
      const front = this.customers.front(c);
      out.push({
        x: COUNTERS[c].x, y: 1.1, z: Math.max(COUNTERS[c].z - 0.8, Math.min(COUNTERS[c].z + 0.8, p.z)),
        label: s.staff.cashier > c ? 'Your cashier is working here' : front ? `Serve customer (${front.basket.length} items)` : 'Checkout: waiting for a customer',
        act: () => this.startCheckout(c),
      });
    }
    out.push({ x: TERMINAL.x, y: 1.1, z: TERMINAL.z, label: 'Order stock', act: () => this.open('order') });
    if (!s.open && !this.challenge) out.push({ x: 3.85, y: 1.5, z: 7.9, label: 'Open the store', act: () => this.openStore() });
    this.world.litter.forEach((l, i) => out.push({ x: l.x, y: 0.05, z: l.z, label: 'Clean up spill', act: () => this.clean(i) }));
    return out;
  }
  private updateTarget(dt: number) {
    this.target = this.checkout ? null : this.player.focus(this.targets());
    this.repeatIn -= dt;
    if (this.input.interactHeld && this.target?.repeat && this.state.carried && this.repeatIn <= 0) this.interact();
  }
  interact() {
    if (this.screen !== 'play') return;
    if (this.checkout) { this.scanNext(); return; }
    this.target = this.player.focus(this.targets());
    if (!this.target) return;
    this.repeatIn = 0.28;
    this.target.act();
    this.world.sync(this.state);
  }
  private stock(i: number) {
    const s = this.state, box = s.carried;
    if (!box) { this.ui.toast('Fetch a box from the stock room first'); return; }
    const can = Inv.placeable(s, i, box);
    if (typeof can === 'string') { this.ui.toast(can, 'bad'); this.audio.play('error'); this.repeatIn = 1; return; }
    Inv.stockShelf(s, i, box, 3);
    this.audio.play('place');
    if (box.qty === 0) { s.carried = null; this.ui.toast('Box emptied ✔', 'good'); }
  }
  putBack() {
    if (!this.state.carried) return;
    if (!inWarehouse(this.player.pos)) { this.ui.toast('Return the box to the stock room'); return; }
    Inv.storeCarried(this.state);
    this.audio.play('place');
  }
  openStore() {
    if (this.state.open) return;
    this.state.open = true;
    this.audio.play('happy');
    this.ui.toast('🛎️ The store is open!', 'good');
    if (!this.state.staff.cashier && !this.challenge)
      this.ui.toast('🧾 Tip: hire a cashier early in Staff (H) — cheap, but slow at first', 'info');
  }
  private clean(i: number) {
    if (!this.world.litter[i]) return;
    this.world.removeLitter(i);
    this.state.stats.cleaned++;
    this.audio.play('clean');
  }

  // ───────────── checkout ─────────────
  startCheckout(counter: number) {
    if (this.state.staff.cashier > counter) return;
    const customer = this.customers.front(counter);
    if (!customer) { this.ui.toast('Nobody is waiting at this counter'); return; }
    customer.state = 'paying';
    this.staffTx[counter] = null;
    this.checkout = { counter, customer, tx: startTransaction(customer.basket), wrong: false };
    this.world.showBelt(counter, customer.basket, 0);
    this.input.unlock();
    this.input.reset();
    this.ui.render();
  }
  scanNext() {
    const c = this.checkout;
    if (!c || c.customer.state !== 'paying' || c.tx.scanned >= c.tx.items.length) return;
    scan(this.state, c.tx);
    this.audio.play('beep');
    this.world.showBelt(c.counter, c.tx.items, c.tx.scanned);
    this.ui.render();
  }
  giveChange(amount: number) {
    const c = this.checkout;
    if (!c || c.customer.state !== 'paying' || c.tx.scanned < c.tx.items.length) return;
    if (c.tx.method === 'cash' && Math.abs(amount - c.tx.change) > 0.001) {
      c.wrong = true; c.customer.patience -= 6;
      this.state.rating = Math.max(1, this.state.rating - 0.03);
      this.audio.play('error'); this.ui.render();
      return;
    }
    this.checkout = null;
    this.complete(c.customer, c.tx);
    this.ui.render();
    this.input.lock();
  }
  private complete(customer: Customer, tx: Transaction) {
    const total = recordSale(this.state, tx.items);
    customer.basket = [];
    this.state.rating = Math.min(5, this.state.rating + 0.07 + Inv.lvl(this.state, 'decor') * 0.02);
    this.customers.leave(customer, true);
    this.world.showBelt(customer.counter, [], 0);
    this.audio.play('cash');
    this.ui.money(total, `Receipt · ${tx.items.length} item${tx.items.length > 1 ? 's' : ''} · ${tx.method}`);
  }
  cancelCheckout() {
    const c = this.checkout;
    if (!c) return;
    this.checkout = null;
    if (c.customer.state === 'paying') c.customer.state = 'queued';
    this.ui.render();
  }
  private updateCheckout() {
    const c = this.checkout;
    if (c && (c.customer.state !== 'paying' || Math.hypot(COUNTERS[c.counter].x - this.player.pos.x, COUNTERS[c.counter].z - this.player.pos.z) > 3.5)) this.cancelCheckout();
  }
  private cashierWork(counter: number): boolean {
    if (this.checkout?.counter === counter) return false;
    const c = this.customers.front(counter);
    if (!c) { this.staffTx[counter] = null; return false; }
    let tx = this.staffTx[counter];
    if (!tx || tx.items !== c.basket) tx = this.staffTx[counter] = startTransaction(c.basket);
    c.state = 'paying';
    if (tx.scanned < tx.items.length) { scan(this.state, tx, 1); this.world.showBelt(counter, tx.items, tx.scanned); this.audio.play('beep'); }
    else { this.staffTx[counter] = null; this.complete(c, tx); }
    return true;
  }

  // ───────────── menus actions ─────────────
  confirmOrder() {
    const err = placeOrder(this.state, this.cart, this.staff.held().length);
    if (err) { this.ui.toast(err, 'bad'); this.audio.play('error'); }
    else { this.cart = {}; this.audio.play('cash'); this.ui.toast(`Order placed: arrives in about ${CONFIG.deliverySeconds}s`, 'good'); this.save(); }
    this.ui.render();
  }
  upgrade(id: string) {
    const err = buyUpgrade(this.state, id);
    if (err) { this.ui.toast(err, 'bad'); this.audio.play('error'); }
    else { this.audio.play('upgrade'); this.ui.toast(`${UPGRADE[id].icon} ${UPGRADE[id].name} unlocked!`, 'good'); this.ui.celebrate(); this.rebuild(); this.world.sync(this.state); this.unstick(); this.save(); }
    this.ui.render();
  }
  /** New furniture must never trap the player. */
  private unstick() {
    const p = this.player.pos;
    if (this.walls.some((o) => p.x > o.x0 - 0.3 && p.x < o.x1 + 0.3 && p.z > o.z0 - 0.3 && p.z < o.z1 + 0.3)) this.player.pos = { x: -2, z: 0 };
  }
  hireStaff(r: Role) {
    const err = hire(this.state, r);
    if (err) { this.ui.toast(err, 'bad'); this.audio.play('error'); }
    else { this.audio.play('upgrade'); this.ui.toast(`Hired a ${r} ($${WAGES[r]}/day)`, 'good'); this.save(); }
    this.ui.render();
  }
  fireStaff(r: Role) { fire(this.state, r); this.ui.render(); this.save(); }
  buyShop() {
    const err = buyTownShop(this.state);
    if (err) { this.ui.toast(err, 'bad'); this.audio.play('error'); }
    else {
      this.audio.play('upgrade'); this.ui.celebrate();
      this.ui.toast(`🏘️ ${townShopName(this.state.town.length - 1)} opened! It earns while your store is open`, 'good');
      this.save();
    }
    this.ui.render();
  }
  upgradeShop(i: number) {
    const err = upgradeTownShop(this.state, i);
    if (err) { this.ui.toast(err, 'bad'); this.audio.play('error'); }
    else { this.audio.play('upgrade'); this.ui.toast(`⬆️ ${townShopName(i)} is now level ${this.state.town[i]}`, 'good'); this.save(); }
    this.ui.render();
  }
  setPrice(id: string, delta: number) {
    const base = PRODUCT[id].price;
    this.state.prices[id] = money2(Math.max(PRODUCT[id].wholesale, Math.min(base * 2, this.state.prices[id] + delta)));
    this.world.sync(this.state);
    this.ui.render();
  }

  private press(code: string) {
    this.audio.unlock();
    if (code === 'Escape' || code === 'KeyP') {
      if (this.checkout) this.cancelCheckout();
      else if (this.screen === 'play') this.open('pause');
      else if (['pause', 'order', 'inventory', 'upgrades', 'staff', 'town'].includes(this.screen)) void this.play();
      else if (['settings', 'howto', 'confirm', 'challenges'].includes(this.screen)) this.open(this.back);
      return;
    }
    if (this.screen !== 'play') return;
    const panels: Record<string, Screen> = { KeyO: 'order', KeyI: 'inventory', KeyU: 'upgrades', KeyH: 'staff', KeyT: 'town' };
    if (panels[code] && !this.challenge) this.open(panels[code]);
    else if (code === 'KeyE' || code === 'Click' || (code === 'Space' && this.checkout)) this.interact();
    else if (code === 'KeyQ') this.putBack();
  }

  // ───────────── presentation ─────────────
  private updateCarried() {
    const id = this.state.carried?.product ?? '';
    if (id === this.carriedId) return;
    this.carriedId = id;
    this.carried.clear();
    if (id) { const m = this.world.makeBox(id); m.scale.multiplyScalar(0.55); m.castShadow = false; this.carried.add(m); }
  }
  private updateMarker() {
    const s = this.state, step = s.tutorial;
    const at = step === 0 ? { x: -8.1, z: -6.6, y: 1.5 }
      : step === 1 ? { x: SHELF_POS[4].x, z: SHELF_POS[4].z, y: 2.4 }
      : step === 2 ? { x: 3.85, z: 7.7, y: 2.2 }
      : step === 3 ? { x: COUNTERS[0].x, z: COUNTERS[0].z, y: 2.8 }
      : step === 4 ? { x: TERMINAL.x, z: TERMINAL.z, y: 2.2 } : null;
    this.marker.visible = !!at;
    if (at) this.marker.position.set(at.x, at.y + Math.sin(this.elapsed * 4) * 0.12, at.z);
  }
  private tutorial() {
    const s = this.state;
    if (s.tutorial === 0 && s.carried) s.tutorial = 1;
    if (s.tutorial === 1 && s.stats.restocked > 0) s.tutorial = 2;
    if (s.tutorial === 2 && s.open) s.tutorial = 3;
    if (s.tutorial === 3 && (s.stats.served > 0 || s.day > 1)) s.tutorial = 4;
    if (s.tutorial === 4 && (s.stats.purchases > 0 || s.day > 2)) s.tutorial = 5;
    if (s.tutorial === 5 && (s.staff.cashier > 0 || s.day > 4)) s.tutorial = 6;
  }
  get info() { return { fps: this.fps.value, calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, geometries: this.renderer.info.memory.geometries, textures: this.renderer.info.memory.textures }; }
}

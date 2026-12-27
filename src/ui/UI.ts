import type { Game } from '../core/Game';
import { CONFIG, WAGES, type Role } from '../data/GameConfig';
import { PRODUCT } from '../data/Products';
import { UPGRADES, UPGRADE } from '../data/Upgrades';
import { hasSaveData } from '../core/SaveManager';
import * as Inv from '../systems/InventorySystem';
import { caseCost } from '../systems/DeliverySystem';
import { nextCost, missingRequirement, staffLimit } from '../systems/UpgradeSystem';
import { dailyWages, dailyRent } from '../systems/EconomySystem';
import { objectiveText, progressOf, CHALLENGES } from '../systems/ProgressionSystem';
import { nextShopCost, shopIncomePerDay, shopUpgradeCost, townIncomePerDay, townShopName } from '../systems/TownSystem';

const $ = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}`;
const HINTS = [
  'Walk to the stock room (back-left) and pick up a box.',
  'Carry it to a shelf and hold the interact button to stock it.',
  'Open the store at the sign beside the front door.',
  'When a shopper reaches the checkout, stand at the counter and serve them.',
  'Order more stock at the ORDERS desk before you run out.',
  'Hire a cashier in Staff (H) — cheap early, but slow. Train them later.',
];
const STAFF: [Role, string, string][] = [
  ['cashier', '🧾', 'Scans and takes payment — slow at first, train to speed up'],
  ['stocker', '📦', 'Carries boxes and refills low shelves'],
  ['cleaner', '🧹', 'Mops up spills'],
  ['manager', '📋', 'Re-orders low stock and keeps shoppers patient'],
];

export class UI {
  private hud: HTMLElement;
  private modal: HTMLElement;
  private toasts: HTMLElement;
  private cache = new Map<Element, string>();

  constructor(private root: HTMLElement, private g: Game) {
    root.innerHTML = `<div id="hud"></div><div id="modal"></div><div id="toasts"></div>`;
    this.hud = root.querySelector('#hud')!;
    this.modal = root.querySelector('#modal')!;
    this.toasts = root.querySelector('#toasts')!;
    root.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (el && !(el as HTMLButtonElement).disabled) this.action(el.dataset.act!, el.dataset.arg ?? '');
    });
    root.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('#touch-use')) { g.input.interactHeld = true; g.interact(); }
    });
    for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { if (g.input.touch) g.input.interactHeld = false; });
    root.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement, key = el.dataset.set as 'sfx' | 'music' | 'sensitivity' | 'quality';
      if (!key) return;
      (g.settings as any)[key] = key === 'quality' ? el.value : Number(el.value);
      g.audio.unlock();
      g.applySettings();
    });
  }

  private action(a: string, arg: string) {
    const g = this.g;
    g.audio.unlock();
    if (a !== 'scan' && a !== 'change') g.audio.play('click');
    switch (a) {
      case 'new': if (hasSaveData()) g.open('confirm'); else g.newGame(); break;
      case 'new-yes': g.newGame(); break;
      case 'continue': g.continueGame(); break;
      case 'resume': void g.play(); break;
      case 'next-day': void g.breakThenPlay(); break;
      case 'menu': g.quitToMenu(); break;
      case 'back': g.open(g.back); break;
      case 'open': g.open(arg as any); break;
      case 'open-store': g.openStore(); break;
      case 'challenge': g.startChallenge(arg); break;
      case 'cart': {
        const [id, d] = arg.split(':');
        g.cart[id] = Math.max(0, (g.cart[id] ?? 0) + Number(d));
        this.render(); break;
      }
      case 'order': g.confirmOrder(); break;
      case 'price': { const [id, d] = arg.split(':'); g.setPrice(id, Number(d)); break; }
      case 'upgrade': g.upgrade(arg); break;
      case 'hire': g.hireStaff(arg as Role); break;
      case 'buy-shop': g.buyShop(); break;
      case 'upgrade-shop': g.upgradeShop(Number(arg)); break;
      case 'fire': g.fireStaff(arg as Role); break;
      case 'scan': g.scanNext(); break;
      case 'change': g.giveChange(Number(arg)); break;
      case 'cancel': g.cancelCheckout(); g.input.lock(); break;
      case 'putback': g.putBack(); break;
      case 'sprint': g.input.sprintToggle = !g.input.sprintToggle; this.render(); break;
    }
  }

  private set(el: Element | null, html: string) {
    if (el && this.cache.get(el) !== html) { this.cache.set(el, html); el.innerHTML = html; }
  }

  render() {
    const g = this.g, playing = g.screen === 'play';
    this.root.classList.toggle('touch', g.input.touch);
    this.cache.clear();
    if (!playing) this.root.querySelectorAll('.pop').forEach((el) => el.remove());
    if (!playing) this.hud.innerHTML = '';
    else {
      this.hud.innerHTML = `
        <div id="stats"></div><div id="side"></div>
        <div id="crosshair"></div><div id="prompt"></div><div id="hint"></div>
        <nav id="bar">
          ${g.challenge ? '' : `<button data-act="open" data-arg="order">🚚<span>Order <kbd>O</kbd></span></button>
          <button data-act="open" data-arg="inventory">📋<span>Stock <kbd>I</kbd></span></button>
          <button data-act="open" data-arg="upgrades">⬆️<span>Upgrades <kbd>U</kbd></span></button>
          <button data-act="open" data-arg="staff">🧑‍💼<span>Staff <kbd>H</kbd></span></button>
          <button data-act="open" data-arg="town">🏘️<span>Town <kbd>T</kbd></span></button>`}
          <button data-act="open" data-arg="pause">⏸️<span>Pause <kbd>Esc</kbd></span></button>
        </nav>
        <div id="touch"><button id="touch-use">✋<br>USE</button>
          <button id="touch-run" data-act="sprint" class="${g.input.sprintToggle ? 'on' : ''}">🏃</button></div>
        <div id="checkout"></div>`;
      this.update();
    }
    this.modal.innerHTML = playing ? '' : this.screenHtml();
    this.modal.className = playing ? '' : `show ${g.screen}`;
  }

  /** Refresh the live numbers; only touches the DOM when something changed. */
  update() {
    const g = this.g, s = g.state;
    if (g.screen !== 'play') return;
    const q = (id: string) => this.hud.querySelector('#' + id);
    const mins = Math.floor(s.minute / 5) * 5;
    const time = `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
    const stars = '★'.repeat(Math.round(s.rating)) + '☆'.repeat(5 - Math.round(s.rating));
    const c = g.challenge;
    this.set(q('stats'), `
      <b class="money">${$(s.money)}</b>
      <span>Revenue <b>${$(s.stats.revenue)}</b></span><span>Profit <b>${$(s.stats.revenue - s.stats.cogs)}</b></span>
      <span title="Store rating ${s.rating.toFixed(1)}" class="stars">${stars}</span>
      <span>Day <b>${s.day}</b></span><span>🕗 <b>${time}</b></span><span>👥 <b>${g.customers.list.length}</b></span>`);
    this.set(q('side'), c
      ? `<h4>${c.name}</h4><div>${c.metric(s)} / ${c.target} ${c.unit}</div><div>⏱️ ${Math.max(0, Math.ceil(c.left))}s</div>`
      : `<h4>Today</h4>${s.objectives.map((o) => `<div class="${o.done ? 'done' : ''}">${o.done ? '✅' : '⬜'} ${objectiveText(o)} <small>${o.done ? '' : `${Math.min(o.target, progressOf(s, o))}/${o.target} · $${o.reward}`}</small></div>`).join('')}
         <div>🏘️ <b>${1 + s.town.length} shop${s.town.length ? 's' : ''}</b> in town${s.town.length ? ` · +$${townIncomePerDay(s)}/day` : ''}</div>
         ${s.open ? '' : '<button data-act="open-store" class="primary">🛎️ Open store</button>'}`);
    const carry = s.carried ? `<div class="carry">Carrying ${PRODUCT[s.carried.product].icon} ${PRODUCT[s.carried.product].name} × ${s.carried.qty} <button data-act="putback">Put back${g.input.touch ? '' : ' (Q)'}</button></div>` : '';
    this.set(q('prompt'), (g.target ? `<div>${g.input.touch ? '✋' : '<kbd>E</kbd>'} ${g.target.label}</div>` : '') + carry);
    this.set(q('hint'), s.tutorial < HINTS.length ? `💡 ${HINTS[s.tutorial]}` : '');
    this.set(q('checkout'), this.checkoutHtml());
  }

  private checkoutHtml() {
    const c = this.g.checkout;
    if (!c) return '';
    const t = c.tx, done = t.scanned >= t.items.length;
    const sum = t.items.slice(0, t.scanned).reduce((a, i) => a + i.price, 0);
    return `<div class="panel"><h3>Checkout ${c.counter + 1}</h3>
      <ul>${t.items.map((i, k) => `<li class="${k < t.scanned ? 'in' : ''}">${PRODUCT[i.product].icon} ${PRODUCT[i.product].name}<b>${k < t.scanned ? $(i.price) : '…'}</b></li>`).join('')}</ul>
      <div class="total">Total <b>${$(sum)}</b></div>
      ${!done ? `<button class="primary big" data-act="scan">Scan item (${t.items.length - t.scanned} left)</button>`
        : t.method === 'card' ? `<button class="primary big" data-act="change" data-arg="0">💳 Charge card</button>`
        : `<p>Customer pays <b>${$(t.tendered)}</b> cash. Give change:</p><div class="row">${t.options.map((o) => `<button class="primary" data-act="change" data-arg="${o}">${$(o)}</button>`).join('')}</div>${c.wrong ? '<p class="bad">Not quite, count again.</p>' : ''}`}
      <button data-act="cancel">Step away</button></div>`;
  }

  private screenHtml(): string {
    const g = this.g, s = g.state;
    const head = (t: string) => `<header><h2>${t}</h2><b class="money">${$(s.money)}</b><button data-act="resume">✖ Back to store</button></header>`;
    switch (g.screen) {
      case 'menu': return `<div class="menu"><div class="logo">🛒</div><h1>SUPERMARKET<br>RUSH 3D</h1>
        ${hasSaveData() ? '<button class="primary big" data-act="continue">▶ Continue</button>' : ''}
        <button class="${hasSaveData() ? '' : 'primary '}big" data-act="new">${hasSaveData() ? 'New game' : '▶ Play'}</button>
        <button class="big" data-act="open" data-arg="challenges">🏆 Challenges</button>
        <button class="big" data-act="open" data-arg="settings">⚙️ Settings</button>
        <button class="big" data-act="open" data-arg="howto">❓ How to play</button></div>`;
      case 'confirm': return `<div class="panel"><h2>Start over?</h2><p>This permanently deletes your saved supermarket.</p>
        <div class="row"><button class="danger" data-act="new-yes">Delete and start new</button><button data-act="back">Keep my save</button></div></div>`;
      case 'pause': return `<div class="menu"><h2>Paused</h2><button class="primary big" data-act="resume">▶ Resume</button>
        <button class="big" data-act="open" data-arg="settings">⚙️ Settings</button><button class="big" data-act="open" data-arg="howto">❓ How to play</button>
        <button class="big" data-act="menu">🏠 Main menu</button></div>`;
      case 'howto': return `<div class="panel"><h2>How to play</h2>
        <ol><li>Pick up boxes in the stock room.</li><li>Stock shelves (hold to keep placing).</li><li>Open the store.</li><li>Serve shoppers at the checkout: scan, then take payment.</li><li>Order stock, buy upgrades, hire staff. Rent and wages are due at closing time.</li><li>Grow forever: open more shops in Town (T) — they earn money every day while your store is open.</li></ol>
        <p><b>Keyboard:</b> WASD move · mouse look (click to capture, or drag) · E / click use · Shift sprint · Q put box back · O order · I stock & prices · U upgrades · H staff · T town shops · Esc pause</p>
        <p><b>Touch:</b> left side joystick · drag right side to look · USE button · 🏃 toggles running</p>
        <button class="primary" data-act="back">Got it</button></div>`;
      case 'settings': {
        const x = g.settings;
        const range = (k: 'sfx' | 'music' | 'sensitivity', label: string, min: number, max: number) =>
          `<label>${label}<input type="range" data-set="${k}" min="${min}" max="${max}" step="0.05" value="${x[k]}"></label>`;
        return `<div class="panel"><h2>Settings</h2>${range('sfx', 'Sound effects', 0, 1)}${range('music', 'Music', 0, 1)}${range('sensitivity', 'Look sensitivity', 0.3, 2.5)}
          <label>Graphics<select data-set="quality">${['low', 'medium', 'high'].map((v) => `<option ${v === x.quality ? 'selected' : ''} value="${v}">${v}</option>`).join('')}</select></label>
          <button class="primary" data-act="back">Done</button></div>`;
      }
      case 'order': {
        const cost = Object.entries(g.cart).reduce((a, [id, n]) => a + caseCost(id) * n, 0);
        const n = Object.values(g.cart).reduce((a, b) => a + b, 0);
        return `<div class="panel wide">${head('🚚 Order stock')}<p>Cases of ${CONFIG.caseSize}. Storage ${Inv.usedBoxes(s) + g.staff.held().length}/${Inv.warehouseLimit(s)} boxes.</p>
          <div class="list">${Inv.unlockedProducts(s).map((p) => `<div class="item"><span>${p.icon} <b>${p.name}</b><small>${$(caseCost(p.id))}/case · shelf ${Inv.shelfQty(s, p.id)} · stored ${Inv.warehouseQty(s, p.id)}</small></span>
            <span class="qty"><button data-act="cart" data-arg="${p.id}:-1">−</button><b>${g.cart[p.id] ?? 0}</b><button data-act="cart" data-arg="${p.id}:1">+</button></span></div>`).join('')}</div>
          <footer><span>${n} case${n === 1 ? '' : 's'} · <b>${$(cost)}</b></span><button class="primary" data-act="order" ${n ? '' : 'disabled'}>Place order</button></footer></div>`;
      }
      case 'inventory': return `<div class="panel wide">${head('📋 Stock and prices')}<p>Higher prices earn more per item, but fewer shoppers will buy.</p>
        <div class="list">${Inv.unlockedProducts(s).map((p) => {
          const r = s.prices[p.id] / p.price;
          return `<div class="item"><span>${p.icon} <b>${p.name}</b><small>cost ${$(p.wholesale)} · margin ${$(s.prices[p.id] - p.wholesale)} · demand ${p.demand}/10<br>shelf ${Inv.shelfQty(s, p.id)} · stored ${Inv.warehouseQty(s, p.id)}${Inv.shelfQty(s, p.id) ? '' : ' · <em>out of stock</em>'}</small></span>
            <span class="qty"><button data-act="price" data-arg="${p.id}:-0.1">−</button><b>${$(s.prices[p.id])}<small>${r > 1.15 ? 'pricey' : r < 0.9 ? 'bargain' : 'fair'}</small></b><button data-act="price" data-arg="${p.id}:0.1">+</button></span></div>`;
        }).join('')}</div></div>`;
      case 'upgrades': return `<div class="panel wide">${head('⬆️ Upgrades')}<div class="list">${UPGRADES.map((u) => {
        const cost = nextCost(s, u.id), req = missingRequirement(s, u.id);
        return `<div class="item"><span>${u.icon} <b>${u.name}</b>${u.costs.length > 1 ? ` <i>${Inv.lvl(s, u.id)}/${u.costs.length}</i>` : ''}<small>${u.desc}${req ? `<br><em>Needs ${UPGRADE[req].name}</em>` : ''}</small></span>
          ${cost === null ? '<b class="done">✔ Owned</b>' : `<button class="primary" data-act="upgrade" data-arg="${u.id}" ${req || s.money < cost ? 'disabled' : ''}>$${cost}</button>`}</div>`;
      }).join('')}</div></div>`;
      case 'staff': return `<div class="panel wide">${head('🧑‍💼 Staff')}<p>${Inv.lvl(s, 'hiring') ? `Wages ${$(dailyWages(s))} + rent ${$(dailyRent(s))} + utilities ${$(CONFIG.utilities)} per day. Hiring costs one day's wage now.` : 'Employee hiring is only $60 in Upgrades — hire a cashier on day 1. They work slowly at first; Cashier training speeds them up.'}</p>
        <div class="list">${STAFF.map(([r, icon, desc]) => `<div class="item"><span>${icon} <b>${r[0].toUpperCase() + r.slice(1)}</b> <i>${s.staff[r]}/${staffLimit(s, r)}</i><small>${desc} · $${WAGES[r]}/day</small></span>
          <span class="row"><button class="primary" data-act="hire" data-arg="${r}" ${!Inv.lvl(s, 'hiring') || s.staff[r] >= staffLimit(s, r) || s.money < WAGES[r] ? 'disabled' : ''}>Hire</button><button data-act="fire" data-arg="${r}" ${s.staff[r] ? '' : 'disabled'}>Let go</button></span></div>`).join('')}</div></div>`;
      case 'town': {
        const next = nextShopCost(s);
        return `<div class="panel wide">${head('🏘️ Your town shops')}
        <p>Grow forever: extra shops run themselves and pay you every day while your main store is open. Upgrade them to earn more, then open the next one.</p>
        <p><b>${1 + s.town.length} shops</b> in town · town income <b>+$${townIncomePerDay(s)}/day</b></p>
        <div class="list">
          <div class="item"><span>🏪 <b>Shop 1 · Main store</b><small>You run this one yourself · revenue today ${$(s.stats.revenue)}</small></span><b class="done">✔ Yours</b></div>
          ${s.town.map((level, i) => {
            const cost = shopUpgradeCost(s, i);
            return `<div class="item"><span>🏬 <b>${townShopName(i)}</b> <i>Lv ${level}</i><small>Earns $${shopIncomePerDay(level)}/day${cost === null ? '' : ` · next level $${shopIncomePerDay(level + 1)}/day`}</small></span>
            ${cost === null ? '<b class="done">✔ Max</b>' : `<button class="primary" data-act="upgrade-shop" data-arg="${i}" ${s.money < cost ? 'disabled' : ''}>Upgrade $${cost}</button>`}</div>`;
          }).join('')}
          ${next === null ? '' : `<div class="item"><span>🏗️ <b>${townShopName(s.town.length)}</b><small>New shop in town · earns $${shopIncomePerDay(1)}/day, upgradeable forever</small></span>
            <button class="primary" data-act="buy-shop" ${s.money < next ? 'disabled' : ''}>Open $${next}</button></div>`}
        </div></div>`;
      }
      case 'report': {
        const r = g.report!;
        const line = (k: string, v: string) => `<tr><td>${k}</td><td>${v}</td></tr>`;
        return `<div class="panel"><h2>Day ${r.day} report</h2><table>
          ${line('Revenue', $(r.revenue))}${line('Cost of goods sold', $(-r.cogs))}${line('Gross profit', $(r.gross))}
          ${line('Rent', $(-r.rent))}${line('Utilities', $(-r.utilities))}${line('Wages', $(-r.wages))}${r.townIncome ? line('Town shops income', $(r.townIncome)) : ''}${line('<b>Net profit</b>', `<b>${$(r.net)}</b>`)}
          ${line('Stock purchased today', $(r.purchases))}${line('Customers served', String(r.served))}${line('Left unhappy', String(r.lost))}${line('<b>Balance</b>', `<b>${$(r.balance)}</b>`)}</table>
          <button class="primary big" data-act="next-day">Start day ${s.day}</button><button data-act="open" data-arg="upgrades">Visit upgrades</button></div>`;
      }
      case 'over': return `<div class="panel"><h2>💸 Bankrupt</h2><p>Your supermarket ran out of money on day ${g.report?.day ?? s.day} (balance ${$(s.money)}).</p>
        <button class="primary big" data-act="new-yes">Try again</button><button data-act="open" data-arg="menu">Main menu</button></div>`;
      case 'challenges': return `<div class="panel wide"><h2>🏆 Challenges</h2><p>Separate from your saved store.</p><div class="list">${CHALLENGES.map((c) => `<div class="item"><span><b>${c.name}</b><small>${c.desc}</small></span><button class="primary" data-act="challenge" data-arg="${c.id}">Play</button></div>`).join('')}</div><button data-act="back">Back</button></div>`;
      case 'result': return `<div class="panel"><h2>${g.result?.won ? '🏆 Challenge complete!' : '⏱️ Time is up'}</h2><p>${g.result?.text}</p>
        <button class="primary big" data-act="challenge" data-arg="${g.challenge?.id}">Play again</button><button data-act="menu">Main menu</button></div>`;
      default: return '';
    }
  }

  toast(text: string, kind: 'info' | 'good' | 'bad' = 'info') {
    if ([...this.toasts.children].some((c) => c.textContent === text)) return;
    const el = document.createElement('div');
    el.className = kind; el.textContent = text;
    this.toasts.append(el);
    while (this.toasts.children.length > 4) this.toasts.firstChild!.remove();
    setTimeout(() => el.remove(), 3200);
  }
  money(amount: number, label: string) {
    const el = document.createElement('div');
    el.className = 'pop'; el.innerHTML = `+${$(amount)}<small>${label}</small>`;
    this.root.append(el);
    setTimeout(() => el.remove(), 1600);
  }
  celebrate() {
    for (let i = 0; i < 24; i++) {
      const el = document.createElement('i');
      el.className = 'confetti';
      el.style.cssText = `left:${Math.random() * 100}%;background:hsl(${Math.random() * 360} 80% 60%);animation-delay:${Math.random() * 0.3}s`;
      this.root.append(el);
      setTimeout(() => el.remove(), 1700);
    }
  }
}

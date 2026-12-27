"""End-to-end tests: drives the production build in headless Chrome. Run `npm run build:single` first."""
import asyncio, functools, http.server, json, math, os, sys, threading
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'tests', 'shots'); os.makedirs(SHOTS, exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=os.path.join(ROOT, 'dist')))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{srv.server_port}/index.html?test'
results = []
def check(name, ok, detail=''):
    results.append((name, bool(ok))); print(('PASS ' if ok else 'FAIL ') + name + (f'  [{detail}]' if detail != '' else ''))

# step the simulation without waiting for real time
SIM = """([secs, auto]) => { const g = __game; let steps = Math.round(secs/0.05), bad = 0, maxC = 0;
  for (let i = 0; i < steps && g.screen === 'play'; i++) { g.update(0.05); maxC = Math.max(maxC, g.customers.list.length);
    const units = g.state.shelves.reduce((a,x)=>a+x.stock,0) + g.state.boxes.reduce((a,b)=>a+b.qty,0) + (g.state.carried?.qty||0)
      + g.customers.inBaskets() + g.staff.held().reduce((a,b)=>a+b.qty,0);
    if (units !== g.state.ledger.received - g.state.ledger.sold || g.state.money < -500 || g.state.shelves.some(x=>x.stock<0)) bad++; }
  return { bad, maxC }; }"""
AIM = """([x, z, tx, ty, tz]) => { const p = __game.player; p.pos.x = x; p.pos.z = z;
  p.yaw = Math.atan2(-(tx-x), -(tz-z)); p.pitch = Math.atan2(ty-1.62, Math.hypot(tx-x, tz-z)); __game.update(0.001); return __game.target?.label ?? null; }"""

async def main():
    async with async_playwright() as pw:
        br = await pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'])
        errors = []
        page = await br.new_page(viewport={'width': 1280, 'height': 720})
        page.on('console', lambda m: errors.append(m.text) if m.type in ('error', 'warning') and 'GPU stall' not in m.text else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        ev = page.evaluate
        # the software renderer is too slow for timed key presses at High; gameplay is identical on Low
        await page.add_init_script("if (!localStorage.getItem('supermarket-rush-settings-v1')) localStorage.setItem('supermarket-rush-settings-v1', JSON.stringify({quality:'low'}))")
        await page.goto(URL); await page.wait_for_function('window.__game')
        await page.wait_for_timeout(800); await page.screenshot(path=f'{SHOTS}/1-menu.png')
        check('loads to main menu', await page.locator('[data-act=new]').count() == 1)
        await page.click('[data-act=new]'); await page.wait_for_timeout(1200)
        check('Play starts a game', await ev('__game.screen') == 'play')
        await page.screenshot(path=f'{SHOTS}/2-start.png')

        # movement with real keys
        a = await ev('({...__game.player.pos})')
        await page.keyboard.down('KeyW'); await page.wait_for_timeout(1000); await page.keyboard.up('KeyW')
        b = await ev('({...__game.player.pos})')
        check('WASD moves the player', math.dist((a['x'], a['z']), (b['x'], b['z'])) > 0.3, b)
        await ev("() => { const g=__game; g.player.pos={x:0,z:-7}; g.player.yaw=0; g.input.keys.add('KeyW'); for(let i=0;i<100;i++) g.update(0.05); g.input.keys.clear(); }")
        check('walls stop the player', await ev('__game.player.pos.z') > -7.8, await ev('__game.player.pos.z'))

        # pick up -> stock -> open, with real key presses
        lbl = await ev(AIM, [-8.4, -5.9, -8.55, 0.3, -7.4]); check('box can be targeted', lbl and lbl.startswith('Pick up'), lbl)
        await page.keyboard.press('KeyE')
        carried = await ev('__game.state.carried'); check('E picks up a box', carried, carried)
        await ev('__game.state.carried && (__game.state.shelves[4] = {product:null, stock:0})')
        lbl = await ev(AIM, [-2.4, -0.1, -2.4, 1.0, -1.5]); check('shelf can be targeted', lbl and lbl.startswith('Stock'), lbl)
        await page.screenshot(path=f'{SHOTS}/3-stocking.png')
        await page.keyboard.down('KeyE'); await page.wait_for_timeout(3500); await page.keyboard.up('KeyE')
        sh = await ev('__game.state.shelves[4]'); check('holding E stocks the shelf', sh['stock'] == 12, sh)
        check('empty box disappears', await ev('__game.state.carried') is None)
        lbl = await ev(AIM, [3.85, 6.6, 3.85, 1.5, 7.9]); await page.keyboard.press('KeyE')
        check('door sign opens the store', await ev('__game.state.open'), lbl)

        # first customer reaches the till; serve through the real UI
        for _ in range(200):
            await ev(SIM, [1, False])
            if await ev('!!__game.customers.front(0)'): break
        check('customer walks in, shops and queues', await ev('!!__game.customers.front(0)'))
        await ev(AIM, [-6.6, 4.6, -5.5, 1.1, 4.6])
        await page.wait_for_timeout(300); await page.screenshot(path=f'{SHOTS}/4-queue.png')
        await ev(AIM, [-6.6, 4.6, -5.5, 1.1, 4.6]); await page.keyboard.press('KeyE')
        check('E opens the checkout', await ev('!!__game.checkout'))
        money = await ev('__game.state.money'); total = await ev('__game.checkout.tx.total')
        while await page.locator('[data-act=scan]').count(): await page.click('[data-act=scan]')
        await page.screenshot(path=f'{SHOTS}/5-checkout.png')
        if await ev("__game.checkout.tx.method") == 'cash':
            change = await ev('__game.checkout.tx.change')
            wrong = [o for o in await ev('__game.checkout.tx.options') if abs(o - change) > .001]
            await page.click(f'[data-act=change][data-arg="{wrong[0]:g}"]'); check('wrong change is refused', await ev('!!__game.checkout'))
            await page.click(f'[data-act=change][data-arg="{change:g}"]')
        else: await page.click('[data-act=change]')
        now = await ev('__game.state.money')
        check('sale adds exactly the receipt total (plus any objective reward)', now - money >= total - 0.001 and await ev('__game.state.stats.revenue') == total, f'{money} + {total} -> {now}')

        # ordering
        await page.keyboard.press('KeyO'); check('O opens ordering', await ev('__game.screen') == 'order')
        await page.click('[data-arg="milk:1"]'); money = await ev('__game.state.money')
        await page.screenshot(path=f'{SHOTS}/6-order.png')
        await page.click('[data-act=order]')
        check('order charges wholesale cost', abs(money - await ev('__game.state.money') - 10.8) < .001)
        boxes = await ev('__game.state.boxes.length'); await page.click('[data-act=resume]'); await ev(SIM, [16, False])
        check('delivery arrives in the stock room', await ev('__game.state.boxes.length') == boxes + 1)
        await page.keyboard.press('KeyI'); old = await ev('__game.state.prices.milk'); await page.click('[data-arg="milk:0.1"]')
        check('price can be changed', abs(await ev('__game.state.prices.milk') - old - 0.1) < .001)
        await page.keyboard.press('Escape'); check('Esc closes a panel', await ev('__game.screen') == 'play')
        await page.keyboard.press('Escape'); check('Esc pauses', await ev('__game.screen') == 'pause')
        t = await ev('__game.state.minute'); await page.wait_for_timeout(500); check('pause freezes time', await ev('__game.state.minute') == t)
        await page.keyboard.press('Escape')

        # save / continue
        snap = await ev('(__game.save(), __game.snapshot())')
        await page.reload(); await page.wait_for_function('window.__game')
        await page.click('[data-act=continue]')
        s = await ev('__game.state')
        check('save and continue restores money, prices and stock', s['money'] == snap['money'] and s['prices'] == snap['prices'] and s['shelves'] == snap['shelves'] and s['boxes'] == snap['boxes'], (s['money'], snap['money']))

        # menus must never overwrite a save
        await page.reload(); await page.wait_for_function('window.__game')
        before = await ev("localStorage.getItem('supermarket-rush-save-v1')")
        await page.click('[data-arg=settings]'); await ev("dispatchEvent(new Event('pagehide'))")
        check('leaving the page from a menu keeps the save', await ev("localStorage.getItem('supermarket-rush-save-v1')") == before)
        await page.click('[data-act=back]'); await page.click('[data-act=continue]')

        # every upgrade + staff through the UI, then a long automated day
        await ev('__game.state.money = 8000')
        await page.keyboard.press('KeyU')
        for _ in range(3):
            for u in ['shelves','warehouse','deepshelves','scanner','counter2','capacity','pantry','drinks','snacks','dairy','decor','hiring','expansion']:
                btn = page.locator(f'[data-act=upgrade][data-arg={u}]:not([disabled])')
                if await btn.count(): await btn.click()
        await page.screenshot(path=f'{SHOTS}/7-upgrades.png')
        ups = await ev('__game.state.upgrades')
        check('all upgrades can be bought', ups == dict(shelves=1,warehouse=2,deepshelves=1,scanner=1,counter2=1,capacity=2,pantry=1,drinks=1,snacks=1,dairy=1,decor=2,hiring=1,expansion=1), ups)
        await page.keyboard.press('Escape'); await page.keyboard.press('KeyH')
        for r in ['cashier','cashier','stocker','cleaner','manager']: await page.click(f'[data-act=hire][data-arg={r}]')
        check('staff can be hired', await ev('__game.state.staff') == dict(cashier=2,stocker=1,cleaner=1,manager=1))
        await page.keyboard.press('Escape')
        nav = await ev("""() => { const g=__game; g.update(0.01); const bad=[]; const goals=[[-5.45+1.0,4.8],[-7.45,4.8],[2,8]];
          for (let i=0;i<20;i++){ const xs=[-2.4,.4,3.2,6]; const p = i<8?[xs[i%4],[-5,-1.5][i>>2]+.95] : i<12?[xs[i-8],2.95] : [[11.8,15.2][(i-12)%2], [-5,-1.5,2,5.2][(i-12)>>1]+.95]; goals.push(p); }
          for (const [x,z] of goals) { const path=g.nav.path(x===2&&z===8?{x:2,z:11}:{x:2,z:8},{x,z}); const e=path?.[path.length-1]; if(!e||Math.hypot(e.x-x,e.z-z)>0.6) bad.push([x,z]); } return bad; }""")
        check('every shelf, counter and the door is reachable after expansion', nav == [], nav)
        # fill the new shelves so there is something to sell everywhere
        await ev("""() => { const s=__game.state, ids=['flour','sugar','coffee','tea','oil','juice','soda','chocolate','biscuits','cereal','cheese','butter','rice','chips','eggs','bananas'];
          let k=0; s.shelves.forEach((sh,i)=>{ if(!sh.product){ sh.product=ids[k++%ids.length]; sh.stock=10; s.ledger.received+=10; } }); __game.openStore(); }""")
        start = await ev('__game.state.stats.served'); day = await ev('__game.state.day')
        r = await ev(SIM, [120, True])
        served = await ev('__game.state.stats.served')
        check('staff serve customers unaided', served - start > 8, served - start)
        check('stock is conserved during a busy day', r['bad'] == 0, r)
        check('stocker restocks and manager orders', await ev('__game.state.stats.restocked > 0 && __game.state.stats.purchases > 0'), await ev('[__game.state.stats.restocked, __game.state.stats.purchases]'))
        await ev(AIM, [2, 6.5, 2, 0.8, -3]); await page.wait_for_timeout(600); await page.screenshot(path=f'{SHOTS}/8-busy.png')
        info = await ev('__game.info')
        r = await ev(SIM, [220, True])
        check('day ends with a financial report', await ev('__game.screen') == 'report', await ev('__game.screen'))
        rep = await ev('__game.report')
        check('report arithmetic is consistent', abs(rep['gross'] - (rep['revenue'] - rep['cogs'])) < .02 and abs(rep['net'] - (rep['gross'] - rep['rent'] - rep['utilities'] - rep['wages'])) < .02 and rep['wages'] == 143, rep)
        check('no stock lost over the full day', r['bad'] == 0, r)
        await page.screenshot(path=f'{SHOTS}/9-report.png')
        await page.click('[data-act=next-day]'); check('next day starts closed', await ev(f'__game.state.day === {day+1} && !__game.state.open && __game.screen === "play"'))

        # bankruptcy, corrupted save, challenges
        await ev('() => { __game.state.money = -200; __game.openStore(); __game.state.minute = 20*60; __game.update(0.05); }')
        check('bankruptcy screen appears', await ev('__game.screen') == 'over')
        await ev("localStorage.setItem('supermarket-rush-save-v1', '{\"version\":1,\"money\":\"lots\"')")
        await page.reload(); await page.wait_for_function('window.__game'); await page.click('[data-act=continue]')
        check('corrupted save falls back to a new game', await ev('__game.screen === "play" && __game.state.money === 400'))
        await ev('__game.save()'); saved = await ev("localStorage.getItem('supermarket-rush-save-v1')")
        for cid in ['rush', 'stock', 'earner', 'profit']:
            await ev(f"__game.quitToMenu()") if cid == 'rush' else None
            saved = await ev("localStorage.getItem('supermarket-rush-save-v1')")
            await ev(f"__game.startChallenge('{cid}')")
            secs = await ev('__game.challenge.seconds')
            if cid in ('earner', 'profit'):    # let a hired cashier stand in for the player
                await ev('__game.state.staff.cashier = 1; __game.state.staff.stocker = 1')
            r = await ev(SIM, [secs + 5, True])
            res = await ev('__game.result')
            check(f'challenge {cid} runs to a result without touching the save', res and r['bad'] == 0 and await ev("localStorage.getItem('supermarket-rush-save-v1')") == saved, res)

        # switching quality mid-game must apply cleanly in both directions
        await page.bring_to_front()
        for q in ('high', 'medium', 'low', 'high'):
            await ev(f"__game.settings.quality='{q}'; __game.applySettings()"); await page.wait_for_timeout(1500)
        check('quality can be switched while running', not errors, errors[:3])
        await ev("__game.settings.quality='low'; __game.applySettings()")

        # phone: touch joystick and USE button
        ctx = await br.new_context(viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True, device_scale_factor=2)
        m = await ctx.new_page(); m.on('pageerror', lambda e: errors.append(str(e)))
        await m.add_init_script("localStorage.setItem('supermarket-rush-settings-v1', JSON.stringify({quality:'low'}))")
        await m.goto(URL); await m.wait_for_function('window.__game'); await m.wait_for_timeout(500)
        await m.screenshot(path=f'{SHOTS}/10-mobile-menu.png'); await m.tap('[data-act=new]'); await m.wait_for_timeout(800)
        a = await m.evaluate('({...__game.player.pos})')
        cdp = await ctx.new_cdp_session(m)
        touch = lambda t, pts: cdp.send('Input.dispatchTouchEvent', {'type': t, 'touchPoints': pts})
        await touch('touchStart', [{'x': 150, 'y': 260}]); await touch('touchMove', [{'x': 150, 'y': 200}]); await m.wait_for_timeout(900); await touch('touchEnd', [])
        b = await m.evaluate('({...__game.player.pos})')
        check('touch joystick moves the player', math.dist((a['x'], a['z']), (b['x'], b['z'])) > 0.3, b)
        y = await m.evaluate('__game.player.yaw')
        await touch('touchStart', [{'x': 600, 'y': 150}]); await touch('touchMove', [{'x': 520, 'y': 150}]); await m.wait_for_timeout(300); await touch('touchEnd', [])
        check('touch drag turns the camera', abs(await m.evaluate('__game.player.yaw') - y) > 0.05)
        await m.evaluate(AIM, [-8.4, -5.9, -8.55, 0.3, -7.4]); await m.tap('#touch-use')
        check('USE button picks up a box', await m.evaluate('!!__game.state.carried'))
        await m.wait_for_timeout(500); await m.screenshot(path=f'{SHOTS}/11-mobile-play.png')
        await m.set_viewport_size({'width': 390, 'height': 844}); await m.wait_for_timeout(800)
        await m.screenshot(path=f'{SHOTS}/12-mobile-portrait.png')
        off = await m.evaluate("[...document.querySelectorAll('#ui button')].filter(b => { const r=b.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth+1 || r.bottom > innerHeight+1) }).length")
        check('portrait layout keeps buttons on screen', off == 0, off)

        check('no console errors or warnings', not errors, errors[:5])
        print('render stats (busy expanded store):', info)
        await br.close()
    print(f"\n{sum(ok for _, ok in results)}/{len(results)} checks passed")
    sys.exit(0 if all(ok for _, ok in results) else 1)
asyncio.run(main())

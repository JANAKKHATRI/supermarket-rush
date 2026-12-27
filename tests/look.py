"""Takes a fixed set of screenshots of a stocked, busy store for comparing visuals. Usage: python3 tests/look.py NAME"""
import asyncio, functools, http.server, threading, sys
from playwright.async_api import async_playwright
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory='dist')); threading.Thread(target=srv.serve_forever,daemon=True).start()
async def main():
    name=sys.argv[1]
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        p=await b.new_page(viewport={'width':1280,'height':720}); errs=[]; p.on('pageerror',lambda e: errs.append(str(e)))
        p.on('console',lambda m: errs.append(m.text) if m.type in ('error','warning') and 'GPU stall' not in m.text else None)
        await p.goto(f'http://127.0.0.1:{srv.server_port}/index.html?test'); await p.wait_for_function('window.__game')
        q=sys.argv[2]; await p.evaluate("q=>{__game.adapt=()=>{}; __game.settings.quality=q; __game.applySettings()}",q); await p.wait_for_timeout(1500)
        await p.screenshot(path=f'tests/shots/{name}-menu.png')
        await p.click('[data-act=new]')
        await p.evaluate("""()=>{const g=__game,s=g.state; s.tutorial=9; const ids=['milk','bread','apples','water','eggs','bananas','rice','chips','soda','coffee','cheese','juice'];
          s.upgrades={shelves:1,pantry:1,drinks:1,dairy:1,snacks:1,capacity:1,decor:1}; ids.forEach((id,i)=>s.shelves[i]={product:id,stock:14}); s.ledger.received+=999;
          g.openStore(); for(let i=0;i<500;i++) g.update(0.05);}""")
        views={'aisle':(8,-3.2,-3,1.0,-3.4),'shelf':(0.4,0.3,0.4,0.9,-1.5),'front':(3,6.5,-5,0.9,1),'stock':(-6,-3.4,-8.6,0.4,-6.8)}
        for k,(x,z,tx,ty,tz) in views.items():
            await p.evaluate("""([x,z,tx,ty,tz])=>{const p=__game.player;p.pos={x,z};p.yaw=Math.atan2(-(tx-x),-(tz-z));p.pitch=Math.atan2(ty-1.62,Math.hypot(tx-x,tz-z));}""",[x,z,tx,ty,tz])
            await p.wait_for_timeout(900); await p.screenshot(path=f'tests/shots/{name}-{k}.png')
        await p.evaluate("""()=>{const g=__game,p=g.player; const c=g.customers.list.find(c=>c.walker.pos.z<7.5)||g.customers.list[0]; const q=c.walker.pos; p.pos={x:q.x+1.7,z:q.z+0.9}; p.yaw=Math.atan2(1.7,0.9); p.pitch=-0.3; c.walker.body.group.rotation.y=Math.atan2(1.7,.9); g.screen='x';}""")
        await p.evaluate("()=>{const g=__game,p=g.player;g.camera.position.set(p.pos.x,1.62,p.pos.z);g.camera.rotation.set(p.pitch,p.yaw,0,'YXZ')}")
        await p.wait_for_timeout(900); await p.screenshot(path=f'tests/shots/{name}-person.png')
        print(await p.evaluate('__game.info'), errs[:5]); await b.close()
asyncio.run(main())

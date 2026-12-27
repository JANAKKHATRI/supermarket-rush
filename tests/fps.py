"""Relative render cost per quality setting (software renderer: compare builds, not absolute numbers)."""
import asyncio, functools, http.server, threading, sys, json
from playwright.async_api import async_playwright
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory=sys.argv[1])); threading.Thread(target=srv.serve_forever,daemon=True).start()
async def main():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        for q in ('low','medium','high'):
            p=await b.new_page(viewport={'width':1280,'height':720})
            await p.add_init_script("localStorage.setItem('supermarket-rush-settings-v1', JSON.stringify({quality:'%s'}))" % q)
            await p.goto(f'http://127.0.0.1:{srv.server_port}/index.html?test'); await p.wait_for_function('window.__game'); await p.click('[data-act=new]')
            await p.evaluate("""()=>{const g=__game,s=g.state; const ids=['milk','bread','apples','water','eggs','bananas','rice','chips']; ids.forEach((id,i)=>s.shelves[i]={product:id,stock:14}); s.ledger.received+=999; g.openStore(); for(let i=0;i<500;i++) g.update(0.05); g.player.pos={x:3,z:6.5}; g.player.yaw=0.9; g.player.pitch=-0.15;}""")
            ms=await p.evaluate("""()=>{const g=__game, gl=g.renderer.getContext(), px=new Uint8Array(4); g.ratioScale=1; g.resize();
              const run=()=>{g.renderer.render(g.scene,g.camera); gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px)}; run(); run(); const t=performance.now(); for(let i=0;i<12;i++) run(); return (performance.now()-t)/12}""")
            print(q, f'{ms:.0f} ms per frame', await p.evaluate('__game.info.calls'), 'draw calls'); await p.close()
        await b.close()
asyncio.run(main())

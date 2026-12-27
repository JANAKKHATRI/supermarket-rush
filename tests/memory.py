"""Leak check: GPU resources and JS heap must stay flat across repeated new games and played days."""
import asyncio, functools, http.server, threading
from playwright.async_api import async_playwright
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory='dist')); threading.Thread(target=srv.serve_forever,daemon=True).start()
async def main():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--js-flags=--expose-gc','--enable-precise-memory-info'])
        p=await b.new_page(viewport={'width':640,'height':360}); await p.goto(f'http://127.0.0.1:{srv.server_port}/index.html?test'); await p.wait_for_function('window.__game')
        for cycle in range(1,13):
            await p.evaluate("""() => { const g=__game; g.newGame(); g.state.staff={cashier:1,stocker:1,cleaner:1,manager:1}; g.openStore();
              for(let i=0;i<9000&&g.screen==='play';i++) g.update(0.05); g.play(); }""")
            await p.wait_for_timeout(700)
            if cycle % 3 == 0:
                print('after', cycle, 'days:', await p.evaluate("(gc(), {heapMB: +(performance.memory.usedJSHeapSize/1048576).toFixed(1), ...__game.info})"))
        await b.close()
asyncio.run(main())

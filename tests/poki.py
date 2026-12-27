"""Checks SDK event order in the Poki build using a recording stand-in for PokiSDK. Run `npm run build:poki` first."""
import asyncio, functools, http.server, threading, sys
from playwright.async_api import async_playwright
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory='dist-poki')); threading.Thread(target=srv.serve_forever,daemon=True).start()
STUB = """window.log=[]; window.PokiSDK={ init:()=>{log.push('init');return Promise.resolve()}, gameLoadingFinished:()=>log.push('loaded'),
 gameplayStart:()=>log.push('start'), gameplayStop:()=>log.push('stop'), commercialBreak:(f)=>{log.push('break'); f&&f(); return Promise.resolve()} };"""
async def main():
    ok = True
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        for blocked in (False, True):
            p=await b.new_page(); errs=[]; p.on('pageerror',lambda e: errs.append(str(e)))
            async def sdk(route):
                if blocked: await route.abort()
                else: await route.fulfill(content_type='text/javascript', body=STUB)
            await p.route('https://game-cdn.poki.com/**', sdk)
            await p.goto(f'http://127.0.0.1:{srv.server_port}/index.html?test'); await p.wait_for_selector('[data-act=new]')
            if not blocked:
                before = await p.evaluate('log.join()'); await p.click('[data-act=new]'); await p.wait_for_timeout(300)
                await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.wait_for_timeout(300)
                log = await p.evaluate('log')
                good = before == 'init,loaded' and log == ['init','loaded','start','stop','start']
                print(('PASS' if good else 'FAIL'), 'SDK event order', log)
                hidden = await p.evaluate('typeof window.__game')
                print(('PASS' if hidden == 'undefined' else 'FAIL'), 'test hook absent from Poki build'); ok &= good and hidden == 'undefined'
            else:
                await p.click('[data-act=new]'); await p.wait_for_selector('#stats')
                print(('PASS' if not errs else 'FAIL'), 'game playable when the SDK is blocked', errs); ok &= not errs
            await p.close()
        await b.close()
    sys.exit(0 if ok else 1)
asyncio.run(main())

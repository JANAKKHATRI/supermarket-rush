"""Economy check: simulates whole days with staff standing in for the player and prints averages."""
import asyncio, functools, http.server, threading
from playwright.async_api import async_playwright
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory='dist')); threading.Thread(target=srv.serve_forever,daemon=True).start()
JS = """([full, runs]) => { const g=__game; const tot={revenue:0,gross:0,served:0,lost:0,purchases:0,rent:0,wages:0,netNoWages:0};
 for (let r=0;r<runs;r++) { g.newGame(); const s=g.state; s.tutorial=9; s.money=5000;
  if (full) { s.upgrades={shelves:1,warehouse:2,deepshelves:1,scanner:1,counter2:1,capacity:2,pantry:1,drinks:1,snacks:1,dairy:1,decor:2,hiring:1,expansion:1};
    const ids=['milk','bread','apples','water','eggs','bananas','rice','chips','flour','sugar','coffee','tea','oil','juice','soda','chocolate','biscuits','cereal','cheese','butter'];
    s.shelves=ids.map(p=>({product:p,stock:12})); s.ledger.received=240+s.boxes.length*12; }
  else s.shelves.slice(0,8).forEach((x,i)=>{ if(!x.product){ x.product=['eggs','bananas','rice','chips'][i-4]; x.stock=6; s.ledger.received+=6; } });
  s.staff={cashier:full?2:1,stocker:1,cleaner:1,manager:1};
  g.openStore(); for(let i=0;i<9000&&g.screen==='play';i++) g.update(0.05);
  const p=g.report; for (const k of ['revenue','gross','served','lost','purchases','rent','wages']) tot[k]+=p[k]/runs;
  tot.netNoWages += (p.gross-p.rent-p.utilities)/runs; }
 for (const k in tot) tot[k]=Math.round(tot[k]); return tot; }"""
SPRINT = """() => { const g=__game; g.startChallenge('stock'); const sim=t=>{for(let i=0;i<t/0.05&&g.screen==='play';i++)g.update(0.05)};
 const aim=(x,z,tx,ty,tz)=>{const p=g.player;p.pos={x,z};p.yaw=Math.atan2(-(tx-x),-(tz-z));p.pitch=Math.atan2(ty-1.62,Math.hypot(tx-x,tz-z))};
 let shelf=0; while(g.screen==='play'&&shelf<8){ sim(4); aim(-8.4,-5.9,-9.4,0.3,-7.4); g.interact(); const id=g.state.carried?.product; if(!id) return 'no box';
   const i=g.state.shelves.findIndex(x=>x.product===id); sim(4); const xs=[-2.4,.4,3.2,6], sx=xs[i%4], sz=[-5,-1.5][i>>2]; aim(sx,sz+1.4,sx,1,sz);
   g.input.interactHeld=true; sim(2); g.input.interactHeld=false; shelf++; }
 return {result:g.result, secondsLeft:g.challenge?.left}; }"""
async def main():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        p=await b.new_page(viewport={'width':640,'height':360}); await p.goto(f'http://127.0.0.1:{srv.server_port}/index.html?test'); await p.wait_for_function('window.__game')
        print('starter store:', await p.evaluate(JS,[False,4])); print('full store:', await p.evaluate(JS,[True,4])); print('stock sprint by hand:', await p.evaluate(SPRINT))
        await b.close()
asyncio.run(main())

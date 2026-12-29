const {H,sleep}=require('./h');(async()=>{const h=new H(6);await h.setup();await h.launch();await h.ready();
await h.pin('a');await h.ev(async()=>{for(const t of await chrome.tabs.query({}))if(!t.pinned)await chrome.tabs.remove(t.id)});await sleep(2500);
h.x('mousemove 64 20 click 2');const r=await Promise.race([h.exited.then(()=>'chrome exited'),sleep(6000).then(()=>'still running')]);console.log('last tab middle-clicked:',r);
if(r==='still running')console.log(await h.show());
else{await sleep(500);await h.launch();await h.ready();await sleep(1000);h.eq('comes back at next start',(await h.tabs()).filter(t=>t.p).map(t=>t.u).join(),'a');}
await h.done()})().catch(e=>{console.error(e);process.exit(1)})

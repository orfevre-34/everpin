// 休止の続き: バックグラウンドが眠っているとき
const {H,sleep}=require('./h');(async()=>{const h=new H(+process.argv[2]||26);await h.setup();await h.launch('--disable-features=WebContentsDiscard');await h.ready();
await h.pin('a');const x=await h.ev(async u=>(await chrome.tabs.create({url:u})).id,h.u('x'));
const page=await h.b.contexts()[0].newPage();await page.goto(`chrome-extension://${h.id}/manifest.json`);await sleep(300);
const P=(f,a)=>page.evaluate(f,a);const q=async()=>(await P(()=>chrome.tabs.query({pinned:true}))).map(t=>`${t.url.replace(/^http:\/\/[^/]+\//,'')}${t.discarded?'~':''}${t.active?'!':''}`).join(' ');
const pid=()=>P(async()=>(await chrome.tabs.query({pinned:true}))[0].id);
const running=async()=>(await h.cdp.send('Target.getTargets')).targetInfos.some(t=>t.type==='service_worker'&&t.url.includes(h.id));
const stop=async()=>{const s=await h.b.contexts()[0].newCDPSession(page);await s.send('ServiceWorker.enable');await s.send('ServiceWorker.stopAllWorkers');for(let i=0;i<20&&await running();i++)await sleep(200);return !(await running())};
const deep=async active=>{const id=await pid();await P(async([id,u,a])=>{await chrome.tabs.update(id,{url:u,active:a});await new Promise(r=>setTimeout(r,900))},[id,h.u('a/deep'),active]);return id};
let id=await deep(true);h.eq('worker stopped',await stop(),true);
await P(async([id,x])=>{await chrome.tabs.update(x,{active:true});await chrome.tabs.discard(id)},[id,x]);await sleep(3000);h.eq('asleep, close in ego: home',await q(),'a!');
await P(()=>chrome.storage.local.remove('sleepy'));id=await deep(true);await P(x=>chrome.tabs.update(x,{active:true}),x);await sleep(1500);h.eq('worker stopped',await stop(),true);
await P(id=>chrome.tabs.discard(id),id);await sleep(3000);h.eq('asleep, background discard keeps page',await q(),'a/deep~');
await P(async id=>chrome.tabs.update(id,{active:true}),await pid());await sleep(1200);h.eq('reopened',await q(),'a/deep!');
await h.done()})().catch(e=>{console.error(e);process.exit(1)})

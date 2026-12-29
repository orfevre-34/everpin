// 登録済みのページを二重に登録しないか
const {P,sleep}=require('./pop');(async()=>{const h=new P(+process.argv[2]||12);await h.setup();await h.launch();await h.ready();
const a=await h.pin('page'),b=await h.pin('b');const n=await h.ev(u=>chrome.tabs.create({url:u}).then(t=>t.id),h.u('page'));await sleep(800);await h.open();
let s=await h.st();h.eq('shown as pinned',[s.phase,s.cls],['in','duplicate']);h.eq('no visible sentences',await h.pe(`[...document.querySelectorAll('body *')].filter(e=>!e.children.length&&!e.closest('.unseen,template,script')&&e.checkVisibility()).map(e=>e.textContent).filter(Boolean).join(' ').replace(/\\s+/g,' ').trim()`),`P /page 127.0.0.1:${h.web}/page P /page P /b`);h.shot('/tmp/d1.png');
await h.click('#pin');await sleep(500);h.eq('pin does nothing',await h.items(),'page b');
if(!(await h.isOpen()))await h.open();
const at=async(p,cls)=>{await h.nav(n,p);await sleep(300);h.eq(`/${p} -> ${cls||'pinnable'}`,(await h.st()).cls,cls)};
await h.ev(id=>chrome.tabs.update(id,{active:true}),n);await sleep(200);if(!(await h.isOpen()))await h.open();
await at('page?q=1','duplicate');await at('page#top','duplicate');await at('page/sub','');await at('page/','');await at('pag','');await at('page','duplicate');
await h.click('#card');await sleep(700);h.eq('card moves to the pinned tab',[(await h.tabs()).find(t=>t.a).id,await h.isOpen()],[a,false]);
await h.ev(id=>chrome.tabs.update(id,{pinned:true}),n);await sleep(1000);h.eq('pinning from the tab menu does not double',[await h.items(),(await h.tabs()).find(t=>t.id===n).p],['page b',false]);
await h.nav(n,'page/sub');await h.ev(id=>chrome.tabs.update(id,{pinned:true}),n);await sleep(800);h.eq('subpath can be pinned',await h.items(),'page b page/sub');
await h.ev(u=>chrome.tabs.create({url:u,pinned:true}),h.u('page?x=2'));await sleep(1500);h.eq('created pinned copy',[await h.items(),(await h.tabs()).filter(t=>t.p).length],['page b page/sub',3]);
await h.open();await h.click('.tile:nth-child(2) .menu');await sleep(450);await h.click('#urlInput');h.x('key ctrl+a');h.x(`type --delay 5 '${h.u('page?z')}'`);h.x('key Return');await sleep(400);h.shot('/tmp/d2.png');
h.eq('edit to a registered URL rejected',[await h.items(),await h.pe(`$('urlError').textContent`)],['page b page/sub','登録済みのURLです']);
h.x('key ctrl+a');h.x(`type --delay 5 '${h.u('b?keep=1#x')}'`);h.x('key Return');await sleep(500);h.eq('query and hash are kept when saved',await h.items(),'page b?keep=1#x page/sub');await sleep(200);h.shot('/tmp/d3.png');
h.eq('no errors',h.errs,[]);await h.done()})().catch(e=>{console.error(e);process.exit(1)})

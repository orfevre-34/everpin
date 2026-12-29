const {P,sleep}=require('./pop');(async()=>{const h=new P(5);await h.setup();await h.launch();await h.ready();
await h.pin('mail');await h.pin('cal');const t=await h.ev(u=>chrome.tabs.create({url:u}).then(t=>t.id),h.u('coffee'));await sleep(900);
await h.open();h.eq('popup size',h.g.slice(2),[360,600]);
await h.drag('#pin','#card',null,async()=>{h.eq('card reacts while over',(await h.st()).cls,'over');h.shot('/tmp/p1.png')});await sleep(150);h.shot('/tmp/p2.png');await sleep(1300);h.shot('/tmp/p3.png');
let s=await h.st();h.eq('drag pins',[s.phase,s.tiles,s.toast],['in','mail cal coffee','']);h.eq('tab pinned and registered',[await h.items(),(await h.tabs()).find(x=>x.id===t).p],['mail cal coffee',true]);
await h.drag('#pin',null,[20,30],null);await sleep(500);h.eq('drop on card keeps',(await h.st()).phase,'in');
await h.drag('#pin',null,[150,60]);await sleep(900);s=await h.st();h.eq('drag out unpins',[s.phase,s.tiles,s.undo,s.toast],['out','mail cal',true,'']);h.eq('tab is normal',(await h.tabs()).find(x=>x.id===t).p,false);
await h.click('button.toast');await sleep(900);s=await h.st();h.eq('undo',[s.phase,s.tiles,await h.items(),(await h.tabs()).find(x=>x.id===t).p],['in','mail cal coffee','mail cal coffee',true]);
await h.click('#pin');await sleep(900);h.eq('click unpins',(await h.st()).phase,'out');
await h.click('#pin');await sleep(1200);h.eq('click pins',[(await h.st()).phase,await h.items()],['in','mail cal coffee']);
await h.drag('#pin',null,[150,60]);await sleep(900);await h.drag('#pin',null,[-30,-60]);await sleep(500);h.eq('dropped off card: nothing',[(await h.st()).phase,await h.items()],['out','mail cal']);
await h.pe(`$('pin').focus()`);h.x('key space');await sleep(1200);h.eq('keyboard pins',(await h.st()).phase,'in');
h.ws.close();h.x('key Escape');await sleep(500);h.eq('escape closes popup',await h.isOpen(),false);
await h.ev(()=>chrome.tabs.create({}));await sleep(900);await h.open();s=await h.st();h.eq('new tab page not pinnable',[s.phase,s.cls],['out','blocked']);h.shot('/tmp/p4.png');
h.eq('no errors',h.errs,[]);await h.done()})().catch(e=>{console.error(e);process.exit(1)})

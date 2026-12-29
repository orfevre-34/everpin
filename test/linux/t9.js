const {P,sleep}=require('./pop');(async()=>{const h=new P(9);await h.setup();await h.launch();await h.ready();
await h.ev(()=>chrome.tabs.create({}));await sleep(300);await h.open();h.eq('empty state',await h.pe(`!$('empty').hidden`),true);h.ws.close();h.x('key Escape');
const ids=[];for(const p of ['mail','cal','note','music'])ids.push(await h.pin(p));await h.nav(ids[1],'cal/week');await h.ev(u=>chrome.tabs.create({url:u}),h.u('x'));await sleep(800);
await h.open();let s=await h.st();h.eq('away tile',s.tiles,'mail cal~ note music');h.shot('/tmp/q1.png');
// 押している途中に描き直しが起きてもクリックが届くか。端を押した場合も含む
await h.pe(`window.n=0;document.querySelector('.tile .menu').addEventListener('click',()=>n++);window.o=0;const op=document.querySelector('.tile .open');op.addEventListener('click',e=>{o++;e.stopImmediatePropagation()},true);0`);
for(let i=0;i<10;i++){const [x,y]=await h.at('.tile .menu');h.x(`mousemove ${x} ${y} mousedown 1`);await h.ev(i=>enqueue(async()=>{const it=await getItems();await patchItem(it[0].id,{title:'P /mail'+(i%2?'':' ')});}),i);await sleep(70);h.x('mouseup 1');await sleep(60);await h.pe('closeSheet()')}
h.eq('clicks survive rerender',await h.pe('n'),10);
for(const [fx,fy] of [[.01,.5],[.5,.015],[.5,.985],[.4,.99],[.01,.6],[.5,.5]]){await h.click('.tile .open',fx,fy);await sleep(60)}
h.eq('clicks at tile edges',await h.pe('o'),6);
await h.click('.tile:nth-child(2) .back');await sleep(900);h.eq('back button',[(await h.st()).tiles.trim(),(await h.tabs()).find(t=>t.id===ids[1]).u],['mail cal note music','cal']);
await h.nav(ids[2],'note/2');await sleep(300);await h.click('.tile:nth-child(3) .menu');await sleep(500);h.shot('/tmp/q2.png');await h.click('#useCurrent');await sleep(150);await h.click('#urlSave');await sleep(700);h.eq('setHome',await h.items(),'mail cal note/2 music');
await h.click('.tile:nth-child(2) .menu');await sleep(400);h.eq('no suggestion at home',await h.pe(`$('useCurrent').hidden`),true);
await h.click('#doRemove');await sleep(700);h.eq('remove from menu',await h.items(),'mail note/2 music');
await h.click('button.toast');await sleep(900);h.eq('undo restores position',[await h.items(),(await h.tabs()).filter(t=>t.p).map(t=>t.u).join(' ')],['mail cal note/2 music','mail cal note/2 music']);
await h.click('.tile:nth-child(2) .menu');await sleep(300);h.x('key Escape');await sleep(300);h.eq('escape closes only sheet',[await h.pe('sheet'),await h.isOpen()],[null,true]);
await h.c('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'dark'}]});await sleep(300);h.shot('/tmp/q3.png');await h.pe('closeSheet()');await sleep(200);h.shot('/tmp/q4.png');
await h.click('.tile:nth-child(4) .open');await sleep(700);h.eq('open shows tab and closes popup',[(await h.tabs()).find(t=>t.a).u,await h.isOpen()],['music',false]);
h.eq('no errors',h.errs,[]);await h.done()})().catch(e=>{console.error(e);process.exit(1)})

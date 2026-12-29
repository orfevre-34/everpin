// パネルでの並べ替え: node t19.js <n>
const {P,sleep}=require('./pop');(async()=>{const h=new P(+process.argv[2]||19);await h.setup();await h.launch();await h.ready();
const ids={};for(const p of ['a','b','c','d','e'])ids[p]=await h.pin(p);const x=await h.ev(u=>chrome.tabs.create({url:u}).then(t=>t.id),h.u('x'));await sleep(800);await h.open();
const tabs=async()=>(await h.tabs()).filter(t=>t.p).map(t=>t.u).join(' ');const dom=()=>h.pe(`[...$('tiles').children].map(e=>e.querySelector('b').textContent.replace('P /','')).join(' ')`);
const all=async()=>[await dom(),await h.items(),await tabs()];const same=o=>[o,o,o];
// 毎フレーム、つかんだタイルと指す位置のずれ、ほかのタイルの1フレームでの移動量を記録する
const rec=()=>h.pe(`window.rc={off:0,jump:0,w:new Set(),n:0,last:new Map(),stop:false,mx:0,my:0};addEventListener('pointermove',e=>{rc.mx=e.clientX;rc.my=e.clientY},true);(function f(){if(rc.stop)return;rc.n++;rc.w.add(innerWidth+','+document.body.scrollTop+','+$('app').getBoundingClientRect().y);for(const [id,el] of tiles){const b=el.getBoundingClientRect(),st=$('scroll').scrollTop,p=rc.last.get(id),t=performance.now();if(p&&!el.classList.contains('held')&&!el.classList.contains('settling')){const d=Math.hypot(b.x-p.x,b.y+st-p.y);rc.jump=Math.max(rc.jump,d/Math.max(1,(t-p.t)/16.7))}rc.last.set(id,{x:b.x,y:b.y+st,t})}requestAnimationFrame(f)})();0`);
const fin=async()=>{const r=await h.pe(`rc.stop=true;({jump:Math.round(rc.jump),w:[...rc.w],n:rc.n})`);return r};
await rec();await h.drag('.tile:nth-child(1) .open','.tile:nth-child(3) .open',null,async()=>{await sleep(300);h.shot('/tmp/m1.png');h.eq('held under pointer',await h.pe(`(()=>{const b=held.el.getBoundingClientRect();return Math.hypot(b.x+b.width/2-held.clientX,b.y+b.height/2-held.clientY)<8})()`),true)});await sleep(900);
const r=await fin();h.eq('a -> after c (panel, saved, tabs)',await all(),same('b c a d e'));h.eq('panel itself never moves',r.w.length,1);console.log('    frames',r.n,'max px per 16.7ms',r.jump);
h.eq('drag did not open the tab',[(await h.tabs()).find(t=>t.a).u,await h.isOpen()],['x',true]);
await h.drag('.tile:nth-child(5) .open','.tile:nth-child(1) .open');await sleep(900);h.eq('e -> first',await all(),same('e b c a d'));
await h.drag('.tile:nth-child(2) .menu','.tile:nth-child(5) .open');await sleep(700);h.eq('dragging from … does nothing',await all(),same('e b c a d'));await h.pe('closeSheet()');
await h.drag('.tile:nth-child(1) .open','.tile:nth-child(4) .open',null,async()=>{h.x('key Escape');await sleep(300);h.eq('Escape cancels, popup stays',[await dom(),await h.isOpen()],['e b c a d',true])});await sleep(500);h.eq('cancelled',await all(),same('e b c a d'));
await h.nav(ids.b,'b/deep');await sleep(500);h.eq('wide tile shown',await h.pe(`document.querySelectorAll('.away').length`),1);h.shot('/tmp/m2.png');
await h.drag('.tile:nth-child(2) .open','.tile:nth-child(5) .open');await sleep(900);h.shot('/tmp/m3.png');const o1=await all();h.eq('wide tile moved consistently',[o1[0]===o1[1],o1[0]!=='e b c a d',o1[0].replace('b','b/deep')===o1[2]],[true,true,true]);console.log('   ',o1[0]);
await h.drag('.tile:nth-child(1) .open',null,[0,105]);await sleep(900);const o2=await all();h.eq('narrow around wide',[o2[0]===o2[1],o2[0]!==o1[0]],[true,true]);console.log('   ',o2[0]);
await h.click('.tile.away .back');await sleep(1200);h.eq('home button still works',(await tabs()).includes('deep'),false);
// 計算した置き場所と、実際のCSSの配置が一致するか
h.eq('layout model matches CSS',await h.pe(`(()=>{let bad=0;for(let k=0;k<200;k++){const els=[...tiles.values()];els.forEach(e=>e.classList.toggle('away',Math.random()<.4));const s=slots([...$('tiles').children].map(e=>e.classList.contains('away')?2:1));[...$('tiles').children].forEach((e,i)=>{if(Math.abs(e.offsetLeft-s[i].x)>1||Math.abs(e.offsetTop-s[i].y)>1)bad++})}render();return bad})()`),0);await sleep(300);
// キーボード
await h.pe(`$('tiles').children[0].querySelector('.open').focus();0`);const k0=(await dom()).split(' ');h.x('key ctrl+Right');h.x('key ctrl+Right');await sleep(900);const kw=[k0[1],k0[2],k0[0],k0[3],k0[4]].join(' ');h.eq('ctrl+right twice',await all(),same(kw));h.eq('focus stays on tile, position announced',await h.pe(`[document.activeElement===$('tiles').children[2].querySelector('.open'),$('live').textContent]`),[true,'3 / 5']);
h.x('key ctrl+Left');await sleep(700);h.eq('ctrl+left',(await dom()).split(' ')[1],k0[0]);
// 刺さった項目の表示とクリック
await h.click('.tile:nth-child(3) .open');await sleep(700);h.eq('plain click still opens',[(await h.tabs()).find(t=>t.a).u,await h.isOpen()],[(await h.items()).split(' ')[2],false]);
// タブ欄での移動
const cur=(await h.items()).split(' ');h.x('mousemove 64 20 mousedown 1');for(let i=1;i<=8;i++){h.x(`mousemove ${64+i*14} 20`);await sleep(40)}h.x('mouseup 1');await sleep(1000);const o3=[await h.items(),await tabs()];h.eq('tab strip drag -> panel order',[o3[0]===o3[1],o3[0]!==cur.join(' ')],[true,true]);await h.open();h.eq('panel shows it',await dom(),o3[0]);
// 未登録の固定タブが混ざる場合
await h.ev(()=>chrome.tabs.create({pinned:true,index:1,active:false}));await sleep(900);await h.drag('.tile:nth-child(1) .open','.tile:nth-child(3) .open');await sleep(900);const t5=(await tabs()).split(' ');h.eq('unregistered pinned tab keeps its place',[t5[1],t5.filter((_,i)=>i!==1).join(' ')],['chrome://newtab/',await h.items()]);
// 2つのウィンドウ
const w=await h.ev(u=>chrome.windows.create({url:u,focused:false}).then(w=>w.id),h.u('w'));await sleep(900);const wt=(await h.tabs()).find(t=>t.u==='w').id;await h.ev(id=>chrome.tabs.update(id,{pinned:true}),wt);await h.ev(([w,u])=>chrome.tabs.create({windowId:w,url:u}),[w,h.u('y')]);await sleep(900);
const l=(await h.items()).split(' ');const mix=[l[0],'w',...l.slice(1,-1)];await h.ev(async mix=>{const it=await getItems();await actions.reorder({ids:mix.map(m=>it.find(i=>i.url.endsWith('/'+m)).id)})},mix);await sleep(1000);h.eq('mixed windows: order kept after tab events',await h.items(),mix.join(' '));
h.eq('no errors',h.errs,[]);await h.done()})().catch(e=>{console.error(e);process.exit(1)})

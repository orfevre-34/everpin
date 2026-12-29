// クリックの取りこぼし調査: 実際のポップアップで、位置を変えながら繰り返し押す
const {P,sleep}=require('./pop');(async()=>{const h=new P(+process.argv[2]||10);await h.setup();await h.launch();await h.ready();
await h.pin('mail');await h.pin('cal');await h.ev(u=>chrome.tabs.create({url:u}),h.u('x'));await sleep(+process.argv[3]||800);await h.open();
await h.pe(`window.log=[];for(const t of ['pointerdown','pointerup','click'])document.addEventListener(t,e=>{log.push(t+':'+(e.target.className||e.target.tagName)+'@'+e.clientX+','+e.clientY);if(t==='click'){e.stopImmediatePropagation()}},true);0`);
let miss=0,moved=0;const P2=[[.01,.5],[.5,.015],[.5,.985],[.4,.99],[.01,.6],[.5,.5]];
for(let r=0;r<10;r++)for(const [fx,fy] of P2){await h.pe('log=[],0');const [x,y]=await h.at('.tile .open',fx,fy);const g=h.g.join();h.x(`mousemove ${x} ${y}`);await sleep(100);h.x('click 1');await sleep(70);const l=await h.pe('log');const g2=await h.pe('[screenX,screenY,innerWidth,innerHeight].join()');
if(!l.some(e=>e.startsWith('click:open')||e.startsWith('click:face'))){miss++;if(g!==g2)moved++;console.log('miss',fx,fy,'popup moved:',g!==g2,g,g2,JSON.stringify(l))}}
console.log(`60 clicks, ${miss} missed, ${moved} while the popup window itself moved`);h.eq('no misses except harness aiming',miss-moved,0);await h.done()})().catch(e=>{console.error(e);process.exit(1)})

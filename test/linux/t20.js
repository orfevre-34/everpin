// 24枚で、端まで運んで一覧を送る。止めている間に並びが行き来しないかも見る
const {P,sleep}=require('./pop');(async()=>{const h=new P(+process.argv[2]||20);await h.setup();await h.launch();await h.ready();
await h.ev(async b=>{for(let i=1;i<=24;i++)await chrome.tabs.create({url:b+i,pinned:false}).then(t=>chrome.tabs.update(t.id,{pinned:true}))},h.u('t'));await sleep(4000);await h.ev(u=>chrome.tabs.create({url:u}),h.u('x'));await sleep(1000);await h.open();
const dom=()=>h.pe(`[...$('tiles').children].map(e=>e.querySelector('b').textContent.replace('P /t','')).join(' ')`);
h.eq('24 tiles',(await dom()).split(' ').length,24);
await h.pe(`window.ch=0;window.of=applyOrder;applyOrder=o=>{ch++;of(o)};0`);
const [x,y]=await h.at('.tile:nth-child(2) .open');h.x(`mousemove ${x} ${y} mousedown 1`);const s=await h.at('#scroll',.5,1);for(let i=1;i<=8;i++){h.x(`mousemove ${x} ${Math.round(y+(s[1]-8-y)*i/8)}`);await sleep(30)}
await sleep(2500);h.shot('/tmp/n1.png');h.eq('scrolled to the end',await h.pe(`$('scroll').scrollTop+$('scroll').clientHeight>=$('scroll').scrollHeight-1`),true);
h.eq('scroll range did not grow',await h.pe(`$('scroll').scrollHeight<=8*96+16`),true);const c=await h.pe('ch');await sleep(1000);h.eq('steady while holding still',await h.pe('ch'),c);console.log('    order changes',c);
h.x('mouseup 1');await sleep(1800);const o=(await dom()).split(' ');console.log('   ',o.join(' '));h.eq('2 landed in the last row',o.indexOf('2')>=21,true);h.eq('tabs follow',(await h.tabs()).filter(t=>t.p).map(t=>t.u.slice(1)).join(' '),o.join(' '));
h.eq('no errors',h.errs,[]);await h.done()})().catch(e=>{console.error(e);process.exit(1)})

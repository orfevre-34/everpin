// 同期: 2つのブラウザの storage.sync を、同期サーバーの代わりに中継する。node t21.js <n>（n と n+1 を使う）
const {P,sleep}=require('./pop');(async()=>{const n=+process.argv[2]||21;const A=new P(n),B=new P(n+1);for(const h of [A,B]){await h.setup();if(h===B)B.web=A.web;await h.launch();await h.ready()}
// 中継: 前回の中継時と比べて変わったキーを相手へ写す。両方で変わったキーはAを採る（サーバーに先に届いた側）
let last={};const read=h=>h.ev(()=>chrome.storage.sync.get(null));const J=JSON.stringify;
const relay=async()=>{const a=await read(A),b=await read(B),out={};for(const k of new Set([...Object.keys(a),...Object.keys(b),...Object.keys(last)])){const v=J(a[k])!==J(last[k])?a[k]:b[k];if(v!==undefined)out[k]=v}
 for(const [h,cur] of [[A,a],[B,b]])await h.ev(async([out,cur])=>{const rm=Object.keys(cur).filter(k=>!(k in out));const set=Object.fromEntries(Object.entries(out).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(cur[k])));if(rm.length)await chrome.storage.sync.remove(rm);if(Object.keys(set).length)await chrome.storage.sync.set(set)},[out,cur]);last=out};
const settle=async(k=3)=>{for(let i=0;i<k;i++){await sleep(1700);await relay()}await sleep(1700)};
const S=async h=>[await h.items(),(await h.tabs()).filter(t=>t.p).map(t=>t.u).join(' ')];const id=(h,u)=>h.ev(u=>getItems().then(i=>i.find(i=>i.url.endsWith('/'+u))?.id),u);const act=(h,t,m)=>h.ev(([t,m])=>enqueue(()=>actions[t](m)),[t,m]);
const icons=h=>h.ev(async()=>{const it=await getItems();return Object.fromEntries(Object.entries(await getIcons()).map(([k,v])=>[it.find(i=>i.id===k)?.url.split('/').pop(),v.emoji||'image']))});
B.u=A.u.bind(A);
await A.pin('a');await A.pin('b');await A.pin('c');await B.pin('b');await B.pin('z');
await settle();
const a1=await S(A),b1=await S(B);console.log('    A',a1,'B',b1);
A.eq('both lists equal, shared page not doubled',[a1[0]===b1[0],a1[0].split(' ').sort().join(' ')],[true,'a b c z']);
A.eq('no tab opened by itself',[a1[1],b1[1].split(' ').sort().join(' ')],['a b c','b z']);
const w0=await A.ev(()=>chrome.storage.sync.getBytesInUse(null));
// 安定: 何も変えなければ書き込みがない
const cnt=h=>h.ev(()=>{globalThis.wr=0;chrome.storage.sync.onChanged.addListener(()=>wr++)});await cnt(A);await cnt(B);await settle(2);A.eq('quiet when nothing changes',[await A.ev(()=>wr),await B.ev(()=>wr)],[0,0]);
// パネル
await B.ev(u=>chrome.tabs.create({url:u}),A.u('x'));await sleep(700);await B.open();A.eq('waiting tiles shown',await B.pe(`[...document.querySelectorAll('.waiting b')].map(b=>b.textContent.replace('P /','')).sort().join(' ')`),'a c');B.shot('/tmp/y1.png');
const pos=(await B.items()).split(' ').indexOf('a')+1;await B.click(`.tile:nth-child(${pos}) .open`);await sleep(1200);A.eq('click opens it in place',[(await S(B))[1].split(' ').sort().join(' '),(await B.tabs()).find(t=>t.a).u],['a b z','a']);
A.eq('tab order follows the list',(await S(B))[1],(await B.items()).split(' ').filter(u=>u!=='c').join(' '));
// 届いた項目のページをタブ欄で固定
const c=await B.ev(u=>chrome.tabs.create({url:u}).then(t=>t.id),A.u('c'));await sleep(800);await B.ev(id=>chrome.tabs.update(id,{pinned:true}),c);await sleep(1200);A.eq('pinning that page claims the item',await S(B),[b1[0],b1[0]]);
// 並べ替え
const ids=async(h,l)=>Promise.all(l.map(u=>id(h,u)));await act(A,'reorder',{ids:await ids(A,['z','c','b','a'])});await settle();A.eq('order arrives and tabs move',await S(B),['z c b a','z c b a']);A.eq('order on A',await S(A),['z c b a','c b a']);
// アイコン
await A.ev(async id=>{const icon=await emojiIcon('📅');await enqueue(()=>actions.setIcon({itemId:id,icon}))},await id(A,'c'));await settle();A.eq('emoji arrives',await icons(B),{c:'📅'});A.eq('sent as emoji only',await A.ev(()=>chrome.storage.sync.get(null).then(r=>Object.entries(r).filter(([k])=>k.startsWith('c:')).map(([,v])=>v))),[{emoji:'📅'}]);
await B.open();B.shot('/tmp/y2.png');A.eq('lock on the tile, no permission there',[await B.pe(`document.querySelectorAll('.tile.locked').length`),await B.ev(async()=>(await chrome.permissions.getAll()).origins)],[1,[]]);
await B.click('.tile.locked .allow');await sleep(500);B.shot('/tmp/y3.png');A.eq('tile lock explains before asking',[await B.pe(`$('accessNote').textContent.includes('127.0.0.1 のデータの読み取りと変更')&&!$('iconAccess').hidden`),await B.isOpen()],[true,true]);await B.click('#iconAllow');await sleep(1200);B.x('key Tab');await sleep(150);B.x('key space');await sleep(1500);A.eq('allowing applies it',await B.ev(async()=>(await chrome.tabs.query({pinned:true})).filter(t=>t.favIconUrl?.startsWith('data')).length),1);
// URLの変更と削除
await act(B,'setHome',{itemId:await id(B,'a'),url:A.u('a2')});await act(A,'remove',{itemId:await id(A,'b')});await settle();A.eq('edit and removal both arrive',[await A.items(),await B.items()],['z c a2','z c a2']);
A.eq('removed: unpinned, not closed',[(await S(B))[1],(await B.tabs()).some(t=>!t.p&&t.u==='b')],['z c a',true]);
// 同時: Aが外し、Bが書き換える
await act(A,'remove',{itemId:await id(A,'a2')});await act(B,'setHome',{itemId:await id(B,'a2'),url:A.u('a3')});await sleep(1700);const kk='i:'+await id(B,'a3');const v=(await read(B))[kk];last={...last};delete last.x;
{const b=await read(B);await A.ev(async([k,v,o])=>{await chrome.storage.sync.set({[k]:v})},[kk,v]);last={}}await settle();A.eq('edit beats removal',[(await A.items()).includes('a3'),await A.items()],[true,await B.items()]);
// Bが休んでいる間の変更
await B.quit();await act(A,'remove',{itemId:await id(A,'z')});await A.pin('new');await sleep(1500);const snap=await read(A);await B.launch();await B.ready();await B.ev(async s=>{await chrome.storage.sync.clear();await chrome.storage.sync.set(s)},snap);last=snap;await settle();A.eq('changes made while B was closed',await B.items(),await A.items());
// 同期側が丸ごと消える
const keep=await B.items();await B.ev(()=>chrome.storage.sync.clear());await sleep(2500);A.eq('wiped sync store does not unregister anything',[await B.items(),Object.keys(await read(B)).length>0],[keep,true]);
// 全部外す
last=await read(B);await A.ev(s=>chrome.storage.sync.clear().then(()=>chrome.storage.sync.set(s)),last);await settle(1);for(const u of (await A.items()).split(' '))await act(A,'remove',{itemId:await id(A,u)});await settle();A.eq('removing all arrives',[await A.items(),await B.items()],['','']);
// 容量
await A.ev(async()=>{const big=c=>'data:image/webp;base64,'+c.repeat(6900);for(let i=0;i<18;i++){const id='q'+String(i).padStart(2,'0');await enqueue(async()=>{await setItems([...await getItems(),{id,url:'https://q'+i+'.example/',title:'q'+i,lastUrl:'https://q'+i+'.example/'}]);await setWaiting([...await getWaiting(),id]);await saveIcon(id,{data:big(String.fromCharCode(65+i))})})}});await sleep(3000);await settle();
const cnts=async h=>h.ev(async()=>[(await getItems()).length,Object.keys(await getIcons()).length]);console.log('    icons A,B',await cnts(A),await cnts(B));A.eq('over quota: every item arrives, no icon lost on A',[(await cnts(A)),(await cnts(B))[0]],[[18,18],18]);A.eq('as many images as fit arrive',(await cnts(B))[1]>=12,true);
await B.quit().catch(()=>{});B.kids.forEach(k=>k.kill());await A.done()})().catch(e=>{console.error(e);process.exit(1)})

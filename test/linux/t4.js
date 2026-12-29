const {H,sleep}=require('./h');(async()=>{const h=new H(4);await h.setup({session:{restore_on_startup:1}});await h.launch();await h.ready();
const by=async()=>{const m={};for(const t of await h.tabs())if(t.p)(m[t.w]??=[]).push(t.u);return Object.values(m).map(x=>x.join()).join(' | ')};
await h.pin('a');const b=await h.pin('b');const w1=(await h.tabs())[0].w;
const w2=await h.ev(async u=>(await chrome.windows.create({url:u})).id,h.u('w2'));await sleep(1000);
await h.ev(([b,w2])=>chrome.tabs.move(b,{windowId:w2,index:0}),[b,w2]);await sleep(1500);
console.log('after move:',await by(),'| items',await h.items(),'|',await h.show());
h.eq('move keeps item',await h.items(),'a b');
await h.ev(w=>chrome.windows.remove(w),w2);await sleep(2500);
h.eq('window closed -> reopened in other',await by(),'a,b');h.eq('items',await h.items(),'a b');
const w3=await h.ev(async u=>(await chrome.windows.create({url:u})).id,h.u('w3'));await sleep(800);
await h.ev(async([w,u])=>{await chrome.tabs.create({windowId:w,url:u,pinned:true})},[w3,h.u('d')]);await sleep(1500);
h.eq('pin in 2nd window',await by(),'a,b | d');await sleep(3000);
await h.quit();await h.launch();await h.ready();await sleep(1000);
h.eq('2 windows restart',(await by()).split(' | ').sort().join(' | '),'a,b | d');h.eq('items',(await h.items()).split(' ').sort().join(),'a,b,d');
// 固定タブ1枚だけのウィンドウ
await h.ev(async()=>{for(const t of await chrome.tabs.query({}))if(!t.pinned)await chrome.tabs.remove(t.id)});await sleep(800);
const d=(await h.tabs()).find(t=>t.u==='d');await h.ev(id=>chrome.tabs.remove(id),d.id);await sleep(3000);
console.log('only tab of window closed:',await by());h.eq('d survives',(await h.tabs()).filter(t=>t.u==='d').length,1);
await h.done()})().catch(e=>{console.error(e);process.exit(1)})

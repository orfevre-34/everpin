// 閉じる代わりに休止させるブラウザ（ego lite）を見分け、裏の固定タブも登録URLへ戻す。通常のChromeでは誤って見分けない
const {H,sleep}=require('./h');(async()=>{const h=new H(+process.argv[2]||27);await h.setup();await h.launch('--disable-features=WebContentsDiscard');await h.ready();
await h.pin('a');await h.pin('b');const x=await h.ev(async u=>(await chrome.tabs.create({url:u})).id,h.u('x'));
await h.ev(async()=>{for(const t of await chrome.tabs.query({url:'chrome://newtab/'}))await chrome.tabs.remove(t.id)});await sleep(500);
const S=async()=>(await h.ev(()=>chrome.tabs.query({}))).sort((a,b)=>a.index-b.index).map(t=>`${t.pinned?'*':''}${(t.pendingUrl||t.url).replace(/^http:\/\/[^/]+\//,'')}${t.discarded?'~':''}${t.active?'!':''}`).join(' ');
const id=async p=>(await h.tabs()).find(t=>t.p&&t.u.startsWith(p)).id;const act=i=>h.ev(i=>chrome.tabs.update(i,{active:true}),i);
const known=()=>h.ev(async()=>(await chrome.storage.local.get('sleepy')).sleepy??false);
const discard=i=>h.ev(i=>chrome.tabs.discard(i).then(()=>1),i);
const ego=(i,to)=>h.ev(async([i,to])=>{await chrome.tabs.update(to,{active:true});await chrome.tabs.discard(i)},[i,to]);
// 通常のChrome
await h.nav(await id('a'),'a/deep');await act(x);await sleep(400);
await discard(await id('a'));await sleep(1200);h.eq('unknown browser: background page is kept',[await S(),await known()],['*a/deep~ *b x!',false]);
await act(await id('a'));await sleep(900);await act(await id('b'));await act(await id('a'));await act(x);await sleep(500);h.eq('quick switching',await known(),false);
await act(await id('a'));await sleep(500);await act(x);await sleep(20);await discard(await id('b'));await sleep(900);h.eq('another tab sleeps right after a switch',[await S(),await known()],['*a/deep *b~ x!',false]);
await act(await id('a'));await sleep(500);await discard(await id('a'));await sleep(1200);h.eq('active tab sleeps in place',[await S(),await known()],['*a/deep~! *b~ x',false]);
await act(x);await sleep(300);await act(await id('a'));await sleep(900);await act(x);await sleep(300);await discard(await id('a'));await sleep(1200);h.eq('sleeps 300ms after leaving',[await S(),await known()],['*a/deep~ *b~ x!',false]);
// ego lite
await act(await id('a'));await sleep(900);await ego(await id('a'),x);await sleep(1500);h.eq('closing the active tab reveals the browser',[await S(),await known()],['*a! *b~ x',true]);
await h.nav(await id('a'),'a/deep');await act(x);await sleep(1500);await discard(await id('a'));await sleep(1500);h.eq('background close: home, focus stays',[await S(),await h.items()],['*a *b~ x!','a b']);
const before=await id('a');await discard(before);await sleep(1200);h.eq('background close at home: stays asleep',await S(),'*a~ *b~ x!');
await act(await id('a'));await sleep(900);await h.nav(await id('a'),'a/deep');await act(x);await sleep(600);await h.ev(async()=>{for(const t of await chrome.tabs.query({pinned:true}))if(!t.discarded)await chrome.tabs.discard(t.id)});await sleep(1500);h.eq('again',await S(),'*a *b~ x!');
h.eq('not synced',await h.ev(async()=>JSON.stringify(await chrome.storage.sync.get(null)).includes('sleepy')),false);
await h.nav(await id('a'),'a/deep');await h.ev(()=>{setTimeout(()=>chrome.runtime.reload(),200)});await sleep(3000);await h.sw();await h.ready();await sleep(500);await discard(await id('a'));await sleep(1500);h.eq('still known after an update',await S(),'*a *b~ x!');
// 裏のタブが消えても判断は変えず、表示中の固定タブが実際に消えたら取り消す
await h.ev(i=>chrome.tabs.remove(i),await id('a'));await sleep(1200);h.eq('background removal keeps the record',await known(),true);
await act(await id('a'));await sleep(600);await h.ev(i=>chrome.tabs.remove(i),await id('a'));await sleep(1500);h.eq('real close of the active tab clears it',[await S(),await known()],['*a! *b x',false]);
h.eq('items',await h.items(),'a b');await h.done()})().catch(e=>{console.error(e);process.exit(1)})

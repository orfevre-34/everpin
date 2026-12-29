// タブの休止。自動の休止では開いていたページを保ち、ego liteの「閉じる」（隣へ移った直後の休止）では登録URLへ戻す
const {H,sleep}=require('./h');(async()=>{const h=new H(+process.argv[2]||23);await h.setup();const F=process.argv[3];await h.launch(...(F?['--enable-features=WebContentsDiscard']:['--disable-features=WebContentsDiscard']));await h.ready();
const S=async()=>(await h.ev(()=>chrome.tabs.query({}))).sort((a,b)=>a.index-b.index).map(t=>`${t.pinned?'*':''}${(t.pendingUrl||t.url).replace(/^http:\/\/[^/]+\//,'')}${t.discarded?'~':''}${t.active?'!':''}`).join(' ');
const idOf=async p=>(await h.tabs()).find(t=>t.p&&t.u.startsWith(p))?.id;
await h.pin('a');await h.pin('b');const other=await h.ev(async u=>(await chrome.tabs.create({url:u})).id,h.u('x'));
await h.ev(async()=>{for(const t of await chrome.tabs.query({url:'chrome://newtab/'}))await chrome.tabs.remove(t.id)});await sleep(500);
const act=id=>h.ev(id=>chrome.tabs.update(id,{active:true}),id);
const forget=()=>h.ev(()=>chrome.storage.local.remove('sleepy'));const setup=async()=>{await forget();await act(other);await sleep(200);await h.nav(await idOf('a'),'a/deep');await sleep(200)};
const ego=(gap=0,busy=0)=>h.ev(async([id,o,gap,busy])=>{if(busy)enqueue(()=>new Promise(r=>setTimeout(r,busy)));await chrome.tabs.update(o,{active:true});if(gap)await new Promise(r=>setTimeout(r,gap));await chrome.tabs.discard(id)},[A,other,gap,busy]);
const items='a b';
await setup();await h.ev(id=>chrome.tabs.discard(id),await idOf('a'));await sleep(1500);h.eq('background discard keeps page',await S(),'*a/deep~ *b x!');
await act(await idOf('a'));await sleep(1200);h.eq('reopened by user: same page',[await S(),await h.items()],['*a/deep! *b x',items]);
A=await idOf('a');await ego();await sleep(1500);h.eq('close in ego after a discard: home',[await S(),await h.items()],['*a! *b x',items]);
await setup();A=await idOf('a');await act(A);await sleep(500);await ego();await sleep(1500);h.eq('close in ego: home',await S(),'*a! *b x');
await setup();A=await idOf('a');await act(A);await sleep(500);await ego(0,2500);await sleep(4500);h.eq('close in ego while busy: home',await S(),'*a! *b x');
for(const gap of [400,1000]){await setup();A=await idOf('a');await act(A);await sleep(500);await ego(gap);await sleep(1500);h.eq(`discard ${gap}ms after leaving keeps page`,await S(),'*a/deep~ *b x!');await act(await idOf('a'));await sleep(900)}
await setup();A=await idOf('a');await act(A);await sleep(500);await ego(600,2500);await sleep(4500);h.eq('discard after leaving while busy keeps page',await S(),'*a/deep~ *b x!');await act(await idOf('a'));await sleep(900);
await setup();A=await idOf('a');await act(A);await sleep(500);const r=await h.ev(id=>chrome.tabs.discard(id).then(t=>'ok',e=>e.message),A);await sleep(1500);console.log('active discard:',r,'|',await S());h.eq('active discard keeps page',(await S()).replace('~',''),'*a/deep! *b x');
h.eq('items',await h.items(),items);await h.done()})().catch(e=>{console.error(e);process.exit(1)});var A;

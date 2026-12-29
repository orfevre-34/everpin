// 同期の内容が一部だけ先に届く場合と、届いた項目を固定で引き取った後の復帰
const {H,sleep}=require('./h');(async()=>{const h=new H(+process.argv[2]||22);await h.setup();await h.launch();await h.ready();
const all=()=>h.ev(()=>chrome.storage.sync.get(null)),put=o=>h.ev(o=>chrome.storage.sync.set(o),o),drop=k=>h.ev(k=>chrome.storage.sync.remove(k),k);const pins=async()=>(await h.tabs()).filter(t=>t.p).map(t=>t.u).join(' ');
const icons=()=>h.ev(async()=>Object.values(await getIcons()).map(i=>i.emoji).join());
await h.pin('a');await h.pin('b');const ida=await h.ev(async()=>(await getItems())[0].id);await h.ev(async id=>{const icon=await emojiIcon('📅');await enqueue(()=>actions.setIcon({itemId:id,icon}))},ida);await sleep(2500);const full=await all();
h.eq('both stored',Object.keys(full).map(k=>k[0]).sort().join(''),'ciio');
await h.ev(()=>chrome.storage.sync.clear().then(()=>{}));await h.ev(o=>chrome.storage.sync.set({o}),full.o);await sleep(2500);
h.eq('only the order arrived: nothing unregistered',[await h.items(),await pins(),await icons()],['a b','a b','📅']);
{const {o,...rest}=full;const c=Object.keys(rest).find(k=>k[0]==='c');const {[c]:_,...items}=rest;await put(items);await sleep(2500);h.eq('items arrived, icon not yet: icon kept',[await h.items(),await icons()],['a b','📅']);await put(rest);await sleep(2500)}
h.eq('all arrived: same as before',[await h.items(),await icons(),JSON.stringify(Object.keys(await all()).sort())],['a b','📅',JSON.stringify(Object.keys(full).sort())]);
// 本当に外された場合は、並び順との前後によらず反映する
const it=await h.ev(async()=>(await getItems())[1].id);const g=()=>({gone:Date.now()});await put({o:[ida]});await sleep(2500);h.eq('order alone does not remove',await h.items(),'a b');await put({['i:'+it]:g()});await sleep(2500);h.eq('real removal applies',[await h.items(),await pins()],['a','a']);
await put({['i:n1']:{url:h.u('n'),title:'n',tone:2},o:[ida,'n1']});await sleep(2500);h.eq('new item waits',[await h.items(),await pins()],['a n','a']);await put({['i:n1']:g()});await sleep(2000);await put({o:[ida]});await sleep(2500);h.eq('removal in the other order',await h.items(),'a');
await put({['c:'+ida]:g()});await sleep(2500);h.eq('icon reset elsewhere applies',await icons(),'');
await put({'i:old':{gone:Date.now()-91*86400000}});await sleep(2500);h.eq('old marks are cleaned up',Object.keys(await all()).includes('i:old'),false);
// 引き取った項目のウィンドウを閉じる
await put({['i:w1']:{url:h.u('w'),title:'w',tone:3},o:[ida,'w1']});await sleep(2500);
const w=await h.ev(u=>chrome.windows.create({url:u}).then(w=>w.id),h.u('w'));await sleep(1200);await h.ev(async w=>{const [t]=await chrome.tabs.query({windowId:w});await chrome.tabs.update(t.id,{pinned:true})},w);await sleep(1200);h.eq('claimed',[await h.items(),(await h.tabs()).filter(t=>t.p&&t.u==='w').length],['a w',1]);
await h.ev(w=>chrome.windows.remove(w),w);await sleep(3000);h.eq('window closed: reopened in the other window',await pins(),'a w');
await h.done()})().catch(e=>{console.error(e);process.exit(1)})

// 登録URLの読み込み中に別ページへ移った場合、移動先を転送先として記録しないか
const {H,sleep}=require('./h');const http=require('http');(async()=>{const h=new H(+process.argv[2]||12);await h.setup();
let other,O;const LAT=+process.argv[3]||0;const page=(q,r)=>{if(q.url==='/elsewhere'&&!q.late&&LAT){q.late=1;return setTimeout(()=>page(q,r),LAT)}r.setHeader('content-type','text/html');const m=q.url;
 if(m==='/redir'){r.writeHead(302,{location:'/landed'});return r.end()}
 if(m==='/slowredir')return setTimeout(()=>{r.writeHead(302,{location:'/landed2'});r.end()},900);
 if(m==='/toslow'){r.writeHead(302,{location:'/slowland'});return r.end()}
 if(m==='/slowland')return setTimeout(()=>r.end('<title>slowland</title>'),900);
 if(m==='/xsite'){r.writeHead(302,{location:O+'landed3'});return r.end()}
 if(m==='/slowhead')return setTimeout(()=>r.end('<title>slowhead</title>'),1500);
 if(m==='/slowbody'){r.write('<title>slowbody</title><p>part'.padEnd(2000));return setTimeout(()=>r.end('end'),1500)}
 r.end(`<title>${m}</title>`)};
h.srv.removeAllListeners('request');h.srv.on('request',page);other=http.createServer(page).listen(8500+h.n);O=`http://localhost:${8500+h.n}/`;
await h.launch();await h.ready();const id=await h.pin('start');
await h.ev(id=>{globalThis.evs=[];chrome.tabs.onUpdated.addListener((t,c,tab)=>{if(t===id&&(c.url||c.status))evs.push(JSON.stringify(c)+' u='+tab.url+' p='+(tab.pendingUrl||''))})},id);
const go=async(name,home,moveTo,delay,want)=>{await h.ev(async([id,home,away])=>{await chrome.tabs.update(id,{url:away});await new Promise(r=>setTimeout(r,600));const it=(await getItems())[0];await enqueue(()=>actions.setHome({itemId:it.id,url:home}));evs.length=0;await enqueue(()=>actions.reset({itemId:it.id}))},[id,home,h.u('away')]);
 if(moveTo){await sleep(delay);await h.ev(([id,u])=>chrome.tabs.update(id,{url:u}),[id,moveTo])}await sleep(2300);const l=await h.ev(async()=>(await getItems())[0].landed??null);h.eq(name,l,want);if(process.env.V)console.log('   ',(await h.ev(()=>evs)).join('\n    '))};
let bad=0;const N=14;for(let i=0;i<N;i++){const l=await h.ev(async([id,home,away,to,d])=>{await chrome.tabs.update(id,{url:away});await new Promise(r=>setTimeout(r,400));const it=(await getItems())[0];await enqueue(()=>actions.setHome({itemId:it.id,url:home}));await enqueue(()=>actions.reset({itemId:it.id}));await new Promise(r=>setTimeout(r,d));await chrome.tabs.update(id,{url:to});await new Promise(r=>setTimeout(r,1200));return (await getItems())[0].landed??null},[id,h.u('slowhead'),h.u('away'),i%2?O+'elsewhere':h.u('elsewhere'),200+i*37]);if(l!==null){bad++;}}
h.eq(`${N} moves, destination answers in ${LAT}ms, none misrecorded`,bad,0);other.close();await h.done()})().catch(e=>{console.error(e);process.exit(1)})

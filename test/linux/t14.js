// 登録URLの読み込み中に別ページへ移った場合、移動先を転送先として記録しないか
const {H,sleep}=require('./h');const http=require('http');(async()=>{const h=new H(+process.argv[2]||12);await h.setup();
let other,O;const page=(q,r)=>{r.setHeader('content-type','text/html');const m=q.url;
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
await go('redirect recorded',h.u('redir'),null,0,h.u('landed'));
await go('slow redirect recorded',h.u('slowredir'),null,0,h.u('landed2'));
await go('left before first byte, same site',h.u('slowhead'),h.u('elsewhere'),400,null);
await go('left before first byte, other site',h.u('slowhead'),O+'elsewhere',400,null);
await go('left while body loading',h.u('slowbody'),h.u('elsewhere'),500,null);
await go('redirect to a slow page recorded',h.u('toslow'),null,0,h.u('slowland'));
await go('redirect to other site recorded',h.u('xsite'),null,0,O+'landed3');
await go('left while redirected page loads',h.u('toslow'),O+'elsewhere',400,null);
await go('no redirect',h.u('plain'),null,0,null);
other.close();await h.done()})().catch(e=>{console.error(e);process.exit(1)})

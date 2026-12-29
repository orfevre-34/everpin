// 登録URLの編集と、転送されるサイトの扱い
const {P,sleep}=require('./pop');const http=require('http');(async()=>{const h=new P(+process.argv[2]||12);await h.setup();
h.srv.removeAllListeners('request');h.srv.on('request',(q,r)=>{if(q.url==='/short'){r.writeHead(302,{location:'/long/home'});return r.end()}r.setHeader('content-type','text/html');r.end(`<title>P ${q.url}</title>`)});
await h.launch();await h.ready();const a=await h.pin('mail');await h.pin('cal');await h.ev(u=>chrome.tabs.create({url:u}),h.u('x'));await sleep(700);await h.open();
const type=async(t)=>{await h.click('#urlInput');h.x('key ctrl+a');h.x(`type --delay 5 '${t}'`);await sleep(200)};const val=e=>h.pe(e);
await h.click('.tile:nth-child(1) .menu');await sleep(450);h.shot('/tmp/e1.png');
h.eq('shows URL, save off',await val(`[$('urlInput').value,$('urlSave').disabled,document.activeElement.className]`),[h.u('mail'),true,'panel']);
await type('not a url');await h.click('#urlSave');await sleep(200);h.shot('/tmp/e2.png');h.eq('bad input rejected',[await val(`$('urlError').textContent.length>0&&sheet!==null`),await h.items()],[true,'mail cal']);
await type(h.u('sho'));await h.ev(()=>enqueue(async()=>{const i=await getItems();await patchItem(i[0].id,{title:'P /mail!'})}));await sleep(200);h.x('type --delay 5 rt');await sleep(150);
h.eq('typing survives a rerender',await val(`$('urlInput').value`),h.u('short'));h.x('key Return');await sleep(700);
h.eq('saved with Enter',[await h.items(),await val('sheet'),(await h.st()).undo],['short cal',null,true]);h.eq('tile offers back',(await h.st()).tiles,'mail!~ cal');h.eq('tab not moved',(await h.tabs()).find(t=>t.id===a).u,'mail');
await h.click('button.toast');await sleep(500);h.eq('undo',[await h.items(),(await h.st()).tiles],['mail cal','mail! cal']);
await h.click('.tile:nth-child(1) .menu');await sleep(400);await type(h.u('short'));await h.click('#urlSave');await sleep(500);await h.click('.tile:nth-child(1) .back');await sleep(1200);
h.eq('redirected home counts as home',[(await h.tabs()).find(t=>t.id===a).u,await h.items(),(await h.st()).tiles],['long/home','short cal','long/home cal']);
await h.nav(a,'other');await sleep(300);h.eq('away again after leaving',(await h.st()).tiles,'long/home~ cal');
h.ws.close();h.x('key Escape');await h.ev(id=>chrome.tabs.remove(id),a);await sleep(1500);h.eq('close reopens edited URL',(await h.tabs()).filter(t=>t.p).map(t=>t.u).join(),'long/home,cal');
await h.open();h.eq('tile at home',(await h.st()).tiles,'long/home cal');h.eq('no errors',h.errs,[]);await h.done()})().catch(e=>{console.error(e);process.exit(1)})

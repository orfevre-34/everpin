// 許可がまだないサイトで画像を選ぶ。断ると何も起きず、許すと選ぶウィンドウが開く。項目の「外す」までの後始末も見る
const {P,sleep}=require('./pop');(async()=>{const h=new P(+process.argv[2]||18);await h.setup();await h.launch();await h.ready();await h.pin('a');await h.ev(u=>chrome.tabs.create({url:u}),h.u('x'));await sleep(800);
const wins=()=>h.ev(async()=>(await chrome.windows.getAll()).filter(w=>w.type==='popup').length);const perms=()=>h.ev(async()=>(await chrome.permissions.getAll()).origins);
const go=async()=>{if(!await h.isOpen())await h.open();await h.pe('picking=false;closeSheet()');await h.click('.tile .menu');await sleep(400);await h.click('#iconButton');await sleep(500);await h.click('#iconImage');await sleep(1300)};
await go();h.x('key Escape');await sleep(1000);h.eq('denied: no window',[await wins(),await perms()],[0,[]]);
await go();h.x('key Tab');await sleep(200);h.x('key space');await sleep(2000);h.shot('/tmp/k1.png');h.eq('allowed: one window',[await wins(),await perms()],[1,['http://127.0.0.1/*']]);
h.eq('items untouched',await h.items(),'a');await h.done()})().catch(e=>{console.error(e);process.exit(1)})

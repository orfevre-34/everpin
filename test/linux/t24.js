// 初回だけの同意。同意の前は何も保存せず、タブにも触れない
const {P,sleep}=require('./pop');const fs=require('fs'),path=require('path'),os=require('os');(async()=>{const h=new P(+process.argv[2]||24);await h.setup();h.unasked=true;
await h.launch();await sleep(500);
const store=()=>h.ev(async()=>{const o={};for(const a of ['local','sync','session'])o[a]=Object.keys(await chrome.storage[a].get(null)).sort().join();return o});
const badge=()=>h.ev(()=>chrome.action.getBadgeText({}));
await h.ev(u=>chrome.storage.sync.set({'i:zz':{url:u,title:'far',tone:1}}),h.u('far'));
const mk=async(p)=>h.ev(async u=>(await chrome.tabs.create({url:u,pinned:true})).id,h.u(p));
const a=await mk('a');await mk('b');await h.ev(u=>chrome.tabs.create({url:u}),h.u('x'));await sleep(1800);
h.eq('nothing stored before consent',await store(),{local:'',sync:'i:zz',session:''});
h.eq('badge',await badge(),'!');h.shot('/tmp/c0.png');
await h.ev(id=>chrome.tabs.remove(id),a);await sleep(1200);h.eq('closed tab is not reopened',(await h.tabs()).filter(t=>t.p).map(t=>t.u),['b']);
const rej=await h.ev(()=>new Promise(r=>{const f=actions.pin;let n=0;actions.pin=()=>{n++};init().then(v=>{actions.pin=f;r([v,n])})}));h.eq('init refuses',rej,[null,0]);
await h.open();h.eq('consent is shown, panel is not',await h.pe(`[!$('consent').hidden,$('app').hidden,document.documentElement.scrollHeight,document.querySelector('#nowTitle').textContent]`),[true,true,600,'']);
h.shot('/tmp/c1.png');await h.c('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'dark'}]});await sleep(300);h.shot('/tmp/c2.png');await h.c('Emulation.setEmulatedMedia',{features:[]});
h.eq('messages are refused',await h.pe(`chrome.runtime.sendMessage({type:'pin',tabId:view.now?.id??1}).then(r=>r.ok)`),false);
h.eq('button and texts fit',await h.pe(`(()=>{const b=$('agree').getBoundingClientRect(),u=document.querySelector('#consent ul').getBoundingClientRect();return b.bottom<=600&&u.bottom<b.top-8})()`),true);
h.eq('still nothing stored',(await store()).local,'');
h.x('key Escape');await sleep(400);if(await h.isOpen()){h.ws.close()}
// バックグラウンドが眠っていても、押せば同意が記録される
await h.cdp.send('Target.getTargets');await h.open();await h.click('#agree');await sleep(3500);h.shot('/tmp/c3.png');
h.eq('panel after consent',await h.pe(`[$('consent').hidden,$('app').hidden]`),[true,false]);
h.eq('existing pins registered, synced item received',await h.items(),'b far');h.eq('badge gone',await badge(),'');h.eq('no errors',h.errs.filter(e=>!/同意/.test(e)),['console'].filter(()=>0));
h.x('key Escape');await sleep(300);h.keepAlive;await h.quit();h.unasked=true;await h.launch('--restore-last-session');await h.ready();
h.eq('not asked again after restart',[await badge(),await h.ev(async()=>!!(await chrome.storage.local.get('consent')).consent)],['',true]);
await h.open();h.eq('panel right away',await h.pe(`$('consent').hidden`),true);await h.done()})().catch(e=>{console.error(e);process.exit(1)})

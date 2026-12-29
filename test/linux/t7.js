const {H,sleep}=require('./h');(async()=>{const h=new H(7);await h.setup();await h.launch();await h.ready();
await h.pin('a');const b=await h.pin('b');await h.nav(b,'b/deep');
await h.ev(()=>{setTimeout(()=>chrome.runtime.reload(),200)});await sleep(3000);await h.sw();await h.ready();
h.eq('update/reload keeps page and items',[await h.show(),await h.items()],['*a *b/deep! chrome://newtab/','a b']);
await h.ev(async()=>{await chrome.storage.local.clear();await chrome.storage.sync.clear();setTimeout(()=>chrome.runtime.reload(),200)});await sleep(3000);await h.sw();await h.ev(()=>agree());await h.ready();
h.eq('fresh install registers existing pins',await h.items(),'a b/deep');
await h.done()})().catch(e=>{console.error(e);process.exit(1)})

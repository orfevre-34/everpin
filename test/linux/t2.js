// restart: node t2.js <n> <restore_on_startup 5|1>
const {H,sleep}=require('./h');(async()=>{const n=+process.argv[2],r=+process.argv[3];const h=new H(n);await h.setup({session:{restore_on_startup:r}});await h.launch();await h.ready();
const pins=async()=>(await h.tabs()).filter(t=>t.p).map(t=>t.u).join();
const a=await h.pin('a'),b=await h.pin('b'),c=await h.pin('c');await h.nav(a,'a/deep');await h.nav(b,'other/site');await sleep(3000);
await h.quit();await h.launch();await h.ready();await sleep(1000);
h.eq(`[${r}] restart resets`,await pins(),'a,b,c');h.eq('items',await h.items(),'a b c');console.log('   ',await h.show());
await h.ev(()=>actions.settings({patch:{resetOnStartup:false}}));let t=await h.tabs();await h.nav(t.filter(t=>t.p)[1].id,'b/deep');await sleep(3000);
await h.quit();await h.launch();await h.ready();await sleep(1000);
h.eq(`[${r}] reset off keeps page`,await pins(),'a,b/deep,c');h.eq('items',await h.items(),'a b c');
await h.ev(()=>actions.settings({patch:{resetOnStartup:true}}));await sleep(3000);
h.chrome.kill('SIGKILL');require('child_process').spawnSync('pkill',['-9','-f',h.dir]);await sleep(1000);
await h.launch();await h.ready();await sleep(1500);h.shot(`/tmp/crash${r}.png`);
h.eq(`[${r}] crash restart`,await pins(),'a,b,c');console.log('   ',await h.show());h.eq('items',await h.items(),'a b c');
await h.done()})().catch(e=>{console.error(e);process.exit(1)})

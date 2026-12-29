const {H,sleep}=require('./h');(async()=>{const h=new H(5);await h.setup();await h.launch();await h.ready();
await h.pin('mail');const b=await h.pin('calendar');await h.pin('a-very-long-path-name-for-checking-ellipsis-in-the-list/index.html');
const p=await h.b.contexts()[0].newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>m.type()==='error'&&errs.push(m.text()));
await p.setViewportSize({width:360,height:420});await p.goto(`chrome-extension://${h.id}/popup.html`);await sleep(500);
await h.nav(b,'calendar/day');await sleep(500);
await p.screenshot({path:'/tmp/pop.png'});await p.emulateMedia({colorScheme:'dark'});await p.screenshot({path:'/tmp/popd.png'});
const li=p.locator('li').nth(1);h.eq('buttons enabled when away',await li.getByText('登録URLに戻す').isEnabled(),true);
await li.getByText('登録URLに戻す').click();await sleep(1000);h.eq('reset',(await h.tabs())[1].u,'calendar');
await h.nav(b,'calendar/week');await sleep(400);await li.getByText('今のURLを登録').click();await sleep(500);
h.eq('setHome',(await h.items()).split(' ')[1],'calendar/week');
await p.locator('li').nth(0).getByText('登録を外す').click();await sleep(700);h.eq('remove',(await h.tabs()).filter(t=>t.p).length,2);h.eq('list',await p.locator('li').count(),2);
await p.locator('#resetOnStartup').uncheck();await sleep(300);h.eq('setting saved',await h.ev(async()=>(await getSettings()).resetOnStartup),false);
await p.locator('.open').nth(0).click();await sleep(600);h.eq('open activates same tab',(await h.tabs()).find(t=>t.id===b).a,true);
h.eq('no page errors',errs,[]);await h.done()})().catch(e=>{console.error(e);process.exit(1)})

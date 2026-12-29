// 前のバージョンからの更新。登録は残り、同意するまで止まり、同意の後にそのまま使える。引数: ポート 前のバージョンのフォルダ
const {P,sleep}=require('./pop');const fs=require('fs'),cp=require('child_process');(async()=>{const now=process.env.EXT,old=process.argv[3];const dir='/tmp/hp-ext-'+process.pid;fs.cpSync(old,dir,{recursive:true});
const H=require('./h');const h=new P(+process.argv[2]||25);await h.setup();h.unasked=true;h.path=dir;await h.launch();await h.ready();
await h.pin('a');const b=await h.pin('b');await h.pin('other/c');await h.ev(u=>chrome.tabs.create({url:u}),h.u('x'));await sleep(500);const before=await h.items();
const icon=await h.ev(async()=>{const it=await getItems();await saveIcon(it[0].id,await emojiIcon('📅'));return it.map(i=>i.id)});
fs.rmSync(dir,{recursive:true});fs.cpSync(now,dir,{recursive:true});await h.cdp.send('Extensions.loadUnpacked',{path:dir});await sleep(2500);await h.sw();
h.eq('version',await h.ev(()=>chrome.runtime.getManifest().version),JSON.parse(fs.readFileSync(now+'/manifest.json')).version);
h.eq('items kept, marked',[await h.items(),await h.ev(()=>chrome.action.getBadgeText({}))],[before,'!']);
await h.nav(b,'b/moved');await sleep(300);h.eq('nothing recorded meanwhile',await h.ev(async()=>(await getItems()).map(i=>i.lastUrl.replace(/.*?\/\/[^/]*\//,'')).join(' ')),before);
await h.open();h.eq('asks',await h.pe(`!$('consent').hidden`),true);await h.click('#agree');await sleep(2500);
h.eq('same items after consent',[await h.items(),JSON.stringify(await h.ev(async()=>(await getItems()).map(i=>i.id)))===JSON.stringify(icon),await h.ev(async()=>Object.values(await getIcons()).map(i=>i.emoji))],[before,true,['📅']]);
h.eq('open page is kept, no extra tab',(await h.tabs()).filter(t=>t.p).map(t=>t.u),['a','b/moved','other/c']);
await h.ev(id=>chrome.tabs.remove(id),b);await sleep(1200);h.eq('close returns home again',(await h.tabs()).filter(t=>t.p).map(t=>t.u),['a','b','other/c']);
fs.rmSync(dir,{recursive:true});await h.done()})().catch(e=>{console.error(e);process.exit(1)})

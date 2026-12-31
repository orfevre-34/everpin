// アイコンの変更（許可の画面は、実際のマウスとキーで操作する）
const {P,sleep}=require('./pop');const fs=require('fs');(async()=>{const h=new P(+process.argv[2]||17);await h.setup();
h.srv.removeAllListeners('request');h.srv.on('request',(q,r)=>{const u=q.url;
 if(/\.(ico|png)/.test(u)){r.setHeader('content-type','image/svg+xml');return r.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="red"/></svg>')}
 r.setHeader('content-type','text/html;charset=utf-8');if(u.includes('csp'))r.setHeader('content-security-policy',"default-src 'none'");
 r.end(`<title>P ${u}</title>${u.includes('nolink')?'':'<link rel="shortcut icon" href="/a.png">'}<h1>x</h1>${u.includes('busy')?`<script>let n=0;setInterval(()=>{let l=document.querySelector("link[rel*='icon']");if(n%3==0){l.remove();l=document.createElement('link');document.head.append(l)}l.rel='icon';l.href='/b'+(n++)+'.png'},100)</script>`:''}${u.includes('fight')?`<script>new MutationObserver(()=>{for(const l of document.querySelectorAll('link'))if(l.rel!='icon'||l.href.startsWith('data')){l.rel='icon';l.href='/f.png'}}).observe(document.head,{childList:true,subtree:true,attributes:true})</script>`:''}`)});
await h.launch();await h.ready();
const fav=async id=>{const f=await h.ev(id=>chrome.tabs.get(id).then(t=>t.favIconUrl),id);return f?.startsWith('data')?'custom':f?.replace(/^http:\/\/[^/]+/,'')};
const perms=()=>h.ev(async()=>(await chrome.permissions.getAll()).origins);
const pinned=async()=>(await h.tabs()).filter(t=>t.p);
const favs=async()=>{const o=[];for(const t of await pinned())o.push(t.u+'='+await fav(t.id));return o.join(' ')};
await h.pin('csp');await h.pin('busy');await h.pin('nolink');await h.ev(u=>chrome.tabs.create({url:u}),h.u('x'));await sleep(800);
h.eq('no host permission at install',await perms(),[]);
await h.open();await h.click('.tile:nth-child(1) .menu');await sleep(400);h.shot('/tmp/i1.png');
let t0=Date.now();await h.click('#iconButton');await sleep(700);h.shot('/tmp/i2.png');await h.click('#emojiTab');await sleep(500);console.log('    emoji',await h.pe(`$('emoji').children.length`),'fill ms',await h.pe(`(()=>{const d=document.createElement('div'),t=performance.now();fillEmoji(d,()=>{});return performance.now()-t})()`));
h.eq('access note is visible before any prompt',await h.pe(`(()=>{const b=$('accessNote').getBoundingClientRect();return b.height>10&&b.bottom<600&&$('accessNote').textContent})()`),'アイコンを変えるには、127.0.0.1 のデータの読み取りと変更の許可が必要です（このサイトのみ）。');h.eq('sheet fits',await h.pe(`document.querySelector('.panel').getBoundingClientRect().top>=0&&document.body.scrollTop===0`),true);
await h.click('#emoji button[value="📅"]');await sleep(1200);h.shot('/tmp/i3.png');
console.log('    popup open during prompt:',await h.isOpen());
h.eq('icon saved before the answer',await h.ev(async()=>Object.values(await getIcons()).map(i=>i.emoji)),['📅']);
h.x('key Escape');await sleep(1000);h.shot('/tmp/i4.png');
h.eq('denied: no permission, tab unchanged',[await perms(),(await favs()).includes('custom')],[[],false]);
if(!await h.isOpen()){await h.open()}
if(!await h.pe('sheet')){await h.click('.tile:nth-child(1) .menu');await sleep(400)}
h.eq('lock shown',await h.pe(`!$('iconAllow').hidden`),true);h.shot('/tmp/i5.png');
await h.click('#iconAllow');await sleep(1200);h.x('key Tab');await sleep(150);h.shot('/tmp/i6.png');
global.h=h;Object.assign(h,{fav,perms,pinned,favs});
if(process.argv[3]==='look'){await h.done()}
await require('./t17b')(h,sleep);await h.done()})().catch(e=>{console.error(e);process.exit(1)})

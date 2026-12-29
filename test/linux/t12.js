// メニューや設定を開閉する間、背景が動かないかを毎フレーム調べる
const {P,sleep}=require('./pop');(async()=>{const h=new P(+process.argv[2]||12);await h.setup();await h.launch();await h.ready();
for(let i=0;i<+(process.argv[3]||4);i++)await h.pin('p'+i);await h.ev(u=>chrome.tabs.create({url:u}),h.u('x'));await sleep(700);await h.open();
const watch=async(name,act)=>{await h.pe(`window.fr=[];window.t0=performance.now();(function f(){const a=$('app').getBoundingClientRect(),d=document.documentElement;fr.push([a.x,a.y,a.height,document.body.scrollTop,d.scrollTop,innerWidth,innerWidth-d.clientWidth,$('scroll').scrollTop].join());if(performance.now()-t0<1100)requestAnimationFrame(f)})();0`);await act();await sleep(1150);const u=await h.pe('[...new Set(fr)]');h.eq(name+': background steady (x,y,h,bodyScroll,docScroll,w,bar,listScroll)',u.length,1);if(u.length>1)console.log('   ',u.slice(0,8).join(' / '))};
await watch('open menu',()=>h.click('.tile:nth-child(2) .menu'));await watch('close menu by backdrop',()=>h.click('#sheetClose',.5,.2));
await watch('right-click menu',async()=>{const [x,y]=await h.at('.tile:nth-child(3) .open');h.x(`mousemove ${x} ${y}`);await sleep(100);h.x('click 3')});await watch('close menu by Escape',async()=>h.x('key Escape'));

await h.click('.tile:nth-child(2) .menu');await sleep(500);await watch('remove with undo toast',()=>h.click('#doRemove'));
h.eq('no errors',h.errs,[]);await h.done()})().catch(e=>{console.error(e);process.exit(1)})

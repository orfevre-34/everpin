const { chromium } = require('playwright');
const { spawn, execSync } = require('child_process');
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
// 既定ではリポジトリの extension/ と、playwrightのChromiumを使う。環境変数 EXT と CHROME で差し替えられる。
const EXT = path.resolve(process.env.EXT || path.join(__dirname, '../../extension'));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
class H {
  constructor(n){ this.n=n; this.disp=':'+(100+n); this.port=9400+n; this.web=8400+n; this.dir=fs.mkdtempSync(path.join(os.tmpdir(),'hp-')); this.fail=0; }
  async setup(prefs){
    this.srv=http.createServer((q,r)=>{r.setHeader('content-type','text/html');r.end(`<title>P ${q.url}</title><h1>${q.url}</h1>`)}).listen(this.web);
    this.kids=[spawn('Xvfb',[this.disp,'-screen','0','1400x900x24'],{stdio:'ignore'})]; await sleep(700);
    this.kids.push(spawn('openbox',[],{env:{...process.env,DISPLAY:this.disp},stdio:'ignore'})); await sleep(300);
    prefs={...prefs,extensions:{ui:{developer_mode:true}}};{fs.mkdirSync(this.dir+'/Default');fs.writeFileSync(this.dir+'/Default/Preferences',JSON.stringify(prefs));}
  }
  u(p){return `http://127.0.0.1:${this.web}/${p}`}
  // CDP経由の読み込みは次回起動で消える一時扱い。通常の「パッケージ化されていない拡張機能」と同じ状態にする。
  keep(){ const f=this.dir+'/Default/Preferences'; if(!this.loaded)return; const p=JSON.parse(fs.readFileSync(f)); for(const e of Object.values(p.extensions.settings)) if(e.location===4) e.creation_flags&=~0x8000; fs.writeFileSync(f,JSON.stringify(p)); }
  async launch(...extra){
    this.keep();
    this.chrome=spawn(process.env.CHROME||chromium.executablePath(),[`--user-data-dir=${this.dir}`,`--remote-debugging-port=${this.port}`,'--enable-unsafe-extension-debugging','--no-first-run','--no-default-browser-check','--window-position=0,0','--window-size=1200,800','--password-store=basic','--disable-search-engine-choice-screen',...extra],{env:{...process.env,DISPLAY:this.disp},stdio:'ignore'});
    this.exited=new Promise(r=>this.chrome.on('exit',r));
    for(let i=0;i<40;i++){try{this.b=await chromium.connectOverCDP(`http://127.0.0.1:${this.port}`);break}catch{await sleep(250)}}
    this.cdp=await this.b.newBrowserCDPSession();
    if(!this.loaded){await this.cdp.send('Extensions.loadUnpacked',{path:this.path||EXT});this.loaded=1}
    await this.sw();
    if(!this.unasked) await this.ev(()=>typeof agree==='function'&&agree()); // 既定では同意済みとして始める
  }
  async sw(){ for(let i=0;i<40;i++){let s; for(const c of this.b.contexts()[0].serviceWorkers()) if((await c.evaluate(()=>chrome.runtime?.getManifest?.().permissions?.includes('favicon')&&!!chrome.storage).catch(()=>0))&&await c.evaluate(()=>typeof reconcile==='function').catch(()=>0)) s=c; if(s){this.w=s; this.id=new URL(s.url()).host; return s} await sleep(250)} throw Error('no sw') }
  ev(f,a){return this.w.evaluate(f,a)}
  async ready(){ for(let i=0;i<60;i++){ if(await this.ev(async()=>(await chrome.storage.session.get('ready')).ready).catch(()=>0)) return; await sleep(250)} throw Error('not ready') }
  async tabs(){ return (await this.ev(()=>chrome.tabs.query({}))).sort((a,b)=>a.windowId-b.windowId||a.index-b.index).map(t=>({id:t.id,w:t.windowId,p:t.pinned,a:t.active,u:(t.pendingUrl||t.url).replace(/^http:\/\/127.0.0.1:\d+\//,'')})) }
  async show(){ return (await this.tabs()).map(t=>`${t.p?'*':''}${t.u}${t.a?'!':''}`).join(' ') }
  items(){ return this.ev(async()=>(await chrome.storage.local.get('items')).items?.map(i=>i.url.replace(/^http:\/\/127.0.0.1:\d+\//,'')).join(' ')) }
  pin(p){ return this.ev(async(url)=>{const t=await chrome.tabs.create({url}); await new Promise(r=>setTimeout(r,700)); await chrome.tabs.update(t.id,{pinned:true}); await new Promise(r=>setTimeout(r,300)); return t.id},this.u(p)) }
  nav(id,p){ return this.ev(async([id,url])=>{await chrome.tabs.update(id,{url}); await new Promise(r=>setTimeout(r,700))},[id,this.u(p)]) }
  x(c){ return execSync('xdotool '+c,{env:{...process.env,DISPLAY:this.disp}}).toString() }
  shot(f){ execSync(`import -window root ${f}`,{env:{...process.env,DISPLAY:this.disp}}) }
  eq(name,got,want){ const ok=JSON.stringify(got)===JSON.stringify(want); if(!ok)this.fail++; console.log(`${ok?'PASS':'FAIL'} ${name}${ok?'':`\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`}`) }
  async quit(){ await this.cdp.send('Browser.close').catch(()=>{}); await Promise.race([this.exited,sleep(8000)]); await sleep(300) }
  async done(){ await this.quit().catch(()=>{}); this.kids.forEach(k=>k.kill()); this.srv.close(); console.log(this.fail?`${this.fail} failed`:'all passed'); process.exit(this.fail?1:0) }
}
module.exports={H,sleep,EXT};

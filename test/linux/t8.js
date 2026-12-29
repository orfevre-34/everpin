const {H,sleep}=require('./h');(async()=>{const h=new H(8);await h.setup();await h.launch();await h.ready();
const p=await h.b.contexts()[0].newPage();await p.goto('chrome://extensions');await sleep(1200);
const i=await p.evaluate(()=>chrome.developerPrivate.getExtensionsInfo().then(a=>a.filter(e=>e.name.startsWith('Everpin')).map(e=>[e.name,e.version,e.state,e.manifestErrors.length,e.runtimeErrors.length])));
h.eq('loads without errors',i,[['Everpin',require(require('./h').EXT+'/manifest.json').version,'ENABLED',0,0]]);h.shot('/tmp/ext.png');await h.done()})().catch(e=>{console.error(e);process.exit(1)})

import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {handle} from './resolver.mjs';
import {launchBrowser,BrowserBridge} from './browser-bridge.mjs';
const html=await readFile(new URL('./Resonance_Forge.html',import.meta.url),'utf8');
const port=8787,host='127.0.0.1',origin=`http://${host}:${port}`;let bridge,launching=false,child;
const server=createServer(async(req,res)=>{try{if(req.headers.host!==`${host}:${port}`){res.writeHead(403).end('Invalid host');return;}const url=new URL(req.url,origin);let r;
if(url.pathname==='/api/player/control'){if(req.method!=='GET'||req.headers['x-forge-control']!=='1'||(req.headers.origin&&req.headers.origin!==origin)){res.writeHead(403).end('Local deck only');return;}const input=Object.fromEntries(url.searchParams);try{r=Response.json(bridge?await bridge.control(input):{available:false,launching},{headers:{'Cache-Control':'no-store'}});}catch(e){r=Response.json({available:!!bridge,error:String(e.message||e).slice(0,200)},{status:422,headers:{'Cache-Control':'no-store'}});}}
else r=await handle(new Request(url.href,{method:req.method}),html);res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));}catch{res.writeHead(500).end('Resolver error');}});
server.on('error',e=>{console.error(e.message);process.exitCode=1;});server.listen(port,host,async()=>{console.log(`Resonance Forge ready: ${origin}/\nKeep this window open during the session. Ctrl+C stops it.`);if(process.argv.includes('--open')||process.env.FORGE_TEST_DEBUG_PORT){launching=true;try{if(process.env.FORGE_TEST_DEBUG_PORT){bridge=new BrowserBridge(Number(process.env.FORGE_TEST_DEBUG_PORT));}else{const b=await launchBrowser();child=b.child;bridge=new BrowserBridge(b.port);}console.log('Dedicated browser control ready.');}catch(e){console.log('Automatic embed control unavailable: '+e.message);if(process.platform==='win32'){const w=spawn('rundll32.exe',['url.dll,FileProtocolHandler',origin+'/'],{detached:true,stdio:'ignore'});w.on('error',()=>{});w.unref();}}finally{launching=false;}}});
function shutdown(){bridge?.close();if(child&&!child.killed)child.kill();server.close(()=>process.exit(0));setTimeout(()=>process.exit(0),2000).unref();}process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);

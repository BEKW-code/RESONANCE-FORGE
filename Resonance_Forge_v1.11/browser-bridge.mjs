// A local-only, dedicated browser controller. No extraction, cookies, or media proxy.
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
const ROOT='http://127.0.0.1:8787';
const providers=new Set(['suno.com','www.suno.com','rumble.com','www.rumble.com','player.rumble.com']);
function checkedEmbed(raw){const u=new URL(raw);if(u.protocol!=='https:'||u.port||u.username||u.password||!providers.has(u.hostname)||!/^\/embed\/[\w.-]+\/?$/.test(u.pathname))throw Error('Unsupported embed');return u;}
function browserPath(){const e=process.env;const paths=process.platform==='win32'?[...new Set([e.ProgramFiles,e['ProgramFiles(x86)'],e.LOCALAPPDATA].filter(Boolean))].flatMap(p=>[join(p,'BraveSoftware','Brave-Browser','Application','brave.exe'),join(p,'Google','Chrome','Application','chrome.exe'),join(p,'Microsoft','Edge','Application','msedge.exe')]):process.platform==='darwin'?['/Applications/Brave Browser.app/Contents/MacOS/Brave Browser','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge']:['/usr/bin/brave-browser','/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/microsoft-edge'];return [e.FORGE_BROWSER,...paths].filter(Boolean).find(existsSync);}
export async function launchBrowser(){const path=browserPath();if(!path)throw Error('Brave, Chrome or Edge not found.');const profile=process.env.FORGE_PROFILE||join(process.env.LOCALAPPDATA||homedir(),'ResonanceForge','browser-profile');await mkdir(profile,{recursive:true});const child=spawn(path,[`--user-data-dir=${profile}`,'--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--no-first-run','--no-default-browser-check','--autoplay-policy=no-user-gesture-required',`--load-extension=${fileURLToPath(new URL('./suno-observer',import.meta.url))}`,ROOT+'/'],{stdio:'ignore'});child.on('error',e=>console.error('Browser:',e.message));for(let i=0;i<100;i++){try{const raw=await readFile(join(profile,'DevToolsActivePort'),'utf8'),port=Number(raw.split('\n')[0]);if(!Number.isInteger(port)||port<1024||port>65535)throw Error();const r=await fetch(`http://127.0.0.1:${port}/json/version`,{signal:AbortSignal.timeout(500)});if(r.ok)return {port,child};}catch{}await delay(100);}throw Error('Dedicated browser did not expose its local control connection.');}
// Install only in the public provider frame. Observe normal media controls,
// including audio elements constructed in JS rather than inserted into the DOM.
export function installMediaTracker(){
 if(!['suno.com','www.suno.com','rumble.com','www.rumble.com','player.rumble.com'].includes(location.hostname)||window.__forgeMediaTracker)return;
 const list=new Set(),track=m=>{if(m instanceof HTMLMediaElement){list.add(m);if(m.loop)m.loop=false;}};
 Object.defineProperty(window,'__forgeMediaTracker',{value:list,configurable:true});
 const original=HTMLMediaElement.prototype.play;
 HTMLMediaElement.prototype.play=function(...args){track(this);return original.apply(this,args)};
 try{const AudioOriginal=window.Audio;window.Audio=new Proxy(AudioOriginal,{construct(target,args,newTarget){const m=Reflect.construct(target,args,newTarget);track(m);return m},apply(target,thisArg,args){const m=Reflect.apply(target,thisArg,args);track(m);return m}})}catch{}
 for(const name of ['play','playing','loadedmetadata'])document.addEventListener(name,e=>track(e.target),true);new MutationObserver(records=>{for(const r of records)if(r.type==='attributes'&&r.attributeName==='loop')track(r.target);}).observe(document,{subtree:true,attributes:true,attributeFilter:['loop']});
}
const TRACKER=`(${installMediaTracker.toString()})()`;
export class CDP {
 constructor(ws){this.ws=ws;this.id=0;this.pending=new Map();this.contexts=new Map();this.sessions=new Map([['',{type:'page'}]]);this.ready=new Map();ws.addEventListener('message',e=>{try{this.receive(JSON.parse(e.data))}catch{}});ws.addEventListener('close',()=>{for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(Error('Browser disconnected'));}this.pending.clear();});}
 static async connect(url){const ws=new WebSocket(url);await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{ws.close();reject(Error('Browser connection timed out'));},3000);ws.addEventListener('open',()=>{clearTimeout(timer);resolve();},{once:true});ws.addEventListener('error',()=>{clearTimeout(timer);reject(Error('Browser connection failed'));},{once:true});});const c=new CDP(ws);await c.enable('');return c;}
 send(method,params={},sessionId=''){return new Promise((resolve,reject)=>{if(this.ws.readyState!==1){reject(Error('Browser disconnected'));return;}const id=++this.id,timer=setTimeout(()=>{this.pending.delete(id);reject(Error('Browser command timed out: '+method));},2800);this.pending.set(id,{resolve,reject,timer});this.ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});}
 enable(s){if(this.ready.has(s))return this.ready.get(s);const p=(async()=>{try{await Promise.allSettled([this.send('Runtime.enable',{},s),this.send('Page.enable',{},s),this.send('Page.addScriptToEvaluateOnNewDocument',{source:TRACKER,runImmediately:true},s).catch(()=>this.send('Page.addScriptToEvaluateOnNewDocument',{source:TRACKER},s)),this.send('Target.setAutoAttach',{autoAttach:true,waitForDebuggerOnStart:true,flatten:true},s)]);}finally{if(s)await this.send('Runtime.runIfWaitingForDebugger',{},s).catch(()=>{});}})();this.ready.set(s,p);return p;}
 receive(m){if(m.id){const p=this.pending.get(m.id);if(!p)return;this.pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);return;}const s=m.sessionId||'',p=m.params||{};if(m.method==='Target.attachedToTarget'){if(p.targetInfo?.type==='iframe'){this.sessions.set(p.sessionId,{...p.targetInfo,parentSession:s});void this.enable(p.sessionId);}else if(p.waitingForDebugger){void this.send('Runtime.runIfWaitingForDebugger',{},p.sessionId).catch(()=>{});}return;}if(m.method==='Target.detachedFromTarget'){this.sessions.delete(p.sessionId);this.ready.delete(p.sessionId);for(const [k,v] of this.contexts)if(v.session===p.sessionId)this.contexts.delete(k);return;}if(m.method==='Runtime.executionContextCreated'&&p.context.auxData?.isDefault){this.contexts.set(s+':'+p.context.id,{session:s,id:p.context.id,origin:p.context.origin,frameId:p.context.auxData.frameId});}if(m.method==='Runtime.executionContextDestroyed')this.contexts.delete(s+':'+p.executionContextId);if(m.method==='Runtime.executionContextsCleared')for(const [k,v] of this.contexts)if(v.session===s)this.contexts.delete(k);}
 async evaluate(ctx,expression,byValue=true){const r=await this.send('Runtime.evaluate',{...(ctx.id?{contextId:ctx.id}:{}),expression,returnByValue:byValue,userGesture:true,awaitPromise:false},ctx.session||'');if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||'Browser evaluation failed');return byValue?r.result?.value:r.result;}
 close(){this.ws.close();}
}
export function sameEmbed(actual,expected){try{const u=new URL(actual),e=new URL(expected),host=x=>x.hostname.replace(/^www\./,'').replace(/^player\./,'');if(u.protocol!=='https:'||host(u)!==host(e))return false;const clean=x=>x.pathname.replace(/\/$/,'');if(clean(u)===clean(e))return true;if(host(e)==='suno.com'){const id=x=>x.pathname.match(/^\/(?:embed(?:\/song)?|song)\/([0-9a-f-]{36})\/?$/i)?.[1]?.toLowerCase();return !!id(e)&&id(u)===id(e);}return false;}catch{return false;}}
// Run inside the provider's actual visible embed, not in the surrounding HTML.
export function observe(expected,action,attempt,ownedFrame=false){if(!sameEmbed(location.href,expected)&&!(ownedFrame&&location.protocol==='https:'&&['suno.com','www.suno.com','rumble.com','www.rumble.com','player.rumble.com'].includes(location.hostname)))return null;installMediaTracker();return observeMedia(action,attempt);}
export function observeMedia(action,attempt){
 // Completion is latched for the lifetime of this embed document. Never allow
 // a provider's auto-repeat or a delayed Play request to clear it.
 const state=window.__resonanceForgeObserver??={ended:false,played:false,lastAttempt:'',lastCommandAt:0,lastPlayError:'',media:null,prev:0,duration:0};
 const roots=[document],found=new Set(window.__forgeMediaTracker||[]);for(let i=0;i<roots.length;i++){for(const x of roots[i].querySelectorAll('*')){if(x.shadowRoot)roots.push(x.shadowRoot);if(x instanceof HTMLMediaElement)found.add(x);}}const candidates=[...found];
 const m=candidates.find(x=>!x.paused&&!x.ended&&x.currentTime>0)||candidates.find(x=>!x.paused&&!x.ended)|| (candidates.includes(state.media)?state.media:null)||candidates.find(x=>x.currentTime>0||x.readyState>0)||candidates[0];
 const latch=()=>{state.ended=true;try{state.media?.pause();}catch{}};
 const sample=()=>{if(!state.media)return;const x=state.media,t=Number.isFinite(x.currentTime)?x.currentTime:0,d=Number.isFinite(x.duration)?x.duration:0;
   if(x.loop)x.loop=false;
   if(x.ended){state.played=true;latch();}
   const old=state.prev,oldDuration=state.duration||d;
   if(state.played&&oldDuration>0&&old>=oldDuration-Math.min(3,Math.max(.5,oldDuration*.04))&&t<Math.min(2,oldDuration*.25)&&old-t>Math.min(.5,oldDuration*.3))latch();
   if(location.hostname.includes('rumble.com')?t>0.10:(!x.paused&&!x.ended||t>0))state.played=true;
   state.prev=t;state.duration=d||oldDuration;
   if(state.ended&&!x.paused)x.pause();
 };
 if(m&&state.media!==m){const previous=state.media;
   // Some players replace their media node at the end rather than emit ended.
   if(previous&&state.played&&state.duration>0&&state.prev>=state.duration-Math.min(3,Math.max(.5,state.duration*.04)))latch();
   state.media=m;state.prev=0;state.duration=0;
   m.addEventListener('ended',()=>{if(state.media===m){state.played=true;latch();}});
   for(const event of ['timeupdate','seeking','seeked','playing','pause','durationchange','loadedmetadata'])m.addEventListener(event,()=>{if(state.media===m)sample();});
 }
 sample();let command='';
 if(!state.ended&&action==='pause'){if(m){m.pause();command='paused';}else{const b=[...document.querySelectorAll('button,[role=button]')].find(b=>/^(pause|mettre en pause)$/i.test((b.getAttribute('aria-label')||b.getAttribute('title')||b.textContent||'').trim()));if(b){b.click();command='pause requested';}}}
 else if(!state.ended&&!state.played&&action==='play'&&(!state.lastAttempt||(location.hostname.includes('rumble.com')&&(state.playAttempts||0)<4&&Date.now()-state.lastCommandAt>3000))){state.lastCommandAt=Date.now();state.playAttempts=(state.playAttempts||0)+1;if(m&&!m.paused&&!m.ended){state.lastAttempt=attempt;command='already playing';}else if(m&&(m.currentSrc||m.src||m.readyState)){state.lastAttempt=attempt;m.loop=false;m.play().then(()=>{state.lastPlayError='';},e=>{state.lastPlayError=String(e?.message||e).slice(0,150);});command='play requested';}else{const b=[...document.querySelectorAll('button,[role=button]')].find(b=>!b.disabled&&b.getBoundingClientRect().width>0&&/^(play(?:\s+.*)?|lecture|écouter)$/i.test((b.getAttribute('aria-label')||b.getAttribute('title')||b.textContent||'').trim()));if(b){state.lastAttempt=attempt;b.click();command='play requested';}}}
 return {found:true,media:!!m||state.ended,paused:m?m.paused:true,mediaCount:candidates.length,readyState:m?.readyState??0,mediaError:m?.error?.message||state.lastPlayError||'',ended:!!state.ended,played:state.played,time:m&&Number.isFinite(m.currentTime)?m.currentTime:0,duration:m&&Number.isFinite(m.duration)?m.duration:state.duration||0,command};
}
export class BrowserBridge {
 constructor(port){this.port=port;this.clients=new Map();this.tail=Promise.resolve();}
 async control(input){const task=this.tail.then(()=>this.run(input));this.tail=task.catch(()=>{});return task;}
 async run({embed,session,epoch,action='status',attempt=''}){
  const u=checkedEmbed(embed);if(!/^[\w-]{1,100}$/.test(session)||!/^\d{1,10}$/.test(epoch)||!['prepare','status','play','pause'].includes(action)||!/^[-\w]{0,100}$/.test(attempt))throw Error('Invalid control request');
  const targets=await (await fetch(`http://127.0.0.1:${this.port}/json/list`,{signal:AbortSignal.timeout(1500)})).json();
  const pages=targets.filter(t=>t.type==='page'&&[ROOT+'/',ROOT+'/Resonance_Forge.html'].includes(t.url.split(/[?#]/)[0]));let deckFound=false,diagnostic={stage:'deck-not-found',pages:pages.length};
  for(const t of pages){let c=this.clients.get(t.id);try{if(!c||c.ws.readyState!==1){c=await CDP.connect(t.webSocketDebuggerUrl);this.clients.set(t.id,c);}
   // Evaluate the top frame explicitly: Runtime contexts may be reported late,
   // or the origin field may be empty. Match the actual deck identity instead.
   if(await c.evaluate({session:''},'window.__forgeSession+":"+window.__forgeEpoch')!==session+':'+epoch)continue;
   deckFound=true;if(action==='prepare')return {available:true,found:true,deckFound:true,prepared:true,diagnostic:{stage:'prepared'}};
   let ownerId;try{const obj=await c.evaluate({session:''},'document.querySelector("#media iframe")',false);if(obj?.objectId){try{const node=await c.send('DOM.describeNode',{objectId:obj.objectId});ownerId=node.node?.frameId||node.node?.contentDocument?.frameId;}finally{void c.send('Runtime.releaseObject',{objectId:obj.objectId}).catch(()=>{});}}}catch{}
   // An out-of-process iframe can appear in Target.getTargets before its
   // auto-attach event arrives. Attach that exact frame if necessary.
   if(ownerId&&!Array.from(c.sessions.values()).some(x=>x.targetId===ownerId)&&!Array.from(c.contexts.values()).some(x=>x.frameId===ownerId)){try{const targets=await c.send('Target.getTargets');const target=targets.targetInfos?.find(x=>x.targetId===ownerId&&x.type==='iframe');if(target){const attached=await c.send('Target.attachToTarget',{targetId:ownerId,flatten:true});c.sessions.set(attached.sessionId,target);await c.enable(attached.sessionId);}}catch{}}
   const owned=new Set(ownerId?[ownerId]:[]);const tree=(node,inside=false)=>{if(!node)return;inside=inside||owned.has(node.frame?.id);if(inside)owned.add(node.frame.id);for(const child of node.childFrames||[])tree(child,inside);};
   const trees=await Promise.allSettled([...c.sessions.keys()].map(async s=>({s,r:await c.send('Page.getFrameTree',{},s)})));for(const x of trees)if(x.status==='fulfilled')tree(x.value.r.frameTree,owned.has(c.sessions.get(x.value.s)?.targetId));
   const contexts=[...c.contexts.values()];for(const [s,info] of c.sessions)if(s&&!contexts.some(x=>x.session===s))contexts.push({session:s,frameId:info.targetId,origin:info.url});
   diagnostic={stage:'provider-frame-not-found',pages:pages.length,frames:contexts.length,ownerFound:!!ownerId,providerFrames:0};
   const inspect=(ctx,verb,ownedFrame)=>c.evaluate(ctx,`(()=>{const sameEmbed=${sameEmbed.toString()},installMediaTracker=${installMediaTracker.toString()},observeMedia=${observeMedia.toString()};return (${observe.toString()})(${JSON.stringify(u.href)},${JSON.stringify(verb)},${JSON.stringify(attempt)},${ownedFrame});})()`);
   const results=[];for(const ctx of contexts){const ownedFrame=owned.has(ctx.frameId)||owned.has(c.sessions.get(ctx.session)?.targetId);let providerOrigin=false;try{const origin=new URL(ctx.origin);providerOrigin=providers.has(origin.hostname)&&origin.protocol==='https:';}catch{}if(!ownedFrame&&!providerOrigin)continue;diagnostic.providerFrames++;try{const result=await inspect(ctx,'status',ownedFrame);if(result?.found)results.push({ctx,ownedFrame,result});}catch(e){diagnostic.lastError=String(e.message).slice(0,150);}}
   if(results.length){const selected=results.find(x=>x.result.ended)||results.find(x=>x.result.media&&!x.result.paused)||results.find(x=>x.result.media)||results.find(x=>x.ownedFrame)||results[0];let result=selected.result;if(action!=='status'&&!result.ended){try{result=await inspect(selected.ctx,action,selected.ownedFrame)||result;}catch(e){diagnostic.lastError=String(e.message).slice(0,150);}}return {available:true,...result,deckFound:true,diagnostic:{...diagnostic,stage:result.media?'media-connected':'provider-has-no-media',mediaCount:result.mediaCount||0}};}

  }catch(e){diagnostic={stage:'browser-command-error',error:String(e.message).slice(0,150)};}}
  return {available:true,found:false,deckFound,diagnostic};
 }
 close(){for(const c of this.clients.values())c.close();this.clients.clear();}
}

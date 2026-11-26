(()=>{
'use strict';
// No media extraction or network requests. Observe ordinary player events in
// this frame, and only respond to the Forge deck on its loopback origin.
if(window===window.top||window.__forgeSunoObserver||!Array.from(location.ancestorOrigins||[]).includes('http://127.0.0.1:8787'))return;
window.__forgeSunoObserver=true;
const ROOT='http://127.0.0.1:8787', tracked=new Set();
let token='', selected=null, last=0, total=0, highWater=0, hasPlayed=false, done=false, commanded=false, lastPost=0, attempts=0, lastAttempt=0,held=false,lastHoldCommand=-1,userPaused=false;
const originalPlay=HTMLMediaElement.prototype.play;
function register(m){if(!(m instanceof HTMLMediaElement)||tracked.has(m))return;tracked.add(m);m.loop=false;
 for(const event of ['playing','play','pause','timeupdate','durationchange','loadedmetadata','seeking','seeked','ended','error'])m.addEventListener(event,()=>{if(m===selected||!selected)sample(true);});}
HTMLMediaElement.prototype.play=function(...args){register(this);if(done||held)return Promise.resolve();return originalPlay.apply(this,args);};
try{const A=window.Audio;window.Audio=new Proxy(A,{construct(t,a,n){const m=Reflect.construct(t,a,n);register(m);return m;},apply(t,o,a){const m=Reflect.apply(t,o,a);register(m);return m;}});}catch{}
for(const ev of ['play','playing','loadedmetadata'])document.addEventListener(ev,e=>register(e.target),true);
function discover(){for(const m of document.querySelectorAll('audio,video'))register(m);const next=[...tracked].find(m=>!m.paused&&!m.ended&&m.currentTime>0)||[...tracked].find(m=>!m.paused&&!m.ended)||selected||[...tracked].find(m=>Number.isFinite(m.duration)&&m.duration>0)||[...tracked][0];if(next&&next!==selected){if(selected&&hasPlayed&&((total>0&&highWater>=total-0.5)||highWater>1&&next.currentTime<0.75))done=true;selected=next;last=0;total=0;}}
function sample(force=false){discover();const m=selected;if(!m)return send(false,0,0,true,force);const t=Number.isFinite(m.currentTime)?m.currentTime:0,d=Number.isFinite(m.duration)&&m.duration>0?m.duration:total;if(m.loop)m.loop=false;if(m.ended||(hasPlayed&&highWater>1&&t<0.75&&highWater-t>1))done=true;if(location.hostname.includes('rumble.com')?t>0.10:(!m.paused||t>0))hasPlayed=true;if(!m.paused&&!held)userPaused=false;if(hasPlayed&&d>0&&t>=d-0.04)done=true;highWater=Math.max(highWater,t);last=t;total=d;if(done||held){for(const node of tracked)if(!node.paused)node.pause();}send(true,t,d,m.paused,force);}
function send(media,time,duration,paused,force){if(!token||(!force&&performance.now()-lastPost<350))return;lastPost=performance.now();window.parent.postMessage({type:'forge-suno-state',token,media,time,duration,paused,played:hasPlayed,ended:done,commanded,userPaused},ROOT);}
function originalSunoStart(){if(done||held||userPaused||hasPlayed||(commanded&&location.hostname.endsWith('suno.com'))||attempts>=4||performance.now()-lastAttempt<1800)return;discover();if(location.hostname.includes('rumble.com')&&selected&&(selected.currentSrc||selected.src||selected.readyState)){commanded=true;attempts++;lastAttempt=performance.now();originalPlay.call(selected).catch(()=>{});return;}const b=[...document.querySelectorAll('button,[role=button]')].find(b=>!b.disabled&&b.getBoundingClientRect().width>0&&/^(play(?:\s+.*)?|lecture|écouter|watch now)$/i.test((b.getAttribute('aria-label')||b.getAttribute('title')||b.textContent||'').trim()));if(b){commanded=true;attempts++;lastAttempt=performance.now();b.click();return;}if(selected&&(selected.currentSrc||selected.src||selected.readyState)){commanded=true;attempts++;lastAttempt=performance.now();originalPlay.call(selected).catch(()=>{});}}
function playOnce(){
 if(!location.hostname.includes('rumble.com'))return originalSunoStart();
 if(done||held||userPaused||hasPlayed||(commanded&&location.hostname.endsWith('suno.com'))||attempts>=(location.hostname.includes('rumble.com')?6:4)||performance.now()-lastAttempt<(location.hostname.includes('rumble.com')?2200:1800))return;
 discover();const rumble=location.hostname.includes('rumble.com');
 const roots=[document];for(let i=0;i<roots.length;i++)for(const node of roots[i].querySelectorAll('*'))if(node.shadowRoot)roots.push(node.shadowRoot);
 const buttons=roots.flatMap(root=>[...root.querySelectorAll('button,[role=button],.bigPlay,.big-play-button,.playButton,.play-button,.vjs-big-play-button')]);
 const b=buttons.find(b=>!b.disabled&&b.getBoundingClientRect().width>0&&b.getBoundingClientRect().height>0&&(/^(play(?:\s+.*)?|lecture|écouter|watch now|start video)$/i.test((b.getAttribute('aria-label')||b.getAttribute('title')||b.textContent||'').trim())||(rumble&&b.matches('.bigPlay,.big-play-button,.playButton,.play-button,.vjs-big-play-button')&&!/pause/i.test(b.className+' '+b.getAttribute('aria-label')))));
 const canPlay=selected&&(selected.currentSrc||selected.src||selected.readyState);
 // Rumble's overlay may initialize its video source. Alternate its visible
 // Play control and the native media method, only before actual progress.
 if(b&&(!rumble||attempts%2===0||!canPlay)){commanded=true;attempts++;lastAttempt=performance.now();b.click();return;}
 if(canPlay){commanded=true;attempts++;lastAttempt=performance.now();if(rumble&&selected.muted){selected.muted=false;}originalPlay.call(selected).catch(()=>{});}
}
window.addEventListener('message',e=>{if(e.origin!==ROOT||e.source!==window.parent||e.data?.type!=='forge-suno-connect'||typeof e.data.token!=='string'||e.data.token.length>100)return;token=e.data.token;if(Number.isInteger(e.data.holdCommand)&&e.data.holdCommand!==lastHoldCommand){const wasHeld=held;lastHoldCommand=e.data.holdCommand;held=!!e.data.hold;discover();if(held){for(const m of tracked)if(!m.paused)m.pause();}else if(wasHeld&&!done){userPaused=false;if(selected)originalPlay.call(selected).catch(()=>{});else{attempts=0;commanded=false;}}}playOnce();sample(true);});
document.addEventListener('click',e=>{if(!e.isTrusted)return;const b=e.target.closest?.('button,[role=button]');if(!b)return;const name=(b.getAttribute('aria-label')||b.getAttribute('title')||b.textContent||'').trim();if(/^pause(?:\s|$)|^mettre en pause$/i.test(name)){userPaused=true;}else if(/^play(?:\s|$)|^lecture$|^écouter$/i.test(name)){userPaused=false;}},true);
setInterval(()=>{if(token){playOnce();sample();}},200);
})();

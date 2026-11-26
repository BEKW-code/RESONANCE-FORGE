from playwright.sync_api import sync_playwright
from pathlib import Path
root=Path(__file__).resolve().parent; html=(root/'Resonance_Forge.html').read_text()
ids=['01234567-89ab-4cde-8fab-0123456789a'+str(i) for i in range(9)]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--autoplay-policy=no-user-gesture-required']);page=b.new_page(); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 # No external provider calls. Tests drive the real UI using controlled data.
 page.route('https://suno.com/**',lambda r:r.fulfill(status=200,body='<html>fixture</html>',content_type='text/html'))
 page.route('https://www.suno.com/**',lambda r:r.fulfill(status=200,body='<html>fixture</html>',content_type='text/html'))
 page.set_content(html,wait_until='domcontentloaded')
 page.evaluate('''()=>{window.resetFixture=()=>{idle();queue=[];history=[];favorites=[];votes=[];lastKey='';failedTracks.clear();aliases.clear();recent.clear();settings.repeat=true;settings.mode='fifo';settings.auto=false;};}''')
 for mode in ['fifo','fair','random']:
  page.evaluate('resetFixture()');page.evaluate('(m)=>{settings.mode=m;settings.auto=true;}',mode)
  page.evaluate('ids=>{addTracks(ids.map(id=>track("https://suno.com/song/"+id)),{mix:true});nextTrack()}',ids)
  seen=[]
  for i in range(27):
   cur=page.evaluate('current.key');assert not seen or cur!=seen[-1];seen.append(cur)
   assert page.evaluate('queue.length===8');assert page.locator('#queue .qitem').count()==9
   page.evaluate('''()=>{const a=active; a.confirmed=true;a.playing=true;a.lastTick=performance.now()-2100;a.knownLength=2;started=true;sunoTick(a);}''')
  assert len(set(seen))==9;assert page.evaluate('history.length===27');print(mode,': 27 distinct-adjacent transitions; all 9 tracks remain visible',flush=True)
 # All entry routes refuse a single consecutive repeat.
 page.evaluate('resetFixture()');page.evaluate('ids=>{addTracks([track("https://suno.com/song/"+ids[0])],{mix:false});nextTrack();advanceDeck("finished");}',ids)
 assert page.evaluate('current===null&&queue.length===1');page.locator('#next').click();assert page.evaluate('current===null')
 page.evaluate('playNow(queue[0].uid)');assert page.evaluate('current===null');assert page.locator('#queue .actions button').first.is_disabled()
 page.evaluate('settings.auto=true;favorites=[queue[0]];nextTrack()');assert page.evaluate('current===null');print('single track blocked on auto, Next, radio and manual Play',flush=True)
 page.evaluate('ids=>{addTracks([track("https://suno.com/song/"+ids[1])],{mix:false});nextTrack()}',ids);assert page.evaluate('current.url').endswith(ids[1]);page.evaluate('advanceDeck("finished")');assert page.evaluate('current.url').endswith(ids[0]);print('adding a different song resumes rotation',flush=True)
 # Previously resolved share alias is blocked by canonical ID, including radio.
 page.evaluate('resetFixture()');page.evaluate('''ids=>{lastKey='suno:'+ids[0]; const t=track('https://suno.com/s/alias');aliases.set(t.key,lastKey);queue=[t];favorites=[t];settings.auto=true;nextTrack();}''',ids);assert page.evaluate('current===null');print('canonical alias guard passed',flush=True)
 # Unknown duration: stop and remove iframe rather than allow indefinite repeat.
 page.evaluate('resetFixture()');page.evaluate('ids=>{addTracks(ids.slice(0,2).map(id=>track("https://suno.com/song/"+id)),{mix:false});nextTrack()}',ids)
 page.evaluate('active.loadedAt=performance.now()-16000;sunoTick(active)');assert page.evaluate('current.url').endswith(ids[1]);assert page.evaluate('queue.length===1&&failedTracks.size===1');print('unknown duration automatically skips and retains failed song',flush=True)
 page.evaluate('failedTracks.clear()')
 # Estimated clock cannot be extended by repeated iframe load.
 page.evaluate('active.knownLength=3;active.loadedAt=performance.now()-5000;sunoTick(active)');assert page.evaluate('current.url').endswith(ids[0]);print('known duration local deadline advances',flush=True)
 page.evaluate('''()=>{const a=active; a.confirmed=true;a.playing=false;a.consumed=1;a.lastTick=performance.now()-100000;a.knownLength=3;started=true;sunoTick(a);}''');assert page.evaluate('current.url').endswith(ids[0]);print('observed pause freezes local deadline',flush=True)
 # Old callbacks cannot advance new track.
 old=page.evaluate('serial');page.locator('#next').click();current=page.evaluate('current.key');page.evaluate('(old)=>advanceDeck("finished",old)',old);assert page.evaluate('current.key')==current;print('stale callback rejected',flush=True)
 # Mixed-provider transition uses local YouTube poll even without an ended callback.
 page.evaluate('resetFixture()');page.route('https://rumble.com/**',lambda r:r.fulfill(status=200,body='<html>Rumble fixture</html>',content_type='text/html'))
 page.evaluate("""ids=>{window.YT={Player:class{constructor(target,opts){this.opts=opts;this.time=0;this.state=1;this.playCalls=0;setTimeout(()=>opts.events.onReady({target:this}),0)}playVideo(){this.playCalls++}getPlayerState(){return this.state}getCurrentTime(){return this.time}getDuration(){return 5}destroy(){}}};addTracks([track('https://www.youtube.com/watch?v=abcdefghijk'),track('https://rumble.com/embed/vfixture/'),track('https://suno.com/song/'+ids[0])],{mix:false});nextTrack()}""",ids)
 page.wait_for_function("active?.type==='youtube'")
 page.evaluate("active.player.time=2;tick();active.player.time=5;active.player.state=0;tick()")
 assert page.evaluate("current.provider==='Rumble'&&active.provider==='Rumble'")
 assert page.evaluate("new URL(active.frame.src).searchParams.get('autoplay')==='2'")
 page.evaluate("observeState(active,{media:true,played:true,paused:false,time:1,duration:5});observeState(active,{media:true,played:true,paused:true,time:5,duration:5,ended:true})")
 assert page.evaluate("current.provider==='Suno'");print('YouTube poll -> Rumble -> Suno mixed transition passed (simulated provider events)',flush=True)
 # Unstarted Rumble and blocked YouTube cannot strand the queue; failures retained.
 page.evaluate('resetFixture()');page.evaluate("ids=>{addTracks([track('https://rumble.com/embed/vfixture/'),track('https://www.youtube.com/watch?v=abcdefghijk'),track('https://suno.com/song/'+ids[0])],{mix:false});nextTrack()}",ids)
 page.evaluate('active.mountedAt=performance.now()-31000;active.loadedAt=active.mountedAt;sunoTick(active)');page.wait_for_function("active?.type==='youtube'")
 page.evaluate('active.player.state=-1;selectedAt=performance.now()-36000;tick()');assert page.evaluate("current.provider==='Suno'&&failedTracks.size===2")
 page.evaluate('active.mountedAt=performance.now()-16000;active.loadedAt=active.mountedAt;sunoTick(active)');assert page.evaluate('current===null&&queue.length===3&&failedTracks.size===3');print('startup recovery continues; all-failed list stops without cycling, all links retained',flush=True)
 # Intentional pause must survive unknown-length observer and startup timeouts.
 page.evaluate('resetFixture()');page.evaluate('ids=>{addTracks(ids.slice(0,2).map(id=>track("https://suno.com/song/"+id)),{mix:false});nextTrack()}',ids)
 page.evaluate("observeState(active,{media:true,played:true,paused:true,time:2,duration:0});active.lastSeen=performance.now()-90000;active.mountedAt=performance.now()-90000;lastMotion=performance.now()-90000;tick()")
 assert page.evaluate("current.url.endsWith('"+ids[0]+"')&&phase==='paused'")
 page.evaluate('observeState(active,{media:true,played:true,paused:false,time:2.1,duration:5});observeState(active,{media:true,played:true,paused:true,time:5,duration:5,ended:true})');assert page.evaluate('current.url').endswith(ids[1]);print('observed unknown-duration pause survives expired watchdog; resume completes',flush=True)
 # Local hold owns the queue, even when no observer or end event is available.
 page.evaluate('resetFixture()');page.evaluate('ids=>{addTracks(ids.slice(0,2).map(id=>track("https://suno.com/song/"+id)),{mix:false});nextTrack()}',ids)
 page.locator('#hold').click();page.evaluate("active.loadedAt=performance.now()-90000;selectedAt=performance.now()-90000;tick();advanceDeck('finished');recover('test failure')");assert page.evaluate('current.url').endswith(ids[0]);assert page.locator('#hold').inner_text()=='▶ Release hold'
 page.evaluate('heldAt=performance.now()-90000');page.locator('#hold').click();assert page.evaluate('heldAt===null');page.evaluate("advanceDeck('finished')");assert page.evaluate('current.url').endswith(ids[1]);print('local hold freezes all automatic transitions, release restores progression',flush=True)
 # Cooldown resets are independent from the last-played and duplicate guards.
 page.evaluate('resetFixture()');page.evaluate('settings.cooldown=720')
 page.evaluate('''ids=>{const one=track('https://suno.com/song/'+ids[0]),two=track('https://suno.com/song/'+ids[1]);history=[{...one,when:Date.now(),outcome:'finished'},{...two,when:Date.now(),outcome:'finished'}];lastKey=one.key;aliases.set('alias-key',one.key);recent.set(one.key,Date.now());recent.set('alias-key',Date.now());recent.set(two.key,Date.now());renderLibrary();}''',ids)
 page.get_by_role('button',name='Reset cooldown for '+page.evaluate('title(history[0])'),exact=True).click();assert page.evaluate('cooldownAt(history[0])===0&&cooldownAt(history[1])>0&&recent.size===1')
 assert page.evaluate('addTracks([history[0]]).added===1&&addTracks([history[1]]).blocked===1&&lastKey===identity(history[0])')
 page.locator('#resetCooldowns').click();assert page.evaluate('recent.size===0&&history.length===2&&queue.length===1');assert page.evaluate('addTracks([history[1]]).added===1&&addTracks([history[0]]).blocked===1');print('individual alias cooldown and global reset preserve history and duplicate guards',flush=True)
 # Regression: false start then pause at zero cannot disable the Rumble watchdog.
 for cap in [False,True]:
  page.evaluate('resetFixture()');page.evaluate('(cap)=>settings.cap=cap',cap)
  page.evaluate("ids=>{addTracks([track('https://rumble.com/embed/vfixture/'),track('https://suno.com/song/'+ids[0])],{mix:false});nextTrack()}",ids)
  page.evaluate("observeState(active,{media:true,played:true,paused:false,time:0,duration:220});observeState(active,{media:true,played:true,paused:true,time:0,duration:220})")
  assert page.evaluate("!started&&phase==='loading'")
  page.evaluate('active.mountedAt=performance.now()-31000;sunoTick(active)');assert page.evaluate("current.provider==='Suno'&&failedTracks.size===1")
 print('Rumble false start at zero with known duration skips, cap on/off',flush=True)
 # Real progress followed by pause must never be treated as a failed start.
 page.evaluate('resetFixture()');page.evaluate("ids=>{addTracks([track('https://rumble.com/embed/vfixture/'),track('https://suno.com/song/'+ids[0])],{mix:false});nextTrack()}",ids)
 page.evaluate("observeState(active,{media:true,played:true,paused:false,time:2,duration:220});observeState(active,{media:true,played:true,paused:true,time:2,duration:220});active.mountedAt=performance.now()-90000;active.lastSeen=performance.now()-90000;selectedAt=performance.now()-90000;tick()")
 assert page.evaluate("current.provider==='Rumble'&&phase==='paused'&&started")
 page.evaluate("observeState(active,{media:true,played:true,paused:false,time:3,duration:5});observeState(active,{media:true,played:true,paused:true,time:5,duration:5,ended:true})");assert page.evaluate("current.provider==='Suno'")
 print('Rumble genuine pause retained, resume and completion advance',flush=True)
 # Explicit deck hold exempts even never-started Rumble.
 page.evaluate('resetFixture()');page.evaluate("ids=>{addTracks([track('https://rumble.com/embed/vfixture/'),track('https://suno.com/song/'+ids[0])],{mix:false});nextTrack()}",ids)
 page.locator('#hold').click();page.evaluate('active.mountedAt=performance.now()-90000;tick()');assert page.evaluate("current.provider==='Rumble'&&heldAt!==null")
 print('Rumble explicit hold is respected',flush=True)
 assert not errors,errors;b.close()

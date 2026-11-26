from playwright.sync_api import sync_playwright
from pathlib import Path
import base64, wave, io
root=Path(__file__).resolve().parent
html=(root/'Resonance_Forge.html').read_text()
observer=(root/'suno-observer'/'observe.js').read_text()
audio=io.BytesIO()
with wave.open(audio,'wb') as w:
 w.setnchannels(1);w.setsampwidth(2);w.setframerate(8000);w.writeframes(b'\x01\x00'*16000)
data=base64.b64encode(audio.getvalue()).decode()
fixture=f'''<!doctype html><html><head><script>{observer}</script></head><body><audio id="audio" src="data:audio/wav;base64,{data}" loop></audio><button id="play" aria-label="Play" onclick="document.getElementById('audio').play()">Play</button></body></html>'''
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--autoplay-policy=no-user-gesture-required']); page=b.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.route('http://127.0.0.1:8787/**',lambda r:r.fulfill(status=200,body=html if '/api/' not in r.request.url else '{}',content_type='text/html' if '/api/' not in r.request.url else 'application/json'))
 page.route('https://rumble.com/**',lambda r:r.fulfill(status=200,body=fixture,content_type='text/html'))
 page.route('https://suno.com/**',lambda r:r.fulfill(status=200,body=fixture,content_type='text/html'))
 page.goto('http://127.0.0.1:8787/',wait_until='domcontentloaded')
 page.evaluate("()=>{settings.mode='fifo';settings.repeat=true;addTracks([track('https://rumble.com/embed/vfirst/'),track('https://suno.com/song/01234567-89ab-4cde-8fab-0123456789ab')],{mix:false});nextTrack()}")
 page.wait_for_function("active?.confirmed && started",timeout=10000)
 page.wait_for_function("current?.provider==='Suno'",timeout=8000)
 page.wait_for_function("active?.confirmed && started",timeout=8000)
 page.wait_for_function("current?.provider==='Rumble'",timeout=8000)
 assert page.evaluate('history.length===2');assert not errors,errors
 print('Cross-origin fixture with real audio: Rumble autoplay, loop suppression, automatic Suno transition, Suno autoplay and return to Rumble passed. Observer script injected in fixture; extension installation and live provider pages not tested.')
 b.close()

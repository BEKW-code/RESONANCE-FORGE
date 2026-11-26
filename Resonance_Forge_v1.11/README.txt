RESONANCE FORGE v1.11 — ZOÉ × KETH

Close the old launcher AND its dedicated browser windows, extract the entire ZIP, run Launch Forge.cmd (Node.js 22+). The existing browser profile and saved playlists are retained. No media extraction or downloading. The Rumble and Suno URL resolvers are unchanged.

V1.11 APPEARANCE UPDATE
Choose a theme in the header: Zoé × Keth (original default), Nature, Cute Kitty, Cyberpunk or Matrix. Your choice is saved locally, independently of playlists and playback. Switch during playback without resetting the player. Suno and YouTube are the recommended sources; Rumble is no longer advertised in the paste box but legacy support remains experimental. Playback engine, launcher, observer and resolvers are unchanged from v1.10; playback diagnostics therefore still report engine v1.10.

V1.10 RUMBLE STARTUP REPAIR (historical, not certified)
A Rumble player reporting play at zero time is not evidence of actual playback. The local deck requires progress beyond 0.10 seconds or explicit user pause; a 30-second startup deadline skips failed starts even with metadata or the six-minute cap. The observer alternates bounded visible Play control and native play requests until progress. Genuine pause and Hold Queue remain exempt. Live Rumble playback not verified.

PAUSE / COOLDOWN UPDATE
A confirmed pause is exempt from the unknown-duration, startup and stall watchdogs. Use the player's built-in Pause normally. If the provider does not report playback state, click Hold queue to suspend every automatic transition, even with no provider connection. Hold also requests actual media pause when the player can be controlled, but cannot guarantee it in a disconnected frame: use the player's own Pause in that case. Release hold resumes the local clock and requests media resume where supported. Next and Stop remain available. No separate timer or Repeat One.
In History, Reset cooldown clears that track's resubmission timestamps, including known resolved aliases. Reset all cooldowns clears all resubmission timestamps without deleting history, playlists or queue entries. Neither bypasses the no-consecutive-repeat or duplicate queue guards. The existing global cooldown setting can still be set to Queue duplicates only to disable cooldown permanently.
Rumble autoplay now uses autoplay=2 and opts=enablesnd (community-reported embed parameters), tries the actual media element when available, and uses bounded fallback attempts if an observer reports but playback does not begin. Live autoplay is not certified; auto-skip remains intact.

CONTINUOUS PLAYBACK
The deck independently polls YouTube's player state, elapsed time and duration, in addition to its normal events. A lost end event, a completed duration, or an observed restart advances through the deck's own Next action. Rumble is now supported by the local playback observer alongside Suno; it requests playback at startup, with bounded attempts before playback is observed. The existing Rumble browser-control bridge is a fallback if the observer is unavailable. The launcher already enables browser autoplay in its dedicated profile. Provider restrictions can still prevent playback.

If a player fails to start, fails to resolve, loses its observable clock without duration, or stalls, the deck moves to another eligible track instead of waiting indefinitely. Startup has bounded deadlines (typically 15–35 seconds depending on provider and information available); an observed playing state with no progress is subject to a stall check. A genuinely paused track is left paused. Failed links remain in the queue, marked AUTO-SKIPPED, and are excluded from automatic selection for the current session. A different eligible song can be selected manually to retry an unavailable link. Reloading or replacing/clearing the session resets this failure list. When no eligible different track remains, playback stops rather than repeating or entering an endless failure cycle.

No consecutive repeat: all selection paths use the canonical last-track identity, including aliases. No Repeat One. Loop Queue retains the full list during playback, for any number of distinct tracks within queue capacity. The optional six-minute cap remains; there is no separate timer UI. Suno's known-duration fallback estimates playback from initial load and cannot accurately account for unobservable pauses or blocked starts. The provider's actual playback and any internal loop are not universally controllable.

VERIFICATION
node test.mjs: resolver fixtures, public metadata parsing.
python test-deck.py: Chromium simulated provider tests, 81 loop transitions, manual/radio/alias/singleton guards, local deadlines, stale callbacks, mixed YouTube-Rumble-Suno transitions and failure recovery, unknown-length paused state, local hold/release, individual and global cooldown resets.
python test-observer.py: cross-origin fixture test included for environments that permit navigation; blocked by browser policy here and NOT passed. Actual provider playback/autoplay remains unverified in this environment. Hosted worker is updated but not deployed; the hosted page cannot load the local observer.

Inspired by Zoé's Suno DJ. Neither repository modified.

V1.11 verification: existing 81 queue transitions and resolver regressions passed; all five palettes, queue preservation, stream view, mobile width, and preference saving/restoration with a storage fixture passed. Main playback JS and all launcher/bridge/observer/resolver files are byte-identical to v1.10. No new live provider testing.

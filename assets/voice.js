/*
 * Kachow live voice (Gemini Live) — developer spike.
 *
 * The browser talks to Gemini Live directly over a WebSocket with a short-lived token minted by api/live-token.php
 * (the API key never reaches the page). Tool calls the model makes are forwarded to api/live-tool.php (our own tool
 * registry, allow-listed), and the answer goes back to the model; cards go to the app's panel. What was said is saved
 * into the session's conversation, and events/latencies go to the voice log (api/live-log.php).
 *
 * Wire format (BidiGenerateContent): first message {setup}, then {realtimeInput:{audio|text}}, {toolResponse}; server
 * sends {setupComplete}, {serverContent}, {toolCall}, {toolCallCancellation}, {goAway}, {sessionResumptionUpdate}.
 * Audio in: PCM16 mono 16 kHz. Audio out: PCM16 mono 24 kHz.
 */
(function () {
    'use strict';

    var IN_RATE = 16000;
    var EARCON_AFTER_MS = 800;          // a tool call this slow gets a soft sound, so there is no dead air
    // Speaker + "interrupt": the mic stays gated while the assistant talks, but a clearly louder voice (> BARGE_FACTOR x the echo level,
    // at least BARGE_MIN, for BARGE_FRAMES x 50 ms) cuts the assistant off. Off by default (a speaker can hear itself).
    var BARGE_MIN = 0.05, BARGE_FACTOR = 2.4, BARGE_FRAMES = 3, BARGE_DROP_MS = 2500;
    var MIC_TAIL_MS = 350;              // in speaker mode the mic stays closed this long after the assistant stops (room echo)

    // Two processors in one module: the microphone (any rate -> 16 kHz PCM16) and the speaker (24 kHz PCM16 queue ->
    // the context's rate, resampled continuously with a small pre-buffer, so playback is gapless and a flush is instant).
    var WORKLET_SRC = [
        'class KachowCap extends AudioWorkletProcessor {',
        '  constructor() { super(); this.ratio = sampleRate / ' + IN_RATE + '; this.t = 0; this.sum = 0; this.n = 0; this.out = new Int16Array(800); this.k = 0; }',
        '  process(inputs) {',
        '    var x = inputs[0] && inputs[0][0]; if (!x) return true;',
        '    for (var i = 0; i < x.length; i++) {',
        '      this.sum += x[i]; this.n++; this.t += 1;',
        '      if (this.t >= this.ratio) {',
        '        this.t -= this.ratio; var v = this.sum / this.n; this.sum = 0; this.n = 0;',
        '        v = Math.max(-1, Math.min(1, v)); this.out[this.k++] = v < 0 ? v * 32768 : v * 32767;',
        '        if (this.k === this.out.length) { this.port.postMessage({ pcm: this.out.buffer }, [this.out.buffer]); this.out = new Int16Array(800); this.k = 0; }',
        '      }',
        '    }',
        '    return true;',
        '  }',
        '}',
        'registerProcessor("kachow-cap", KachowCap);',
        'class KachowPlay extends AudioWorkletProcessor {',
        '  constructor() {',
        '    super(); this.q = []; this.cur = null; this.pos = 0; this.rate = 24000; this.playing = false; this.blocks = 0;',
        '    this.port.onmessage = (e) => {',
        '      var m = e.data;',
        '      if (m.flush) { this.q = []; this.cur = null; this.pos = 0; this.setPlaying(false); this.report(true); return; }',
        '      if (m.pcm) { this.rate = m.rate || this.rate; this.q.push(new Int16Array(m.pcm)); }',
        '    };',
        '  }',
        '  queued() { var n = this.cur ? this.cur.length - this.pos : 0; for (var i = 0; i < this.q.length; i++) n += this.q[i].length; return n; }',
        '  setPlaying(p) { if (p !== this.playing) { this.playing = p; this.port.postMessage({ state: p ? "playing" : "drained" }); } }',
        '  report(force) { this.blocks++; if (force || this.blocks % 12 === 0) this.port.postMessage({ queuedMs: Math.round(this.queued() / this.rate * 1000) }); }',
        '  process(inputs, outputs) {',
        '    var out = outputs[0][0]; if (!out) return true;',
        '    if (!this.playing) {',
        '      // start only once ~120 ms is queued: absorbs network jitter at the start of a sentence',
        '      if (this.queued() >= this.rate * 0.12) this.setPlaying(true); else { out.fill(0); this.report(false); return true; }',
        '    }',
        '    var step = this.rate / sampleRate;',
        '    for (var i = 0; i < out.length; i++) {',
        '      if (!this.cur) { this.cur = this.q.shift() || null; this.pos = 0; if (!this.cur) { out.fill(0, i); this.setPlaying(false); break; } }',
        '      var idx = Math.floor(this.pos), fr = this.pos - idx, a = this.cur[idx], b;',
        '      if (idx + 1 < this.cur.length) b = this.cur[idx + 1]; else b = this.q.length ? this.q[0][0] : a;',
        '      out[i] = (a + (b - a) * fr) / 32768;',
        '      this.pos += step;',
        '      while (this.cur && this.pos >= this.cur.length) { this.pos -= this.cur.length; this.cur = this.q.shift() || null; if (!this.cur) { this.pos = 0; } }',
        '    }',
        '    this.report(false);',
        '    return true;',
        '  }',
        '}',
        'registerProcessor("kachow-play", KachowPlay);'
    ].join('\n');

    // iOS Safari: the page's audio session must allow capture while a voice session runs ('play-and-record'); a leftover 'playback' type
    // (the workout timer sets it so its beeps are heard on silent) makes getUserMedia fail with "AudioSession category is not compatible".
    function useCaptureSession() { try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) { /* unsupported */ } }
    function releaseCaptureSession() { try { if (navigator.audioSession && navigator.audioSession.type === 'play-and-record') navigator.audioSession.type = 'auto'; } catch (e) { /* unsupported */ } }

    var S = null;   // the live session state, null when no session

    function b64FromBytes(bytes) {
        var s = '', CH = 0x8000;
        for (var i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
        return btoa(s);
    }
    function bytesFromB64(b64) {
        var bin = atob(b64), n = bin.length, out = new Uint8Array(n);
        for (var i = 0; i < n; i++) out[i] = bin.charCodeAt(i);
        return out;
    }
    function post(url, body, signal) {
        return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body), signal: signal })
            .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j }; }); });
    }

    var LOW_SECONDS = 120;          // the countdown appears when this little of today's voice time is left
    var MIC_KEEP_MS = 15000;        // a session restarting itself (a language switch) hands its microphone on within this
    var keptStream = null, keptTimer = null, keptAt = 0, keptEnded = '';
    // "Mic ready" (a setting of this device, on by default): after a session the microphone stays open, silenced, for as long as the app is open, so the phone does not
    // ask for permission again on every start (it asks once per app launch, and the phone's mic indicator stays lit meanwhile). Off: released as soon as the session ends.
    function micReadyOn() { try { return localStorage.getItem('kachow.voice.micready') !== '0'; } catch (e) { return true; } }

    // ---------- the dock (state, live lines, mute / end, type-to-test) ----------
    function buildDock() {
        var d = document.createElement('div');
        d.id = 'voiceDock';
        d.className = 'voice-dock';
        d.innerHTML =
            '<div class="vd-time" hidden></div>' +
            '<div class="vd-stage">' +
            '<span class="vd-orb" data-state="connecting"></span>' +
            '<div class="vd-status">Connecting…</div>' +
            '<div class="vd-line vd-ai"></div>' +
            '<div class="vd-acts"></div>' +
            '<div class="vd-line vd-you"></div>' +
            '</div>' +
            '<div class="vd-row">' +
            '<button type="button" class="vd-btn vd-stop" hidden>Stop talking</button>' +
            '<button type="button" class="vd-lang" aria-label="Language" title="Voice language — tap to switch"><span data-l="en">EN</span><span data-l="da">DA</span></button>' +
            '<button type="button" class="vd-btn vd-int" aria-pressed="false" hidden title="On a speaker: speaking clearly over the assistant interrupts it (it can misfire if the volume is high). Off by default.">Interrupt: off</button>' +
            '<button type="button" class="vd-btn vd-mic" aria-pressed="true" title="On: after a conversation the microphone stays ready while the app is open, so your phone does not ask for permission again (its microphone indicator stays lit). Off: released as soon as the conversation ends.">Mic ready: on</button>' +
            '<button type="button" class="vd-btn vd-out" title="Speaker: the microphone stays closed while the assistant talks, so it cannot hear itself. Headphones: you can interrupt by speaking.">Speaker</button>' +
            '<button type="button" class="vd-btn vd-mute" aria-pressed="false">Mute</button>' +
            '<button type="button" class="vd-btn vd-end">End</button>' +
            '</div>' +
            '<form class="vd-type" hidden><input type="text" placeholder="Type to the voice assistant (testing)…" autocomplete="off"><button type="submit" class="vd-btn">Send</button></form>' +
            '<div class="vd-error" hidden></div>';
        var composer = document.getElementById('composer');
        if (composer && composer.parentNode) composer.parentNode.insertBefore(d, composer); else document.body.appendChild(d);
        try { if (localStorage.getItem('kachow.voice.typebox') === '1') d.querySelector('.vd-type').hidden = false; } catch (e) { /* ignore */ }
        return d;
    }

    function ui() { return S && S.dock; }
    function setState(state, text) {
        if (!S) return;
        S.state = state;
        var d = S.dock;
        d.querySelector('.vd-orb').setAttribute('data-state', state);
        d.querySelector('.vd-status').textContent = text || ({
            connecting: 'Connecting…', listening: 'Listening', thinking: 'Working on it…', speaking: 'Speaking', muted: 'Muted — tap Unmute to talk', ended: 'Ended'
        }[state] || state);
    }
    // What the tools just did, under the assistant's caption (the same lines that go under the saved reply).
    function renderActs() {
        if (!S) return;
        var el = S.dock.querySelector('.vd-acts');
        el.textContent = S.stageActs.slice(-3).map(function (x) { return '↳ ' + x; }).join('\n');
    }
    function showError(msg) {
        if (!S) return;
        var e = S.dock.querySelector('.vd-error');
        e.textContent = msg; e.hidden = !msg;
    }
    function tickClock() {
        if (!S) return;
        var left = Math.max(0, S.remaining - Math.round((Date.now() - S.startedAt) / 1000));
        // Only shown when it is nearly used up; a line of its own above the buttons, so a phone's narrow row can't hide it.
        var t = S.dock.querySelector('.vd-time');
        t.hidden = left > LOW_SECONDS;
        t.classList.toggle('vd-time-urgent', left <= 30);
        t.textContent = Math.floor(left / 60) + ':' + ('0' + (left % 60)).slice(-2) + ' of voice time left today';
        return left;
    }

    // ---------- logging to the server ----------
    function logEvent(kind, extra) {
        if (!S) return;
        var e = { kind: kind };
        if (extra) for (var k in extra) e[k] = extra[k];
        S.events.push(e);
        scheduleFlush();
    }
    function scheduleFlush() {
        if (!S || S.flushTimer) return;
        S.flushTimer = setTimeout(function () { S && (S.flushTimer = null); flush(false); }, 1500);
    }
    function flush(beacon) {
        if (!S) return;
        var payload = { session_id: S.sessionId, events: S.events.splice(0), transcript: S.transcript.splice(0) };
        if (!payload.events.length && !payload.transcript.length) return;
        if (beacon && navigator.sendBeacon) {
            navigator.sendBeacon(S.api.log, new Blob([JSON.stringify(payload)], { type: 'application/json' }));
        } else {
            post(S.api.log, payload).catch(function () { /* the log is best-effort */ });
        }
    }

    // ---------- audio out ----------
    // Chunks go to the playback worklet (gapless, resampled continuously); the worklet says when it starts and drains.
    function playPcm(b64, rate) {
        if (!S || !S.play) return;
        if (Date.now() < S.dropAudioUntil) return;   // we cut in: what the assistant was still sending is not played (until the server says "interrupted")
        var bytes = bytesFromB64(b64);
        if (bytes.length < 2) return;
        var ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + (bytes.length & ~1));
        S.play.port.postMessage({ pcm: ab, rate: rate || 24000 }, [ab]);
        S.speaking = true;                      // gates the microphone straight away (speaker mode)
        S.lastAudioAt = Date.now();
        S.lastActivity = Date.now();
        refreshState();
    }
    function flushPlayback() {
        if (!S) return;
        if (S.play) S.play.port.postMessage({ flush: true });
        S.speaking = false;
        S.queuedMs = 0;
        S.micHoldUntil = Date.now() + 120;
        refreshState();
    }
    function onPlayMessage(m) {
        if (!S) return;
        if (m.queuedMs !== undefined) S.queuedMs = m.queuedMs;
        if (m.state === 'playing') { S.speaking = true; refreshState(); }
        if (m.state === 'drained') {
            // chunks may still be on their way: only call it silence when nothing is queued
            S.speaking = false;
            S.micHoldUntil = Date.now() + MIC_TAIL_MS;
            S.lastActivity = Date.now();
            refreshState();
        }
    }
    function micOpen() {
        if (!S || S.muted || !S.ready) return false;
        // half-duplex: no echo. Audio that arrived a moment ago counts as still speaking (a network gap mid-sentence must not open the mic)
        if (S.outMode === 'speaker' && (S.speaking || Date.now() < S.micHoldUntil || Date.now() - S.lastAudioAt < 700)) return false;
        return true;
    }
    function refreshState() {
        if (!S || S.state === 'connecting' || S.state === 'ended') return;
        var stop = S.dock.querySelector('.vd-stop');
        if (stop) stop.hidden = !S.speaking;
        if (S.muted) return setState('muted');
        if (S.speaking) return setState('speaking');
        if (Object.keys(S.pending).length) return setState('thinking');
        setState('listening');
    }

    // soft "working on it" sound while a slow call is outstanding
    function earconStart() {
        if (!S || !S.ctx || S.earcon) return;
        var o = S.ctx.createOscillator(), g = S.ctx.createGain();
        o.type = 'sine'; o.frequency.value = 392;
        g.gain.value = 0;
        o.connect(g); g.connect(S.ctx.destination); o.start();
        var t = S.ctx.currentTime;
        var iv = setInterval(function () {
            if (!S || !S.ctx) return;
            var now = S.ctx.currentTime;
            g.gain.cancelScheduledValues(now);
            g.gain.setValueAtTime(0, now);
            g.gain.linearRampToValueAtTime(0.04, now + 0.08);
            g.gain.linearRampToValueAtTime(0, now + 0.4);
        }, 1400);
        S.earcon = { o: o, g: g, iv: iv };
    }
    function earconStop() {
        if (!S || !S.earcon) return;
        clearInterval(S.earcon.iv);
        try { S.earcon.o.stop(); } catch (e) { /* ignore */ }
        S.earcon = null;
    }
    function updateEarcon() {
        if (!S) return;
        var slow = false, now = Date.now();
        Object.keys(S.pending).forEach(function (id) { if (now - S.pending[id].started >= EARCON_AFTER_MS) slow = true; });
        if (slow && !S.speaking) earconStart(); else earconStop();
    }

    // ---------- the Live connection ----------
    function send(obj) {
        if (S && S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(obj));
    }

    function onMessage(msg) {
        if (!S) return;
        if (msg.setupComplete !== undefined) {
            S.ready = true;
            logEvent('setup_complete', { ms: Date.now() - S.startedAt });
            setState('listening');
            startMic();
            greet();
            return;
        }
        if (msg.serverContent) handleContent(msg.serverContent);
        if (msg.toolCall) handleToolCalls(msg.toolCall.functionCalls || []);
        if (msg.toolCallCancellation) handleCancel(msg.toolCallCancellation.ids || []);
        if (msg.sessionResumptionUpdate && msg.sessionResumptionUpdate.newHandle) S.resumeHandle = msg.sessionResumptionUpdate.newHandle;
        if (msg.usageMetadata) S.usage = msg.usageMetadata;
        if (msg.goAway) {
            logEvent('goaway', { detail: msg.goAway });
            showError('Google is ending this connection soon — tap the mic to start again.');
            finish('goaway');
        }
        if (msg.error) {
            logEvent('client_error', { detail: { message: JSON.stringify(msg.error).slice(0, 400) } });
            showError('Voice error: ' + JSON.stringify(msg.error).slice(0, 200));
        }
    }

    function handleContent(sc) {
        if (sc.interrupted) {
            S.dropAudioUntil = 0;
            S.turns = (S.turns || 0) + 1;
            flushPlayback();
            logEvent('interrupted');
            // What the assistant had said so far stays in this turn's text, marked as cut off. It is NOT saved on its own:
            // the transcription of what interrupted it often arrives later, and the saved order must stay you → assistant.
            if (S.modelBuf.trim() && !/…\s*$/.test(S.modelBuf)) S.modelBuf = S.modelBuf.replace(/\s+$/, '') + ' … ';
        }
        if (sc.inputTranscription && sc.inputTranscription.text) {
            S.userBuf += sc.inputTranscription.text;
            S.lastUserAt = Date.now();
            S.lastActivity = Date.now();
            S.firstAudioPending = true;
            if (S.stageActs.length) { S.stageActs = []; renderActs(); }          // a new request: the last action lines are old news
            S.dock.querySelector('.vd-you').textContent = S.userBuf.trim();
        }
        if (sc.outputTranscription && sc.outputTranscription.text) {
            S.modelBuf += sc.outputTranscription.text;
            S.dock.querySelector('.vd-ai').textContent = S.modelBuf.trim();
        }
        if (sc.modelTurn && sc.modelTurn.parts) {
            sc.modelTurn.parts.forEach(function (p) {
                if (p.inlineData && p.inlineData.data) {
                    var m = /rate=(\d+)/.exec(p.inlineData.mimeType || '');
                    if (S.firstAudioPending && S.lastUserAt && S.firstAudios < 5) {
                        S.firstAudios++;
                        logEvent('first_audio', { ms: Date.now() - S.lastUserAt });
                    }
                    S.firstAudioPending = false;
                    updateEarcon();
                    playPcm(p.inlineData.data, m ? parseInt(m[1], 10) : 24000);
                }
            });
        }
        if (sc.turnComplete) endTurn();
    }

    // A finished turn: put what was said in the chat and queue it for the conversation.
    function endTurn() {
        S.turns = (S.turns || 0) + 1;     // the server's spoken-confirmation gate counts turns
        var u = S.userBuf.trim(), a = S.modelBuf.trim();
        S.userBuf = ''; S.modelBuf = '';
        if (u) { S.transcript.push({ role: 'user', text: u }); S.recent.push({ role: 'user', text: u }); S.hooks.addMessage && S.hooks.addMessage(u, 'user'); if (isStopPhrase(u)) beginClosing('words'); }
        // What the tools actually did (from the calls themselves, not the model's words) goes under the reply.
        if (S.actions.length) { a = (a ? a + '\n\n' : '') + S.actions.map(function (x) { return '↳ ' + x; }).join('\n'); S.actions = []; }
        if (a) { S.transcript.push({ role: 'assistant', text: a }); S.recent.push({ role: 'assistant', text: a }); S.hooks.addMessage && S.hooks.addMessage(a, 'assistant'); }
        if (u || a) scheduleFlush();
        // the captions stay on the stage until the next words replace them
    }

    // ---------- ending the conversation (stop words: "farvel", "stop tale", "goodbye" …) ----------
    // Two ways in: the model calls end_conversation after a short goodbye (it judges what the user meant), and a plain match of what the
    // user said against their stop-word list (a short utterance that is, starts or ends with one). Either way the goodbye is allowed to
    // finish playing, then the session closes (see tick).
    function normWords(t) {
        return String(t || '').toLowerCase().replace(/[.,!?;:"“”'’()\-]+/g, ' ').replace(/\s+/g, ' ').trim();
    }
    function isStopPhrase(text) {
        var u = normWords(text);
        if (!u || !S || !S.stopWords) return false;
        var n = u.split(' ').length;
        return S.stopWords.some(function (w) {
            // the stop phrase, plus at most two other words ("ok, farvel", "goodbye for now") — never inside a real request
            if (n - w.split(' ').length > 2) return false;
            return u === w || u.indexOf(w + ' ') === 0 || u.slice(-(w.length + 1)) === ' ' + w;
        });
    }
    function beginClosing(why) {
        if (!S || S.closing) return;
        S.closing = why;
        S.closingAt = Date.now();
        S.lastActivity = Date.now();
        logEvent('stop_word', { detail: { why: why } });
        setState('listening', 'Saying goodbye…');
    }

    function handleToolCalls(calls) {
        calls.forEach(function (c) {
            if (c.name === 'end_conversation') {         // handled here, not on the server
                send({ toolResponse: { functionResponses: [{ id: c.id, name: c.name, response: { ok: true, note: 'The session ends after your goodbye. Say nothing more.' } }] } });
                beginClosing('tool');
                return;
            }
            var id = c.id, name = c.name, slow = S.slowTools.indexOf(name) >= 0;
            var ac = new AbortController();
            S.pending[id] = { name: name, started: Date.now(), abort: ac, slow: slow };
            S.lastActivity = Date.now();
            refreshState();
            setTimeout(updateEarcon, EARCON_AFTER_MS + 20);
            post(S.api.tool, { session_id: S.sessionId, name: name, args: c.args || {}, turn: S.turns || 0 }, ac.signal).then(function (r) {
                if (!S || !S.pending[id]) return;               // cancelled (barge-in) or the session is over
                delete S.pending[id];
                var b = r.body || {};
                var result = b.result && typeof b.result === 'object' && !Array.isArray(b.result) ? b.result : { output: b.result || b.error || 'No result.' };
                if (r.status >= 400 && !b.result) result = { error: b.error || 'The tool failed.' };
                if (b.summary) { S.actions.push(b.summary); S.stageActs.push(b.summary); renderActs(); }   // shown under the reply: what was actually done
                if (b.card && S.hooks.presentCard) S.hooks.presentCard(b.card, 'open');
                var fr = { id: id, name: name, response: result };
                if (slow) fr.scheduling = 'WHEN_IDLE';
                send({ toolResponse: { functionResponses: [fr] } });
                S.lastActivity = Date.now();
                updateEarcon(); refreshState();
            }).catch(function (e) {
                if (!S || !S.pending[id]) return;
                delete S.pending[id];
                if (e && e.name === 'AbortError') return;
                logEvent('client_error', { name: name, detail: { message: 'tool request failed: ' + (e && e.message) } });
                send({ toolResponse: { functionResponses: [{ id: id, name: name, response: { error: 'The tool could not be reached.' } }] } });
                updateEarcon(); refreshState();
            });
        });
    }

    function handleCancel(ids) {
        ids.forEach(function (id) {
            var p = S.pending[id];
            if (!p) return;
            delete S.pending[id];
            try { p.abort.abort(); } catch (e) { /* ignore */ }
            logEvent('cancelled', { name: p.name });
        });
        updateEarcon(); refreshState();
    }

    // ---------- the microphone ----------
    // Phones (iOS especially) ask for the microphone on every getUserMedia, so after a session the stream is kept
    // (silenced) and handed to the next one — while the app is open ("Mic ready", the default), else for a few seconds only (a restart).
    function getMic() {
        if (keptTimer) { clearTimeout(keptTimer); keptTimer = null; }
        if (keptStream && keptStream.getAudioTracks().some(function (t) { return t.readyState === 'live'; })) {
            var st = keptStream; keptStream = null;
            st.getAudioTracks().forEach(function (t) { t.enabled = true; });
            return Promise.resolve(st);
        }
        if (keptStream) logEvent('client_error', { detail: { message: 'microphone asked again: the kept one was ' + (keptEnded || 'no longer live') } });   // what the phone did to it, for the log
        keptStream = null;
        return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    }
    function releaseMic() {
        if (keptTimer) { clearTimeout(keptTimer); keptTimer = null; }
        if (keptStream) { try { keptStream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ignore */ } keptStream = null; if (!S) releaseCaptureSession(); }
    }
    function keepMic(stream, restarting) {
        if (!stream) return;
        releaseMic();
        if (!restarting && !micReadyOn()) { try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ignore */ } return; }
        stream.getAudioTracks().forEach(function (t) { t.enabled = false; });
        keptStream = stream; keptAt = Date.now(); keptEnded = '';
        stream.getAudioTracks().forEach(function (t) { t.addEventListener('ended', function () { if (keptStream === stream) keptEnded = 'ended by the phone after ' + Math.round((Date.now() - keptAt) / 1000) + ' s (' + document.visibilityState + ')'; }); });
        if (restarting || !micReadyOn()) keptTimer = setTimeout(releaseMic, MIC_KEEP_MS);   // otherwise kept until the app closes (pagehide)
    }
    window.addEventListener('pagehide', releaseMic);

    // Speaker mode with "interrupt" on: the assistant is talking and the mic is gated, but a voice clearly louder than the echo cuts in.
    // The last few gated frames are kept and sent first, so the start of what you said is not lost.
    function rmsOf(buf) {
        var a = new Int16Array(buf), sum = 0;
        for (var i = 0; i < a.length; i++) sum += a[i] * a[i];
        return Math.sqrt(sum / a.length) / 32768;
    }
    function bargeCheck(buf) {
        if (!S || !S.interrupt || S.muted || !S.ready || S.outMode !== 'speaker') return;
        if (!(S.speaking || Date.now() - S.lastAudioAt < 700)) return;
        var r = rmsOf(buf), gate = Math.max(BARGE_MIN, BARGE_FACTOR * S.echoRms);
        S.gated.push(buf);
        if (S.gated.length > BARGE_FRAMES + 3) S.gated.shift();
        if (r > gate) S.loud++;
        else { S.loud = 0; S.echoRms = S.echoRms * 0.97 + r * 0.03; }   // learns how loud the assistant's own echo is
        if (S.loud < BARGE_FRAMES) return;
        var frames = S.gated;
        S.loud = 0; S.gated = [];
        S.dropAudioUntil = Date.now() + BARGE_DROP_MS;
        flushPlayback();
        S.micHoldUntil = 0; S.lastAudioAt = 0;     // the mic is open again right now
        logEvent('barge_in', { detail: { rms: Math.round(r * 1000) / 1000, gate: Math.round(gate * 1000) / 1000 } });
        frames.forEach(function (f) { send({ realtimeInput: { audio: { data: b64FromBytes(new Uint8Array(f)), mimeType: 'audio/pcm;rate=' + IN_RATE } } }); });
    }

    function startMic() {
        getMic().then(function (stream) {
            if (!S) { keepMic(stream); return; }
            S.stream = stream;
            S.src = S.ctx.createMediaStreamSource(stream);
            S.node = new AudioWorkletNode(S.ctx, 'kachow-cap');
            S.node.port.onmessage = function (ev) {
                if (micOpen()) { S.loud = 0; S.gated = []; send({ realtimeInput: { audio: { data: b64FromBytes(new Uint8Array(ev.data.pcm)), mimeType: 'audio/pcm;rate=' + IN_RATE } } }); return; }
                bargeCheck(ev.data.pcm);
            };
            S.src.connect(S.node);       // not connected to the speakers: nothing to echo
        }).catch(function (e) {
            logEvent('client_error', { detail: { message: 'microphone: ' + (e && e.message) } });
            showError('Could not use the microphone: ' + (e && e.message ? e.message : e) + ' (you can still type below).');
        });
    }

    // ---------- start / stop ----------
    /**
     * opts.api = other server paths for { token, tool, log, language } (the kiosk has its own, house-only endpoint; language: null = no saved switch);
     * opts.kiosk = true marks the dock for the kiosk's look (the app's chat styling does not apply there).
     */
    function start(hooks, opts) {
        if (S) return Promise.resolve(false);
        hooks = hooks || {};
        opts = opts || {};
        var api = Object.assign({ token: '/api/live-token.php', tool: '/api/live-tool.php', log: '/api/live-log.php', language: '/api/live-language.php' }, opts.api || {});
        var dock = document.getElementById('voiceDock') || buildDock();
        document.body.classList.add('voice-on');       // the stage replaces the chat while talking
        dock.hidden = false;
        dock.classList.toggle('vd-kiosk', !!opts.kiosk);
        ['.vd-ai', '.vd-you', '.vd-acts'].forEach(function (q) { dock.querySelector(q).textContent = ''; });
        S = {
            hooks: hooks, api: api, dock: dock, state: 'connecting', ws: null, ctx: null, stream: null, node: null, src: null,
            play: null, queuedMs: 0, micHoldUntil: 0, lastAudioAt: 0, outMode: 'speaker', speaking: false, muted: false, ready: false, pending: {}, earcon: null,
            userBuf: '', actions: [], stageActs: [], modelBuf: '', events: [], transcript: [], flushTimer: null, startedAt: Date.now(), lastActivity: Date.now(),
            lastUserAt: 0, firstAudioPending: false, firstAudios: 0, slowTools: [], resumeHandle: null, usage: null, sessionId: '', remaining: 0, idle: 45, timer: null
        };
        setState('connecting');
        showError('');
        // The audio context must be created in this tap (browsers/iOS only allow audio after a gesture).
        useCaptureSession();
        var AC = window.AudioContext || window.webkitAudioContext;
        S.ctx = new AC();
        if (S.ctx.resume) S.ctx.resume();
        var toolMode = (window.localStorage && localStorage.getItem('kachow.voice.toolmode')) || 'auto';
        try { S.outMode = localStorage.getItem('kachow.voice.output') === 'headphones' ? 'headphones' : 'speaker'; } catch (e) { /* default */ }
        try { S.interrupt = localStorage.getItem('kachow.voice.interrupt') === '1'; } catch (e) { S.interrupt = false; }
        S.loud = 0; S.echoRms = 0.01; S.gated = []; S.dropAudioUntil = 0;
        setOutLabel();
        setMicLabel();
        S.opts = opts; S.carry = opts.carry || null; S.recent = [];

        return post(api.token, { tool_mode: toolMode, lang_hint: navigator.language || '', language: opts.language || undefined }).then(function (r) {
            if (!S) return false;
            var b = r.body || {};
            if (r.status >= 400 || !b.token) throw new Error(b.error || ('Could not start voice (HTTP ' + r.status + ').'));
            S.sessionId = b.session_id; S.remaining = b.remaining_seconds; S.idle = b.idle_seconds; S.slowTools = b.slow_tools || [];
            S.lang = b.language === 'da' ? 'da' : 'en';
            S.stopWords = (b.stop_words || []).map(normWords).filter(Boolean);
            setLangLabel();
            S.startedAt = Date.now();
            if (hooks.begin) hooks.begin(b.conversation_id);
            if (navigator.wakeLock && navigator.wakeLock.request) navigator.wakeLock.request('screen').then(function (w) { if (S) S.wake = w; else w.release(); }).catch(function () { /* optional */ });
            return loadWorklets().then(function () { return openSocket(b); });
        }).then(function () { return true; }).catch(function (e) {
            showError(e && e.message ? e.message : String(e));
            teardown(true);
            return false;
        });
    }

    // the speaker worklet is ready before the first chunk can arrive; the microphone worklet is added with the mic
    var workletUrl = null;
    function loadWorklets() {
        workletUrl = workletUrl || URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
        return S.ctx.audioWorklet.addModule(workletUrl).then(function () {
            if (!S) return;
            S.play = new AudioWorkletNode(S.ctx, 'kachow-play', { numberOfInputs: 0, outputChannelCount: [1] });
            S.play.port.onmessage = function (e) { onPlayMessage(e.data); };
            S.play.connect(S.ctx.destination);
        });
    }

    function openSocket(b) {
        return new Promise(function (resolve, reject) {
            var ws = new WebSocket(b.ws_url + '?access_token=' + encodeURIComponent(b.token));
            S.ws = ws;
            var opened = false;
            var timeout = setTimeout(function () { if (!S || !S.ready) { reject(new Error('Gemini Live did not answer the setup in 10 s.')); try { ws.close(); } catch (e) { /* ignore */ } } }, 10000);
            ws.onopen = function () { opened = true; ws.send(JSON.stringify({ setup: b.setup })); };
            ws.onmessage = function (ev) {
                var handle = function (text) {
                    var msg; try { msg = JSON.parse(text); } catch (e) { return; }
                    if (msg.setupComplete !== undefined) { clearTimeout(timeout); resolve(); }
                    onMessage(msg);
                };
                if (typeof ev.data === 'string') handle(ev.data);
                else if (ev.data && ev.data.text) ev.data.text().then(handle);
            };
            ws.onerror = function () { if (!opened) { clearTimeout(timeout); reject(new Error('Could not open the Gemini Live connection.')); } };
            ws.onclose = function (ev) {
                clearTimeout(timeout);
                if (!S) return;
                if (!S.ready) { reject(new Error('Gemini Live closed the connection (' + ev.code + (ev.reason ? ': ' + ev.reason : '') + ').')); return; }
                if (S.state !== 'ended') {
                    logEvent('client_error', { detail: { message: 'socket closed ' + ev.code + ' ' + (ev.reason || '') } });
                    showError('The connection closed (' + ev.code + (ev.reason ? ': ' + ev.reason : '') + '). Tap the mic to start again.');
                    finish('closed');
                }
            };
            S.timer = setInterval(tick, 1000);
        });
    }

    // once a second: the clock, the idle timeout, the daily limit. Idle counts silence since the last RECOGNISED speech
    // (or the assistant talking / a tool running) — never raw microphone level, so a noisy room cannot keep a session open.
    function tick() {
        if (!S) return;
        var left = tickClock();
        if (left <= 0) { logEvent('limit_close'); showError('Today\'s voice time is used up.'); return finish('limit'); }
        if (S.closing) {                                   // the goodbye is playing: close once it is done (or after 9 s at most)
            var since = Date.now() - S.closingAt;
            var working = Object.keys(S.pending).length > 0;   // a tool is still running: let it finish and be told
            var quiet = !working && !S.speaking && S.queuedMs <= 0 && Date.now() - S.lastAudioAt > 1200;
            if ((quiet && since > 1500) || since > (working ? 30000 : 9000)) return finish('stopword');
            return;
        }
        var busy = Object.keys(S.pending).length > 0 || S.speaking;
        if (!busy && Date.now() - S.lastActivity > S.idle * 1000) { logEvent('idle_close', { ms: Date.now() - S.startedAt }); return finish('idle'); }
    }

    function finish(why) {
        if (!S) return;
        logEvent('session_end', { ms: Date.now() - S.startedAt, detail: { why: why, usage: S.usage } });
        endTurn();
        setState('ended', why === 'idle' ? 'Stopped after silence — tap the mic to start again' : (why === 'limit' ? 'Daily limit reached' : (why === 'stopword' ? 'Goodbye 👋 — tap the mic to talk again' : 'Ended')));
        teardown(false);
    }

    function teardown(failed, restarting) {
        if (!S) return;
        var s = S;
        flush(true);
        if (s.timer) clearInterval(s.timer);
        earconStop();
        flushPlayback();
        Object.keys(s.pending).forEach(function (id) { try { s.pending[id].abort.abort(); } catch (e) { /* ignore */ } });
        s.pending = {};
        try { s.node && s.node.disconnect(); s.src && s.src.disconnect(); s.play && s.play.disconnect(); } catch (e) { /* ignore */ }
        keepMic(s.stream, restarting);
        try { s.ws && s.ws.readyState < 2 && s.ws.close(); } catch (e) { /* ignore */ }
        try { s.ctx && s.ctx.close(); } catch (e) { /* ignore */ }
        if (s.wake) { try { s.wake.release(); } catch (e) { /* ignore */ } }
        if (s.hooks && s.hooks.end) s.hooks.end();
        s.state = 'ended';
        var dock = s.dock;
        S = null;
        document.body.classList.remove('voice-on');
        if (!keptStream) releaseCaptureSession();   // a kept microphone needs the capture audio session to stay: switching it back to 'auto' probably ends the kept stream on iOS, so the next chat asked again
        // leave the dock up a moment so the reason can be read, unless it never got started
        setTimeout(function () { if (!S && dock) dock.hidden = true; }, failed ? 6000 : 4000);
    }

    function stop() { if (S) { logEvent('session_end', { ms: Date.now() - S.startedAt, detail: { why: 'manual', usage: S.usage } }); endTurn(); teardown(false); } }

    function toggleMute() {
        if (!S) return;
        S.muted = !S.muted;
        var b = S.dock.querySelector('.vd-mute');
        b.textContent = S.muted ? 'Unmute' : 'Mute';
        b.setAttribute('aria-pressed', S.muted ? 'true' : 'false');
        if (S.stream) S.stream.getAudioTracks().forEach(function (t) { t.enabled = !S.muted; });
        S.lastActivity = Date.now();
        refreshState();
    }

    function setOutLabel() {
        if (!S) return;
        var b = S.dock.querySelector('.vd-out');
        if (b) b.textContent = S.outMode === 'speaker' ? 'Speaker' : 'Headphones';
        var i = S.dock.querySelector('.vd-int');
        if (i) { i.hidden = S.outMode !== 'speaker'; i.textContent = 'Interrupt: ' + (S.interrupt ? 'on' : 'off'); i.setAttribute('aria-pressed', S.interrupt ? 'true' : 'false'); }   // headphones always interrupt
    }
    function setMicLabel() {
        var d = document.getElementById('voiceDock'), b = d && d.querySelector('.vd-mic');
        if (!b) return;
        var on = micReadyOn();
        b.textContent = 'Mic ready: ' + (on ? 'on' : 'off');
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    function toggleMicReady() {
        var on = !micReadyOn();
        try { localStorage.setItem('kachow.voice.micready', on ? '1' : '0'); } catch (e) { /* ignore */ }
        if (!on && !S) releaseMic();
        setMicLabel();
    }
    function toggleInterrupt() {
        if (!S) return;
        S.interrupt = !S.interrupt;
        S.loud = 0; S.gated = [];
        try { localStorage.setItem('kachow.voice.interrupt', S.interrupt ? '1' : '0'); } catch (e) { /* ignore */ }
        setOutLabel();
    }
    // Speaker: the mic is closed while the assistant talks (it cannot hear itself); use Stop talking to cut in.
    // Headphones: the mic stays open, so speaking over the assistant interrupts it.
    function toggleOutMode() {
        if (!S) return;
        S.outMode = S.outMode === 'speaker' ? 'headphones' : 'speaker';
        try { localStorage.setItem('kachow.voice.output', S.outMode); } catch (e) { /* ignore */ }
        setOutLabel();
    }

    // EN | DA switch. The choice is saved for the user (all devices). A running session has its language fixed when it opens (the instructions and the pinned accent), and
    // a note to it cannot reliably override those — it kept speaking Danish after a switch back to English — so a switch starts a NEW session in the chosen language, right in
    // this tap (the audio context needs the gesture), carrying the last lines of the conversation over. The microphone is handed on, so nothing is asked again.
    // The kiosk (no saved switch, the house decides) keeps the old way: a note to the running session.
    function setLangLabel() {
        if (!S) return;
        var b = S.dock.querySelector('.vd-lang');
        if (!b) return;
        b.setAttribute('data-lang', S.lang || 'en');
        b.setAttribute('aria-label', 'Language: ' + (S.lang === 'da' ? 'Danish' : 'English') + ' — tap to switch');
    }
    function toggleLang() {
        if (!S) return;
        var next = S.lang === 'da' ? 'en' : 'da';
        if (S.api.language && S.ready && !S.closing) {
            var hooks = S.hooks, opts = Object.assign({}, S.opts || {}, { language: next, carry: { lang: next, recent: (S.recent || []).slice(-8) } });
            logEvent('session_end', { ms: Date.now() - S.startedAt, detail: { why: 'language_switch', to: next, usage: S.usage } });
            endTurn();
            teardown(false, true);
            start(hooks, opts);
            return;
        }
        S.lang = next;
        setLangLabel();
        if (S.api.language) post(S.api.language, { language: next }).catch(function () { /* the next session still starts in it */ });
        if (S.ready) {
            send({ realtimeInput: { text: next === 'da'
                ? '[From now on speak ONLY Danish (dansk). Answer with a very short confirmation in Danish, like "Okay, dansk.", and do not mention this note.]'
                : '[From now on speak ONLY English. Answer with a very short confirmation in English, like "Okay, English.", and do not mention this note.]' } });
            S.lastActivity = Date.now();
        }
    }

    // The assistant speaks first, so it is clear it is ready: a short relaxed line, in the language it is set to speak.
    function greet() {
        if (!S || !S.ready) return;
        if (S.carry) {   // restarted by the language switch: confirm in the new language, knowing what was just being talked about
            var c = S.carry; S.carry = null;
            var ctx = (c.recent || []).map(function (m) { return (m.role === 'user' ? 'User: ' : 'You: ') + m.text.slice(0, 300); }).join(' | ');
            send({ realtimeInput: { text: '[The user just switched the voice language, so this conversation restarted. ' + (ctx ? 'What was said just before (context only — do not repeat it): ' + ctx + '. ' : '')
                + 'Say ONE very short confirmation in the new language, like ' + (c.lang === 'da' ? '"Okay, dansk."' : '"Okay, English."') + ', and nothing else; do not mention this note.]' } });
            S.lastActivity = Date.now();
            return;
        }
        send({ realtimeInput: { text: '[The voice session has just started. Greet the user with ONE short, relaxed line, like '
            + (S.lang === 'da' ? '"Hej, hvad så?" (in Danish)' : '"Hey, what\'s up?" (in English)') + '. Say nothing else and do not mention this note.]' } });
        S.lastActivity = Date.now();
    }

    function sendText(text) {
        text = (text || '').trim();
        if (!S || !S.ready || !text) return;
        send({ realtimeInput: { text: text } });
        S.lastActivity = Date.now();
        S.lastUserAt = Date.now();
        S.firstAudioPending = true;
        S.userBuf += (S.userBuf ? ' ' : '') + text;
        S.dock.querySelector('.vd-you').textContent = S.userBuf;
    }

    // dock buttons (delegated, so a rebuilt dock still works)
    document.addEventListener('click', function (e) {
        if (!e.target || !e.target.closest) return;
        if (e.target.closest('#voiceDock .vd-end')) stop();
        else if (e.target.closest('#voiceDock .vd-mute')) toggleMute();
        else if (e.target.closest('#voiceDock .vd-out')) toggleOutMode();
        else if (e.target.closest('#voiceDock .vd-int')) toggleInterrupt();
        else if (e.target.closest('#voiceDock .vd-mic')) toggleMicReady();
        else if (e.target.closest('#voiceDock .vd-lang')) toggleLang();
        else if (e.target.closest('#voiceDock .vd-stop')) { if (S) { flushPlayback(); S.micHoldUntil = 0; } }
    });
    document.addEventListener('submit', function (e) {
        var f = e.target && e.target.closest && e.target.closest('#voiceDock .vd-type');
        if (!f) return;
        e.preventDefault();
        var i = f.querySelector('input');
        sendText(i.value);
        i.value = '';
    });
    window.addEventListener('pagehide', function () { if (S) { logEvent('session_end', { ms: Date.now() - S.startedAt, detail: { why: 'pagehide' } }); flush(true); } });

    window.KachowVoice = {
        start: start,
        stop: stop,
        isActive: function () { return !!S; },
        sendText: sendText,
        _state: function () { return S; }
    };
})();

    // ---- Live voice (the mic button): the dock + Gemini Live live in assets/voice.js, loaded on first use ----
    (function initLiveVoice() {
        var btn = document.getElementById('mic');
        if (!btn) return;
        // Needs the mic, an AudioContext with worklets, and WebSocket; otherwise the button stays hidden.
        if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.WebSocket
            && (window.AudioContext || window.webkitAudioContext))) return;
        btn.hidden = false;
        var loading = null;
        function load() {
            if (window.KachowVoice) return Promise.resolve(window.KachowVoice);
            if (!loading) loading = new Promise(function (resolve, reject) {
                var sc = document.createElement('script');
                sc.src = '/assets/voice.js?v=' + Date.now();
                sc.onload = function () { resolve(window.KachowVoice); };
                sc.onerror = function () { loading = null; reject(new Error('Could not load voice.')); };
                document.head.appendChild(sc);
            });
            return loading;
        }
        var hooks = {
            // the voice session has its own conversation: show it empty and let the spoken turns fill it
            begin: function (id) {
                clearSuggestions();
                messages.innerHTML = '';
                hidePanel();
                conversationId = id;
                localStorage.setItem(CONV_KEY, String(id));
                lastActivityAt = Date.now();
                btn.classList.add('listening');
            },
            end: function () { lastActivityAt = Date.now(); btn.classList.remove('listening'); },
            addMessage: function (text, role) { addMessage(text, role); },
            presentCard: function (card, mode) { if (card) { applyAppearanceFromCard(card); presentCard(card, mode || 'open'); } }
        };
        btn.addEventListener('click', function () {
            load().then(function (v) { return v.isActive() ? v.stop() : v.start(hooks); }).catch(function (e) { toast(e.message || 'Voice failed.'); });
        });
    })();

    var skipStartCard = false;      // a shortcut opens its own card, so the first start card must not
    function startFreshChat(recent) {
        conversationId = null;
        localStorage.removeItem(CONV_KEY);
        resumeConversation = (recent && recent.id) ? recent : null;
        messages.innerHTML = '';
        showEmptyHint();
        // The start screen shows the user's first start card (desktop: in the card column; phone: folded under its header,
        // one tap to unfold) — unless a notification or another card got there first.
        var gen = navGen;
        if (homeCardsReady) homeCardsReady.then(function (list) {
            if (!list.length || gen !== navGen || panelCard || skipStartCard) return;
            var desktop = window.matchMedia && window.matchMedia('(min-width: 1024px)').matches;
            if (desktop) openHomeCard(list[0], 'open');   // on a phone the start cards are tiles on the start screen instead
        });
    }

    // A home-screen shortcut: a fresh chat with the chosen card open on top. The query is dropped so a refresh does not repeat it.
    function openShortcutCard(key) {
        navGen++;
        try { window.history.replaceState({}, '', window.location.pathname); } catch (e) { /* ignore */ }
        skipStartCard = true;
        startFreshChat(null);
        skipStartCard = false;
        openHomeCard(key);
    }

    // Short contextual line shown in the fresh chat when a notification card opens, so
    // it isn't just a card over an empty conversation. Language auto-picks from the
    // device (Danish for da-*, English otherwise).
    var CARD_INTRO = {
        routines:   { en: 'A routine is asking before it runs 🔔',    da: 'En rutine spørger før den kører 🔔' },
        work_week:  { en: "Here's your work summary for last week 📊", da: 'Her er din arbejdsoversigt for sidste uge 📊' },
        work_hours: { en: "Here are today's hours 🕒",                 da: 'Her er dagens timer 🕒' },
        work_log:   { en: "Here's your work log for this week 📝",     da: 'Her er din arbejdslog for denne uge 📝' },
        cycle:      { en: "Here's your cycle status 🌙",               da: 'Her er din cyklusstatus 🌙' },
        moms:        { en: "Here's the moms to file for the quarter 🧾", da: 'Her er momsen at angive for kvartalet 🧾' },
        reminder:   { en: "Here's your reminder ⏰",                   da: 'Her er din påmindelse ⏰' }
    };
    function cardIntro(key) {
        var m = CARD_INTRO[key];
        if (!m) return null;
        return (navigator.language || '').toLowerCase().indexOf('da') === 0 ? m.da : m.en;
    }

    // Quick replies offered under a notification, per type — each is a complete sentence,
    // so it reads naturally as the user's answer (the notification text is in the chat too).
    var NOTIF_REPLIES = {
        checkout_nudge: { en: ['Clock me out now', 'I left earlier — I\'ll tell you when'], da: ['Stempl mig ud nu', 'Jeg gik tidligere — jeg siger hvornår'] },
        cycle_upcoming: { en: ['My period started today', 'Not yet'],                        da: ['Min menstruation startede i dag', 'Ikke endnu'] },
        work_log_nudge: { en: ['Nothing to log today'],                                       da: ['Intet at logge i dag'] },
        wfh_prompt:     { en: ['Yes, I\'m working from home today', 'Not working today'],    da: ['Ja, jeg arbejder hjemmefra i dag', 'Jeg arbejder ikke i dag'] },
        tracking_silent: { en: ['Check my tracking setup', 'Show me today on the map'],          da: ['Tjek min sporing', 'Vis mig i dag på kortet'] }
    };
    function notifReplies(type) {
        var m = NOTIF_REPLIES[type];
        if (!m) return null;
        return (navigator.language || '').toLowerCase().indexOf('da') === 0 ? m.da : m.en;
    }

    // Generation counter: bumped when a notification opens, so a slower startup restore
    // (decideStartupChat → loadConversation) never overwrites the notification view.
    var navGen = 0;
    // The notification a fresh chat was opened from — sent with the first message so the
    // server stores it as the assistant's opening turn (the model then knows the context).
    var pendingNotice = null;
    // When this chat last had activity (loaded, sent, answered) — decides whether a tapped
    // notification joins it or starts a fresh chat.
    var lastActivityAt = 0;
    var lastPendingAt = 0;

    // Read + clear the tap the service worker parked in CacheStorage (null if none / stale).
    function takePendingOpen() {
        if (!window.caches) return Promise.resolve(null);
        return caches.open('kachow-pending').then(function (c) {
            return c.match('/__pending-open').then(function (r) {
                if (!r) return null;
                return r.json().then(function (p) {
                    c.delete('/__pending-open');
                    return p && p.at && Date.now() - p.at < 10 * 60 * 1000 ? p : null;
                });
            });
        }).catch(function () { return null; });
    }

    // One tapped notification → the matching view. The SW both posts it and parks it, so
    // the same tap can arrive twice: handle each tap once.
    function handlePendingOpen(p) {
        if (!p || (p.at && p.at === lastPendingAt)) return;
        lastPendingAt = p.at || 0;
        if (window.caches) caches.open('kachow-pending').then(function (c) { c.delete('/__pending-open'); }).catch(function () {});
        markPushOpened(p);
        landNotification(p);
    }

    // Tapping the push itself (lock screen, banner) opens its entry in the bell: it must not stay unread there. The link may name a conversation, a card, a question …
    // (the server marks what it points to) or only its type. The count is read again once the server has marked it.
    function markPushOpened(p) {
        var done = function () { refreshInboxCount(); };
        try {
            fetch('/api/notifications.php', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
                body: JSON.stringify({ action: 'opened', url: p.url || '', type: p.type || '' })
            }).then(done, done);
        } catch (e) { done(); }
    }

    // Where a notification lands (a tap on the push, or on its entry in the bell list):
    //  • its own conversation, already open  → stay in it; never reload or wipe it;
    //  • its own conversation, another one   → open that, with the notification at the bottom;
    //  • a card/plain notification, and a chat that is still warm (<1h, same rule as the app
    //    start) → show it INSIDE that chat, so what you were doing is not thrown away;
    //  • otherwise (no chat / gone cold)     → a fresh chat that opens with it.
    // A notification already shown in this chat is not added again — re-tapping it just
    // scrolls to it (and re-opens its card).
    function landNotification(p) {
        var u;
        try { u = new URL(p.url || '/', location.origin); } catch (e) { u = new URL('/', location.origin); }
        var convId = Number(u.searchParams.get('conv')) || 0;
        var key = u.searchParams.get('card'), rid = u.searchParams.get('rid');
        var ask = Number(u.searchParams.get('ask')) || 0;
        var offer = Number(u.searchParams.get('offer')) || 0;
        try { window.history.replaceState({}, '', window.location.pathname); } catch (e) { /* ignore */ }

        if (offer) {                       // a scheduled task asked "do you want me to …?": Run / Skip, and Run makes the stored calls
            openTaskOffer(offer);
            return;
        }

        if (ask) {                         // a question that needs a yes / no: a small sheet over whatever you were doing
            openRoutineAsk(ask);
            return;
        }
        if (convId && u.searchParams.get('sheet')) {   // a routine's notification: a small sheet with what it said + answer buttons (not the routine's whole conversation)
            openNoticeSheet(p, convId, Number(u.searchParams.get('task')) || 0, u.searchParams.get('mood') || 'info', (u.searchParams.get('b') || '').split('|').filter(Boolean));
            return;
        }
        if (convId && convId === conversationId) {
            showNoticeBubble(p, false);
            return;
        }
        if (convId) {
            navGen++;
            var gen = navGen;
            loadConversation(convId).then(function () {
                if (gen === navGen) showNoticeBubble(p, false);
            }).catch(function () {
                if (gen === navGen) openNotificationCard(null, null, p);
            });
            return;
        }
        if (conversationIsWarm()) {
            landInOpenConversation(key, rid, p);
            return;
        }
        openNotificationCard(key, rid, p);
    }

    // "Open" button under the notification bubble at the bottom of the chat: the notification's own card on demand.
    function addOpenCardButton(key, rid) {
        var bubbles = messages.querySelectorAll('.msg.notification');
        var bubble = bubbles.length ? bubbles[bubbles.length - 1] : null;
        if (!bubble || bubble.querySelector('.notif-open')) return;
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'notif-open';
        b.textContent = daText('Open the card', 'Åbn kortet');
        function openIt() {
            var url = '/api/card.php?for=' + encodeURIComponent(key) + (rid ? '&rid=' + encodeURIComponent(rid) : '');
            fetch(url, { credentials: 'same-origin' })
                .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('load failed')); })
                .then(function (data) { if (data && data.card) presentCard(data.card, 'open'); })
                .catch(function () { toast(daText('Could not open it.', 'Kunne ikke åbne den.')); });
        }
        b.addEventListener('click', function (ev) { ev.stopPropagation(); openIt(); });
        // The whole banner opens it too — tapping the bubble does what tapping the notification did.
        bubble.classList.add('is-openable');
        bubble.setAttribute('role', 'button');
        bubble.tabIndex = 0;
        bubble.addEventListener('click', function (ev) { if (!ev.target.closest('a, button')) openIt(); });
        bubble.addEventListener('keydown', function (ev) { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === bubble) { ev.preventDefault(); openIt(); } });
        bubble.appendChild(b);
    }

    // An "ask first" routine question (the routine_ask push): a small sheet with Run / Skip over whatever is on screen, and
    // after a yes the result of the run ("the lights are off") — no card, no chat, and you are back where you were.
    function closeAskSheet() {
        var old = document.getElementById('askSheet');
        if (!old) return;
        if (REDUCED) { old.remove(); return; }
        old.removeAttribute('id');                 // gone for everyone else at once; it only fades out
        old.classList.add('is-closing');
        setTimeout(function () { old.remove(); }, 200);
    }
    // A scheduled task's own question ("11 lights are on — turn them off?", notify_me's `offer`): the same small sheet. Run makes the calls the task stored
    // (the server does it in the background; the sheet polls until it has finished), so "run it" always means exactly what the notification offered.
    function openTaskOffer(offerId) {
        closeAskSheet();
        var wrap = document.createElement('div');
        wrap.className = 'ask-sheet';
        wrap.id = 'askSheet';
        var box = document.createElement('div');
        box.className = 'ask-box';
        wrap.appendChild(box);
        wrap.addEventListener('click', function (e) { if (e.target === wrap) closeAskSheet(); });
        document.body.appendChild(wrap);
        var closeTimer = null;
        function say(title, sub, buttons, busy) {
            if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
            box.innerHTML = '';
            var h = document.createElement('div');
            h.className = 'ask-title';
            if (busy) h.innerHTML = icon('loader-circle', 'tl-spin') + ' ';
            h.appendChild(document.createTextNode(title));
            box.appendChild(h);
            if (sub) { var p = document.createElement('div'); p.className = 'ask-sub'; p.textContent = sub; box.appendChild(p); }
            if (buttons && buttons.length) {
                var row = document.createElement('div');
                row.className = 'ask-actions';
                buttons.forEach(function (bt) {
                    var el = document.createElement('button');
                    el.type = 'button';
                    el.className = 'ask-btn' + (bt.primary ? ' primary' : '');
                    el.textContent = bt.label;
                    el.addEventListener('click', bt.fn);
                    row.appendChild(el);
                });
                box.appendChild(row);
            }
        }
        var closeBtn = { label: daText('Close', 'Luk'), fn: closeAskSheet };
        function api(method, body) {
            return fetch('/api/task-offer.php' + (method === 'GET' ? '?id=' + offerId : ''), {
                method: method, credentials: 'same-origin', cache: 'no-store',
                headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
                body: method === 'POST' ? JSON.stringify(Object.assign({ id: offerId }, body)) : undefined
            }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'failed'); return j.offer; }); });
        }
        function show(o) {
            if (!document.getElementById('askSheet')) return;
            if (o.status === 'pending') {
                say(o.question, o.steps + (o.steps === 1 ? daText(' step ready', ' trin klar') : daText(' steps ready', ' trin klar')), [
                    { label: daText('Run', 'Kør'), primary: true, fn: run },
                    { label: daText('Skip', 'Spring over'), fn: function () { api('POST', { decision: 'skip' }).then(function () { say(daText('Skipped', 'Sprunget over'), o.question, [closeBtn]); closeTimer = setTimeout(closeAskSheet, 2500); }).catch(fail); } }
                ]);
            } else if (o.status === 'running') {
                say(daText('Running…', 'Kører…'), o.question, [], true);
                poll(0);
            } else if (o.status === 'done') {
                say(daText('Done', 'Færdig'), o.result || o.question, [closeBtn]);
                closeTimer = setTimeout(closeAskSheet, 5000);
            } else if (o.status === 'failed') {
                say(daText('Not everything went through', 'Ikke alt lykkedes'), o.result || o.question, [closeBtn]);
            } else if (o.status === 'skipped') {
                say(daText('Skipped', 'Sprunget over'), o.question, [closeBtn]);
            } else {
                say(daText('A newer question replaced this one', 'Et nyere spørgsmål har erstattet dette'), o.question, [closeBtn]);
            }
        }
        function fail() { say(daText('That did not work', 'Det virkede ikke'), daText('It may be gone, or already answered.', 'Den er måske væk eller allerede besvaret.'), [closeBtn]); }
        function poll(n) {
            if (n > 60) { say(daText('Still working…', 'Arbejder stadig…'), daText('Check the lights in a moment.', 'Tjek lysene om lidt.'), [closeBtn]); return; }
            setTimeout(function () {
                if (!document.getElementById('askSheet')) return;
                api('GET').then(function (o) { if (o.status === 'running') poll(n + 1); else show(o); }).catch(function () { poll(n + 1); });
            }, 1500);
        }
        function run() {
            say(daText('Running…', 'Kører…'), '', [], true);
            api('POST', { decision: 'run' }).then(show).catch(fail);
        }
        say(daText('Loading…', 'Henter…'), '', [], true);
        api('GET').then(show).catch(fail);
    }

    // What a tapped routine notification opens: the same small sheet as the Run / Skip one, filled with what the assistant wrote — a mood icon, the title, the
    // text and (when it asked something) answer buttons. A button sends its label to the chat as the answer, with the notification stored as context, so the
    // chat stays the one place to talk. "Routine" is a subtle link to the routines card (the old runs live there, not in your face).
    function openNoticeSheet(note, convId, taskId, mood, buttons) {
        closeAskSheet();
        var title = (note && note.title) || '', body = (note && note.body) || '';
        var wrap = document.createElement('div');
        wrap.className = 'ask-sheet';
        wrap.id = 'askSheet';
        var box = document.createElement('div');
        box.className = 'ask-box notice-box mood-' + (/^(ok|attention|idea)$/.test(mood) ? mood : 'info');
        wrap.appendChild(box);
        wrap.addEventListener('click', function (e) { if (e.target === wrap) closeAskSheet(); });
        document.body.appendChild(wrap);
        var ic = { ok: 'circle-check', attention: 'triangle-alert', idea: 'lightbulb' }[mood] || 'bell';
        var h = document.createElement('div');
        h.className = 'ask-title';
        h.innerHTML = '<span class="notice-ic">' + icon(ic) + '</span>';
        h.appendChild(document.createTextNode(title || daText('Notification', 'Besked')));
        box.appendChild(h);
        if (body) {
            var p = document.createElement('div');
            p.className = 'ask-sub notice-body';
            body.split(/(https?:\/\/[^\s<>"']+)/).forEach(function (part, i) {
                if (i % 2) { var a = document.createElement('a'); a.href = part; a.target = '_blank'; a.rel = 'noopener'; a.textContent = part.replace(/^https?:\/\//, ''); p.appendChild(a); }
                else p.appendChild(document.createTextNode(part));
            });
            box.appendChild(p);
        }
        var row = document.createElement('div');
        row.className = 'ask-actions notice-actions';
        function answer(label) {
            if (busy) { toast(daText('One moment — still working.', 'Et øjeblik — jeg arbejder stadig.')); return; }
            closeAskSheet();
            if (!conversationIsWarm()) {                 // no live chat: a fresh one that opens with this notification
                navGen++;
                conversationId = null;
                localStorage.removeItem(CONV_KEY);
                resumeConversation = null;
                clearSuggestions();
                messages.innerHTML = '';
                hidePanel();
            }
            showNoticeBubble(note, true);
            send(label);
        }
        (buttons || []).forEach(function (label, i) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'ask-btn' + (i === 0 ? ' primary' : '');
            b.textContent = label;
            b.addEventListener('click', function () { answer(label); });
            row.appendChild(b);
        });
        var done = document.createElement('button');
        done.type = 'button';
        done.className = 'ask-btn';
        done.textContent = buttons && buttons.length ? daText('Later', 'Senere') : daText('OK', 'OK');
        done.addEventListener('click', closeAskSheet);
        row.appendChild(done);
        box.appendChild(row);
        if (taskId) {
            var more = document.createElement('button');
            more.type = 'button';
            more.className = 'notice-more';
            more.textContent = daText('Routine & past runs', 'Rutine og tidligere kørsler');
            more.addEventListener('click', function () {
                closeAskSheet();
                openHomeCard('scheduled_tasks').then(function () {
                    setTimeout(function () {
                        var r = document.querySelector('.sched-row[data-task-id="' + taskId + '"]');
                        if (r) { r.scrollIntoView({ block: 'center' }); r.classList.add('flash'); setTimeout(function () { r.classList.remove('flash'); }, 1800); }
                    }, 250);
                });
            });
            box.appendChild(more);
        }
        if (convId) {   // seeing the sheet is seeing the result: clear the banner / unread mark
            fetch('/api/conversations.php', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'seen', id: convId }) })
                .then(function () { refreshInboxCount(); }).catch(function () {});
        }
    }

    function openRoutineAsk(requestId) {
        closeAskSheet();
        var wrap = document.createElement('div');
        wrap.className = 'ask-sheet';
        wrap.id = 'askSheet';
        var box = document.createElement('div');
        box.className = 'ask-box';
        wrap.appendChild(box);
        wrap.addEventListener('click', function (e) { if (e.target === wrap) closeAskSheet(); });
        document.body.appendChild(wrap);
        var closeTimer = null;
        function say(title, sub, buttons, busyIcon) {
            if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
            box.innerHTML = '';
            var h = document.createElement('div');
            h.className = 'ask-title';
            if (busyIcon) h.innerHTML = icon('loader-circle', 'tl-spin') + ' ';
            h.appendChild(document.createTextNode(title));
            box.appendChild(h);
            if (sub) {
                var p = document.createElement('div');
                p.className = 'ask-sub';
                p.textContent = sub;
                box.appendChild(p);
            }
            if (buttons && buttons.length) {
                var row = document.createElement('div');
                row.className = 'ask-actions';
                buttons.forEach(function (bt) {
                    var el = document.createElement('button');
                    el.type = 'button';
                    el.className = 'ask-btn' + (bt.primary ? ' primary' : '');
                    el.textContent = bt.label;
                    el.addEventListener('click', bt.fn);
                    row.appendChild(el);
                });
                box.appendChild(row);
            }
        }
        var closeBtn = { label: daText('Close', 'Luk'), fn: closeAskSheet };
        function load() {
            return fetch('/api/scheduled-tasks.php', { credentials: 'same-origin', cache: 'no-store' })
                .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('load failed')); })
                .then(function (j) { return (j && j.card) || { items: [], requests: [] }; });
        }
        function taskOf(card, id) {
            return (card.items || []).filter(function (t) { return t.id === id; })[0] || null;
        }
        function answer(q, approve, before) {
            say(approve ? daText('Running…', 'Kører…') : daText('Skipping…', 'Springer over…'), q.label, [], true);
            fetch('/api/scheduled-tasks.php', {
                method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'answer', request_id: q.id, approve: approve })
            }).then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('answer failed')); })
              .then(function () {
                  if (!approve) {
                      say(daText('Skipped', 'Sprunget over'), q.label, [closeBtn]);
                      closeTimer = setTimeout(closeAskSheet, 2500);
                      return;
                  }
                  watchRun(q, before, 0);
              })
              .catch(function () { say(daText('That did not work', 'Det virkede ikke'), daText('It may already have been answered.', 'Den er måske allerede besvaret.'), [closeBtn]); });
        }
        // The run happens in the background: once the routine has started (its last-run time moves) wait for its summary to change,
        // or for a few more seconds if the new summary happens to read the same as the old one, then show what it says.
        function watchRun(q, before, n, startedAt) {
            if (!document.getElementById('askSheet')) return;
            load().then(function (card) {
                var t = taskOf(card, q.task_id);
                var started = startedAt !== undefined ? startedAt : null;
                if (started === null && t && before && t.last_run !== before.last_run) started = n;
                var changed = t && before && t.last_summary !== before.last_summary && started !== null;
                if (changed || (started !== null && n - started >= 6)) {
                    var failed = t.last_status === 'error';
                    say(failed ? daText('It did not go through', 'Det lykkedes ikke') : daText('Done', 'Færdig'),
                        t.last_summary || q.label, [closeBtn]);
                    closeTimer = setTimeout(closeAskSheet, failed ? 12000 : 5000);
                    return;
                }
                if (n >= 20) {
                    say(daText('Started', 'Sat i gang'), daText('It is still running — you will see the result on the routines card.',
                        'Den kører stadig — du kan se resultatet på rutinekortet.'), [closeBtn]);
                    return;
                }
                setTimeout(function () { watchRun(q, before, n + 1, started === null ? undefined : started); }, 2000);
            }).catch(function () { setTimeout(function () { watchRun(q, before, n + 1, startedAt); }, 2000); });
        }
        say(daText('One moment…', 'Et øjeblik…'), '', [], true);
        load().then(function (card) {
            var q = (card.requests || []).filter(function (r) { return r.id === requestId; })[0] || null;
            if (!q) {
                say(daText('Already answered', 'Allerede besvaret'), daText('That question is no longer open.', 'Det spørgsmål er ikke længere åbent.'), [closeBtn]);
                closeTimer = setTimeout(closeAskSheet, 3000);
                return;
            }
            var t = taskOf(card, q.task_id);
            var before = t ? { last_run: t.last_run, last_summary: t.last_summary } : null;
            say(daText('Run “', 'Kør “') + q.label + '”?', [q.trigger_text, q.at].filter(Boolean).join(' · '), [
                { label: daText('Run it', 'Kør den'), primary: true, fn: function () { answer(q, true, before); } },
                { label: daText('Skip', 'Spring over'), fn: function () { answer(q, false, before); } }
            ]);
        }).catch(function () {
            say(daText('Could not load the question', 'Kunne ikke hente spørgsmålet'), '', [closeBtn]);
        });
    }

    // A chat is warm while it has content and was last used within IDLE_RESUME_SECONDS.
    function conversationIsWarm() {
        return !!(conversationId && messages.querySelector('.msg') && Date.now() - lastActivityAt < IDLE_RESUME_SECONDS * 1000);
    }

    // The notification as a bubble at the bottom of the open chat. Returns true when it was
    // added, false when this chat already showed it. `store` also queues it to be saved with
    // the next message (so the model knows what a reply like "Done" refers to).
    function showNoticeBubble(note, store) {
        var title = (note && note.title) || '', body = (note && note.body) || '';
        if (!title && !body) { messages.scrollTop = messages.scrollHeight; return false; }
        var k = title + '\n' + body, shown = null;
        messages.querySelectorAll('.msg.notification').forEach(function (b) {
            var t = b.querySelector('.notif-title');
            if (b.dataset.key === k || (t && t.textContent.trim() === title.trim())) shown = b;
        });
        if (shown) {
            shown.scrollIntoView({ block: 'end', behavior: 'smooth' });
            return false;
        }
        var bubble = addNotificationBubble(body ? title + '\n' + body : title);
        bubble.dataset.key = k;
        messages.scrollTop = messages.scrollHeight;
        if (store) {
            var text = [title, body].filter(Boolean).join(' — ');
            pendingNotice = { text: pendingNotice ? pendingNotice.text + '\n' + text : text, type: note.type || '' };
        }
        return true;
    }

    function landInOpenConversation(key, rid, note) {
        navGen++;
        var gen = navGen;
        var added = showNoticeBubble(note, true);
        var replies = notifReplies(note && note.type);
        if (replies && added) renderSuggestions(replies);
        if (!key) return;
        if (note && (note.title || note.body) && key !== 'reminder') {   // the notification says it all; its card is one tap away, not forced open (a reminder's card IS the answer, so it opens — as in a fresh chat)
            if (added) addOpenCardButton(key, rid);
            return;
        }
        if (note && (note.title || note.body) && added) addOpenCardButton(key, rid);   // …and the banner stays tappable
        var url = '/api/card.php?for=' + encodeURIComponent(key);
        if (rid) url += '&rid=' + encodeURIComponent(rid);
        fetch(url, { credentials: 'same-origin' })
            .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('load failed')); })
            .then(function (data) {
                if (gen !== navGen) return;
                if (data && data.card) presentCard(data.card, 'open');
            })
            .catch(function () { /* the notification text is already in the chat */ });
    }

    function openNotificationCard(key, rid, note) {
        navGen++;
        // Start clean: no active conversation, empty transcript.
        conversationId = null;
        localStorage.removeItem(CONV_KEY);
        resumeConversation = null;
        clearSuggestions();
        messages.innerHTML = '';
        hidePanel();
        // Drop the query params so a refresh doesn't re-trigger it.
        try { window.history.replaceState({}, '', window.location.pathname); } catch (e) { /* ignore */ }

        // Lead with what the notification actually said (not a generic line), so the chat
        // picks up exactly where the push left off; fall back to the card's stock intro.
        var noticeText = note && (note.title || note.body)
            ? [note.title, note.body].filter(Boolean).join(' — ') : null;
        if (noticeText) {
            var nb = addNotificationBubble(note.body ? (note.title || '') + '\n' + note.body : (note.title || note.body));
            nb.dataset.key = (note.title || '') + '\n' + (note.body || '');
            pendingNotice = { text: noticeText, type: note.type || '' };
        } else {
            pendingNotice = null;
        }
        var replies = notifReplies(note && note.type);
        var gen = navGen;

        if (!key) {                                   // a notification without a card
            if (!noticeText) showEmptyHint();
            if (replies) renderSuggestions(replies);
            return;
        }
        if (noticeText && key !== 'reminder') {        // the notification says it all; its card is one tap away, not forced open (a reminder's card IS the answer, so it opens)
            addOpenCardButton(key, rid);
            if (replies) renderSuggestions(replies);
            return;
        }
        var url = '/api/card.php?for=' + encodeURIComponent(key);
        if (rid) url += '&rid=' + encodeURIComponent(rid);
        fetch(url, { credentials: 'same-origin' })
            .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('load failed')); })
            .then(function (data) {
                if (gen !== navGen) return;
                if (data && data.card) {
                    if (!noticeText) {
                        var intro = cardIntro(key);
                        if (intro) addMessage(intro, 'assistant');
                    }
                    presentCard(data.card, 'open');
                } else if (!noticeText) {
                    showEmptyHint();
                }
                if (replies) renderSuggestions(replies);
            })
            .catch(function () {
                if (gen !== navGen) return;
                if (!noticeText) showEmptyHint();
                if (replies) renderSuggestions(replies);
            });
    }

    // Location is requested lazily (only when a message actually needs it — see
    // getLocation/needsLocation), not eagerly on load, so we don't prompt or send
    // coordinates unless it matters.

    if ('serviceWorker' in navigator) {
        // When a new service worker (a new deploy) takes control, reload once so the
        // page runs the fresh assets. Crucial for the installed PWA, which can stay
        // open for days. Only for pages that were already controlled (returning
        // users), so a first-time visitor doesn't get a spurious reload.
        // But never under the user's fingers: launching the PWA right after a deploy swaps the
        // worker 1–2 s in, and an immediate reload wiped whatever was being typed (dev report).
        // So the reload waits until the composer is empty, unfocused and no reply is in flight
        // (or the app goes to the background), and a draft is carried across it regardless.
        var hadController = !!navigator.serviceWorker.controller;
        var refreshing = false;
        var reloadPending = false;
        var DRAFT_KEY = 'kachow-draft-across-reload';
        function safeToReload() {
            return !busy && input.value.trim() === '' && document.activeElement !== input;
        }
        function reloadNow() {
            if (refreshing) return;
            refreshing = true;
            try { if (input.value) sessionStorage.setItem(DRAFT_KEY, input.value); } catch (e) { /* private mode */ }
            window.location.reload();
        }
        function maybeReload() {
            if (reloadPending && (safeToReload() || document.visibilityState === 'hidden')) reloadNow();
        }
        navigator.serviceWorker.addEventListener('controllerchange', function () {
            if (refreshing || !hadController) return;
            reloadPending = true;
            maybeReload();
        });
        input.addEventListener('blur', function () { setTimeout(maybeReload, 300); });
        document.addEventListener('visibilitychange', maybeReload);
        setInterval(maybeReload, 5000);   // e.g. right after a reply finishes
        try {
            var carried = sessionStorage.getItem(DRAFT_KEY);
            if (carried) {
                sessionStorage.removeItem(DRAFT_KEY);
                if (!input.value) { input.value = carried; autogrow(); }
            }
        } catch (e) { /* private mode */ }

        // A tapped notification on an already-open app: the SW hands us the deep-link
        // URL (since iOS won't navigate it), and we open the matching card in a fresh chat.
        navigator.serviceWorker.addEventListener('message', function (e) {
            var d = e.data || {};
            if (d.type !== 'kachow-open' || !d.url) return;
            handlePendingOpen({ url: d.url, type: d.ntype || '', title: d.title, body: d.body, at: d.at });
        });

        window.addEventListener('load', function () {
            // Registered via sw.php so the worker carries a per-deploy version stamp
            // (its bytes change each deploy → the browser picks up the new version).
            navigator.serviceWorker.register('/sw.php').then(function (reg) {
                // Check for a new version when the app regains focus — covers a PWA
                // that was backgrounded/suspended rather than fully relaunched.
                var lastCheck = Date.now();
                document.addEventListener('visibilitychange', function () {
                    if (document.visibilityState === 'visible' && Date.now() - lastCheck > 60000) {
                        lastCheck = Date.now();
                        reg.update().catch(function () { /* offline / non-fatal */ });
                    }
                });
            }).catch(function () { /* non-fatal */ });
        });
    }


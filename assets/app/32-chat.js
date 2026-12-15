    // ---------- Quick-reply chips (from the assistant's [[suggest: …]] marker) ----------
    var suggestionsEl = null;
    function clearSuggestions() {
        if (suggestionsEl) { suggestionsEl.remove(); suggestionsEl = null; }
    }
    function renderSuggestions(list) {
        clearSuggestions();
        suggestionsEl = document.createElement('div');
        suggestionsEl.className = 'suggestions';
        list.forEach(function (text, ci) {
            var b = document.createElement('button');
            b.type = 'button';
            b.style.setProperty('--i', String(ci));
            b.className = 'chip suggestion-chip';
            b.textContent = text;
            b.addEventListener('click', function () { send(text); });
            suggestionsEl.appendChild(b);
        });
        messages.appendChild(suggestionsEl);
        messages.scrollTop = messages.scrollHeight;
    }

    /**
     * The server answered "still working" (a slow turn that carries on in the background, see api/chat.php). Shows a waiting bubble and polls the
     * conversation for the next assistant message (every 2.5 s, up to 4 min); a push covers a page that is closed or a reply that takes longer.
     * Each poll also tells the server the chat is being watched, so it sends no push for an answer that lands on the screen. Stops quietly when
     * the user opens another chat or presses Stop.
     */
    async function waitForLateReply(convId, afterId, signal) {
        const wait = addMessage('…', 'assistant');
        wait.classList.add('typing');
        const av = wait.querySelector('.avatar');
        if (av) av.src = AVATAR_FLYING;
        const started = Date.now();
        try {
            while (Date.now() - started < 4 * 60 * 1000) {
                await new Promise(function (r) { setTimeout(r, 2500); });
                if (signal && signal.aborted) return;
                if (conversationId !== convId) return;           // the user moved to another chat
                let data = null;
                try {
                    const r = await fetch('/api/conversations.php?id=' + encodeURIComponent(convId) + '&after=' + encodeURIComponent(afterId),
                        { credentials: 'same-origin', cache: 'no-store', signal: signal });
                    if (r.status === 401) { window.location.href = '/index.php'; return; }
                    data = r.ok ? await r.json() : null;
                } catch (e) {
                    if (e && e.name === 'AbortError') return;
                    data = null;                                  // a hiccup: try again
                }
                const fresh = ((data && data.messages) || []).filter(function (m) { return m.role === 'assistant'; });
                if (!fresh.length) continue;
                wait.remove();
                let lastCard = null;
                fresh.forEach(function (m) {
                    const row = addMessage(m.content, 'assistant', m.html, m.at);
                    attachMessageMeta(row, { id: m.id, diagnostics: m.diagnostics });
                    if (m.card) lastCard = m.card;
                });
                if (lastCard) { applyAppearanceFromCard(lastCard); presentCard(lastCard); }
                lastActivityAt = Date.now();
                return;
            }
            wait.remove();
            addMessage(daText('Still no answer — I\u2019ll send a notification when it is ready.', 'Stadig intet svar — du får en notifikation, når det er klar.'), 'assistant');
        } finally {
            if (wait.isConnected) wait.remove();
        }
    }

    /**
     * "Try again" after a network error. The error can strike after the server already got the message (the answer was lost on the way), so it first looks at the
     * conversation: if the message is stored it waits for that answer instead of sending the message a second time (a second send could do things twice).
     */
    async function retryFailedSend(text, errRow, userRow) {
        if (busy) return;
        let stored = null;
        if (conversationId) {
            try {
                const r = await fetch('/api/conversations.php?id=' + encodeURIComponent(conversationId), { credentials: 'same-origin', cache: 'no-store' });
                const data = r.ok ? await r.json() : null;
                const last = ((data && data.messages) || []).slice(-3);
                for (let i = last.length - 1; i >= 0; i--) {
                    if (last[i].role === 'user' && String(last[i].content || '').trim() === text.trim()) { stored = last[i]; break; }
                }
            } catch (e) { /* cannot tell: send it again */ }
        }
        errRow.remove();
        if (stored) {
            busy = true;
            try { await waitForLateReply(conversationId, stored.id, undefined); } finally { busy = false; }
            return;
        }
        if (userRow && userRow.isConnected) userRow.remove();
        send(text);
    }

    async function send(text) {
        if (busy || !text.trim()) return;
        busy = true;
        resumeConversation = null;          // committing to this fresh chat; drop the resume offer
        clearSuggestions();                 // any pending quick-reply chips are now moot
        // Keep the button enabled but turn it into a Stop control.
        sendController = new AbortController();
        setSendStopMode(true);
        const wasNewConversation = !conversationId;
        const userRow = addMessage(text, 'user');

        const typing = addMessage('…', 'assistant');
        typing.classList.add('typing');
        // Flap the wings only while thinking — swap the still frame for the GIF.
        const typingAvatar = typing.querySelector('.avatar');
        if (typingAvatar) typingAvatar.src = AVATAR_FLYING;

        // Only fetch/attach location when the message actually calls for it.
        const location = needsLocation(text) ? await getLocation() : null;

        // Live "what I'm doing" steps in the typing bubble while the turn runs.
        const turnId = newTurnId();
        const stopProgress = startToolProgress(typing, turnId);

        try {
            const res = await fetch('/api/chat.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({
                    message: text,
                    conversation_id: conversationId || undefined,
                    location: location || undefined,
                    turn_id: turnId,
                    // First reply in a chat opened from a notification: the server stores the
                    // notification as the opening assistant turn, so the model has the context.
                    notice: pendingNotice ? pendingNotice.text : undefined,
                    view: currentOpenView() || undefined,
                }),
                signal: sendController ? sendController.signal : undefined,
            });
            stopProgress();

            if (res.status === 401) {
                window.location.href = '/index.php';
                return;
            }

            const data = await res.json().catch(() => ({}));
            typing.remove();

            if (!res.ok) {
                // Full server detail goes to the console; the bubble stays friendly.
                if (data.debug) console.error('[Kachow] chat.php:', data.debug);
                const errRow = addMessage(data.error || 'Something went wrong.', 'error');
                if (data.code === 'ai_credits' && errRow && errRow.classList) errRow.classList.add('flash');   // out of AI credits: make sure it is noticed
                return;
            }

            pendingNotice = null;   // saved with this message (or irrelevant): never sent twice
            lastActivityAt = Date.now();
            if (data.conversation_id) {
                conversationId = data.conversation_id;
                localStorage.setItem(CONV_KEY, String(conversationId));
            }
            if (data.interim) {
                // "Still working": show that, then wait for the real answer, which the server stores as the next assistant message.
                const interimRow = addMessage(data.reply, 'assistant', data.reply_html);
                attachMessageMeta(interimRow, { id: data.assistant_message_id });
                attachMessageMeta(userRow, { id: data.user_message_id });
                if (wasNewConversation && conversationId) {
                    fetch('/api/conversations.php', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'same-origin',
                        body: JSON.stringify({ action: 'generate_title', id: conversationId }),
                    }).catch(function () { /* non-fatal */ });
                }
                await waitForLateReply(conversationId, data.assistant_message_id, sendController ? sendController.signal : undefined);
                return;
            }
            const replyRow = addMessage(data.reply || '(no reply)', 'assistant', data.reply_html);
            attachMessageMeta(replyRow, { id: data.assistant_message_id, diagnostics: data.diagnostics });
            attachMessageMeta(userRow, { id: data.user_message_id });
            if (data.card) { applyAppearanceFromCard(data.card); presentCard(data.card, data.card_mode); }
            if (data.suggestions && data.suggestions.length) renderSuggestions(data.suggestions);

            // For a brand-new conversation, generate its history title in the
            // background (fire-and-forget, so it never slows the reply).
            if (wasNewConversation && conversationId) {
                fetch('/api/conversations.php', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'same-origin',
                    body: JSON.stringify({ action: 'generate_title', id: conversationId }),
                }).catch(function () { /* non-fatal */ });
            }
        } catch (err) {
            stopProgress();
            typing.remove();
            if (err && err.name === 'AbortError') {
                // User hit Stop — acknowledge quietly, no error styling.
                addMessage('Stopped.', 'assistant');
            } else {
                const errRow = addMessage(daText('Network error — the message may not have been sent.', 'Netværksfejl — beskeden er måske ikke sendt.'), 'error');
                const again = document.createElement('button');
                again.type = 'button';
                again.className = 'sched-btn';
                again.textContent = daText('Try again', 'Prøv igen');
                again.addEventListener('click', function () { retryFailedSend(text, errRow, userRow); });
                errRow.appendChild(again);
            }
        } finally {
            busy = false;
            sendController = null;
            setSendStopMode(false);
            // Back into the composer for the next message — but not on a touch screen: if the keyboard was closed meanwhile this reopened it the moment the reply landed
            // (the chat jumped up and down). A keyboard that is still open keeps its focus on its own.
            if (!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) input.focus();
            document.dispatchEvent(new Event('kachow-reply'));   // cards that show something the reply may have changed (the Home card's radiator status) look again
        }
    }

    form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        // While a reply is in flight the button is a Stop control — abort instead.
        if (busy) {
            if (sendController) sendController.abort();
            return;
        }
        const text = input.value;
        input.value = '';
        autogrow();
        send(text);
    });

    input.addEventListener('input', function () {
        autogrow();
    });
    input.addEventListener('keydown', function (ev) {
        // Enter sends; Shift+Enter makes a newline.
        if (ev.key === 'Enter' && !ev.shiftKey) {
            ev.preventDefault();
            form.requestSubmit();
        }
    });

    newChatBtn.addEventListener('click', function () {
        conversationId = null;
        localStorage.removeItem(CONV_KEY);
        messages.innerHTML = '';
        hidePanel();
        showEmptyHint();
        input.focus();
    });

    // Load a past conversation's messages into the view and make it the active one.
    // Note: old interactive cards aren't restored — only the text of each turn.
    // A scheduled task's run, as opened from its notification. The task's stored instruction is not
    // something the user typed, so it shows as a quiet note (instruction tucked behind a tap) rather
    // than a "You" bubble; the notification itself shows as the notification it was.
    function addScheduledNote(instruction, label, atLocal) {
        clearEmptyHint();
        var when = atLocal ? new Date(String(atLocal).replace(' ', 'T')) : null;
        var note = document.createElement('details');
        note.className = 'sched-note';
        var sum = document.createElement('summary');
        setIconText(sum, 'alarm-clock', daText('Scheduled task', 'Planlagt opgave')
            + (label ? ' · ' + label : '')
            + (when && !isNaN(when.getTime()) ? ' · ' + emailDate(when.toISOString()) : ''));
        note.appendChild(sum);
        var body = document.createElement('div');
        body.className = 'sched-note-text';
        body.textContent = instruction;
        note.appendChild(body);
        messages.appendChild(note);
        return note;
    }

    function addNotificationBubble(text, atLocal) {
        clearEmptyHint();
        var parts = String(text).split('\n');
        var title = parts.shift() || '';
        var bubble = document.createElement('div');
        bubble.className = 'msg notification';
        var h = document.createElement('div');
        h.className = 'notif-title';
        setIconText(h, 'bell', title);
        bubble.appendChild(h);
        if (parts.length) {
            var b = document.createElement('div');
            b.className = 'notif-body';
            appendLinkified(b, parts.join('\n'));
            bubble.appendChild(b);
        }
        var when = atLocal ? new Date(String(atLocal).replace(' ', 'T')) : null;
        if (when && !isNaN(when.getTime())) bubble.title = emailDate(when.toISOString());
        messages.appendChild(bubble);
        return bubble;
    }

    function loadConversation(id, gen) {
        return fetch('/api/conversations.php?id=' + encodeURIComponent(id), { credentials: 'same-origin' })
            .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('load failed')); })
            .then(function (data) {
                // A notification opened meanwhile (startup restore only): leave its view alone.
                if (gen !== undefined && gen !== navGen) return data;
                pendingNotice = null;
                messages.innerHTML = '';
                hidePanel();
                // Cards live in the panel now (the "current view"), not inline in the
                // transcript — so restore just the most recent one for this chat.
                var lastCard = null;
                bulkLoad = true;
                (data.messages || []).forEach(function (m) {
                    if (m.role === 'scheduled') {
                        addScheduledNote(m.content, (data.scheduled && data.scheduled.label) || '', m.at);
                    } else if (m.role === 'notification') {
                        addNotificationBubble(m.content, m.at);
                    } else if (m.role === 'assistant') {
                        var row = addMessage(m.content, 'assistant', m.html, m.at);
                        attachMessageMeta(row, { id: m.id, diagnostics: m.diagnostics });
                        if (m.card) lastCard = m.card;
                    } else {
                        var urow = addMessage(m.content, 'user', null, m.at);
                        attachMessageMeta(urow, { id: m.id });
                    }
                });
                bulkLoad = false;
                if (lastCard) presentCard(lastCard);
                conversationId = id;
                lastActivityAt = Date.now();
                localStorage.setItem(CONV_KEY, String(id));
                if (!messages.children.length) showEmptyHint();
                messages.scrollTop = messages.scrollHeight;
                return data;
            });
    }

    fetchQuickActions();

    // Deep link from a tapped push notification: open a FRESH chat showing the card
    // that matches the notification (e.g. ?card=cycle). Takes priority over restoring
    // the last conversation.
    var _params = new URLSearchParams(window.location.search);
    var cardParam = _params.get('card');
    // A scheduled task's own notification deep-links straight to its conversation
    // (?conv=<id>, set by notify_me) rather than a card — so the user sees exactly what
    // that run did/found, not just a generic card.
    var convParam = _params.get('conv');
    // A home-screen shortcut (?open=<card key>, see Shortcuts in the cards picker / the manifest): lands on that card.
    var openParam = _params.get('open');
    // A tapped notification wins over restoring the last conversation. The service worker
    // parks the tap (with the notification's own text) in CacheStorage, because iOS often
    // drops its postMessage to a suspended or discarded page — so check that first.
    takePendingOpen().then(function (p) {
        var gen = navGen;
        if (p) startFromNotification(p);
        else if (convParam) loadConversation(Number(convParam), gen).catch(function () { if (gen === navGen) decideStartupChat(); });
        else if (_params.get('offer')) { var offerId = Number(_params.get('offer')) || 0; try { window.history.replaceState({}, '', window.location.pathname); } catch (e) { /* ignore */ } decideStartupChat(); if (offerId) openTaskOffer(offerId); }
        else if (_params.get('ask')) { var askId = Number(_params.get('ask')) || 0; try { window.history.replaceState({}, '', window.location.pathname); } catch (e) { /* ignore */ } decideStartupChat(); if (askId) openRoutineAsk(askId); }
        else if (cardParam) openNotificationCard(cardParam, _params.get('rid'), null);
        else if (openParam && HOME_CARDS[openParam]) openShortcutCard(openParam);
        else decideStartupChat();
    });
    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState !== 'visible') return;
        takePendingOpen().then(function (p) { if (p) handlePendingOpen(p); });
    });

    // Cold start from a tapped notification: first bring back the chat you were in if it is
    // still warm (the same rule as a normal start), so the notification lands inside it
    // instead of replacing it; a notification for a specific conversation just opens that.
    function startFromNotification(p) {
        var toConv = /[?&]conv=\d/.test(String(p.url || ''));
        if (toConv) { handlePendingOpen(p); return; }
        fetch('/api/conversations.php?recent=1', { credentials: 'same-origin' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (data) {
                var recent = data && data.recent ? data.recent : null;
                if (recent && recent.age_seconds <= IDLE_RESUME_SECONDS) {
                    return loadConversation(recent.id).then(function () {
                        lastActivityAt = Date.now() - recent.age_seconds * 1000;
                    });
                }
                resumeConversation = (recent && recent.id) ? recent : null;
            })
            .catch(function () { /* start without the old chat */ })
            .then(function () { handlePendingOpen(p); });
    }

    // Resume the last conversation only if it's still "warm" (server says its last
    // message was <1h ago) — a quick refresh lands you back where you were. After a
    // longer gap, start a fresh chat but offer a "pick up where you left off" pill.
    // The idle age is measured server-side, so it's robust across devices/clock skew.
    function decideStartupChat() {
        // If a notification opens while this is still loading, it wins: every step below
        // checks the generation and stands down instead of overwriting the notification view.
        var gen = navGen;
        fetch('/api/conversations.php?recent=1', { credentials: 'same-origin' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (data) {
                if (gen !== navGen) return;
                var recent = data && data.recent ? data.recent : null;
                if (recent && recent.age_seconds <= IDLE_RESUME_SECONDS) {
                    loadConversation(recent.id, gen).catch(function () { if (gen === navGen) startFreshChat(recent); });
                } else {
                    startFreshChat(recent);   // idle gap (or no history) → fresh screen
                }
            })
            .catch(function () {
                if (gen !== navGen) return;
                // Endpoint/network failure → fall back to the old restore behavior.
                if (conversationId) {
                    loadConversation(conversationId, gen).catch(function () { if (gen === navGen) startFreshChat(null); });
                } else {
                    startFreshChat(null);
                }
            });
    }


    // Shows an image in the receipt bubble; on a decode error (HEIC etc.) swaps to
    // a clean placeholder tile instead of the browser's broken-image icon.
    function showReceiptPreview(media, url) {
        var img = document.createElement('img');
        img.className = 'receipt-thumb-msg';
        img.alt = 'receipt';
        img.addEventListener('click', function () { openLightbox(url); });
        img.addEventListener('error', function () {
            var ph = document.createElement('span');
            ph.className = 'receipt-thumb-ph';
            ph.innerHTML = icon('receipt');
            media.innerHTML = '';
            media.appendChild(ph);
        });
        img.src = url;
        media.innerHTML = '';
        media.appendChild(img);
    }

    // General photo → assistant. Unlike a receipt (specialised read-and-book), this
    // runs a full assistant turn with the image attached, so the model reads it and
    // acts (calendar event, list item, reminder, expense…). Response is handled just
    // like a chat reply. An optional caption (whatever's typed in the composer) rides
    // along as an instruction.
    function uploadPhoto(file, caption) {
        if (busy) return;
        busy = true;
        clearEmptyHint();
        resumeConversation = null;   // committing to this chat; drop any resume offer
        clearSuggestions();
        var wasNew = !conversationId;

        var bubble = addMessage(caption || '', 'user');
        var media = document.createElement('span');
        media.className = 'receipt-media';
        bubble.appendChild(media);
        showPhotoPreview(media, URL.createObjectURL(file)); // falls back to a tile if undecodable (HEIC)

        var typing = addMessage('…', 'assistant');
        typing.classList.add('typing');
        var av = typing.querySelector('.avatar');
        if (av) av.src = AVATAR_FLYING;

        var fd = new FormData();
        fd.append('photo', file);
        if (caption) fd.append('caption', caption);
        if (conversationId) fd.append('conversation_id', String(conversationId));
        var turnId = newTurnId();
        fd.append('turn_id', turnId);
        var stopProgress = startToolProgress(typing, turnId);

        fetch('/api/photo.php', { method: 'POST', credentials: 'same-origin', body: fd })
            .then(function (r) {
                return r.json().catch(function () { return {}; }).then(function (j) {
                    return { ok: r.ok, status: r.status, j: j };
                });
            })
            .then(function (res) {
                stopProgress();
                typing.remove();
                if (res.status === 401) { window.location.href = '/index.php'; return; }
                if (!res.ok || !res.j || res.j.error) {
                    if (res.j && res.j.debug) console.error('[Kachow] photo.php:', res.j.debug);
                    addMessage((res.j && res.j.error) || 'Could not read that photo.', 'error');
                    return;
                }
                var data = res.j;
                if (data.conversation_id) {
                    conversationId = data.conversation_id;
                    localStorage.setItem(CONV_KEY, String(conversationId));
                }
                var replyRow = addMessage(data.reply || '(no reply)', 'assistant', data.reply_html);
                attachMessageMeta(replyRow, { id: data.assistant_message_id, diagnostics: data.diagnostics });
                attachMessageMeta(bubble, { id: data.user_message_id });
                if (data.card) { applyAppearanceFromCard(data.card); presentCard(data.card, data.card_mode); }
                if (data.suggestions && data.suggestions.length) renderSuggestions(data.suggestions);
                if (wasNew && conversationId) {
                    fetch('/api/conversations.php', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'same-origin',
                        body: JSON.stringify({ action: 'generate_title', id: conversationId }),
                    }).catch(function () { /* non-fatal */ });
                }
            })
            .catch(function () { typing.remove(); addMessage('Network error uploading the photo.', 'error'); })
            .finally(function () { stopProgress(); busy = false; });
    }

    // Like showReceiptPreview but with a generic image fallback tile for a photo.
    function showPhotoPreview(media, url) {
        var img = document.createElement('img');
        img.className = 'receipt-thumb-msg';
        img.alt = 'photo';
        img.addEventListener('click', function () { openLightbox(url); });
        img.addEventListener('error', function () {
            var ph = document.createElement('span');
            ph.className = 'receipt-thumb-ph';
            ph.innerHTML = icon('image');
            media.innerHTML = '';
            media.appendChild(ph);
        });
        img.src = url;
        media.innerHTML = '';
        media.appendChild(img);
    }

    // Read-only work-hours card: a big total + the day's sessions (in–out).
    // ---- Location day (OwnTracks raw points on a map) --------------------------------
    // Leaflet is self-hosted (assets/leaflet, BSD-2) and loaded only when a map card first
    // renders, so the app shell stays light. Tiles come from OpenStreetMap (attribution shown).
    var leafletLoading = null;
    function loadLeaflet() {
        if (window.L && window.L.map) return Promise.resolve(window.L);
        if (leafletLoading) return leafletLoading;
        leafletLoading = new Promise(function (resolve, reject) {
            var css = document.createElement('link');
            css.rel = 'stylesheet';
            css.href = '/assets/leaflet/leaflet.css?v=1.9.4';
            document.head.appendChild(css);
            var js = document.createElement('script');
            js.src = '/assets/leaflet/leaflet.js?v=1.9.4';
            js.onload = function () { resolve(window.L); };
            js.onerror = function () { leafletLoading = null; reject(new Error('leaflet')); };
            document.head.appendChild(js);
        });
        return leafletLoading;
    }

    function locToday() {
        var d = new Date();
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
    function locShiftDate(ymd, days) {
        var p = ymd.split('-').map(Number);
        var d = new Date(p[0], p[1] - 1, p[2] + days);
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
    function fetchLocationDay(date) {
        return fetch('/api/location.php', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ date: date })
        }).then(function (r) { return r.json(); });
    }


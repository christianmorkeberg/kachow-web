    // ---- Live refresh of an open work card (desktop) ----------------------------------
    // While a work session is running, re-fetch the open work_hours / work_chart card once a
    // minute and redraw it in place, so the running clock keeps counting on the desktop
    // canvas. Only on desktop, only while the tab is visible, only while the card shows an
    // ongoing session — so it stops by itself after clock-out. Quiet: no flash, no state or
    // rail changes, scroll position kept.
    var LIVE_REFRESH_MS = 60000;

    function workCardIsLive(card) {
        if (!card || card.person) return false;   // a shared card is someone else's clock — never refresh it from ours
        if (card.kind === 'work_hours') return !!card.ongoing;
        if (card.kind === 'work_chart') return (card.bars || []).some(function (b) { return b.ongoing; });
        return false;
    }

    function refetchWorkCard(card) {
        var url, body;
        if (card.kind === 'work_hours') {
            var q = card.query || {};
            url = '/api/work-hours.php';
            body = { period: q.period || undefined, scope: q.scope || (q.period ? undefined : 'today'), date: q.date || undefined,
                to: q.to || undefined, place: q.place || undefined, bucket: q.bucket || undefined };
        } else {
            var f = card.filter || {};
            url = '/api/work-summary.php';
            body = { period: card.mode, place: f.place || undefined, from: f.from || undefined, to: f.to || undefined, bucket: f.bucket || undefined };
        }
        return fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(body)
        }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
            // Keep the bar the user had tapped, so a refresh doesn't snap the lines back.
            if (j && j.card && card._sel !== undefined) j.card._sel = card._sel;
            return j;
        });
    }

    // Redraw the panel's card without presentCard's side effects.
    function refreshPanelCard(card) {
        if (!cardPanel || !card || card.kind !== panelKind) return;
        var scroll = cardPanelBody.scrollTop;
        var morph = fxMorphSnap();   // the numbers and bars as they were: what changed moves, the rest stays still (38-motion.js)
        cardPanelBody.innerHTML = '';
        var orig = messages.appendChild;
        messages.appendChild = function (node) { return cardPanelBody.appendChild(node); };
        try { renderCard(card); } finally { messages.appendChild = orig; }
        fxMorph(morph);
        panelCard = card;
        cardPanelSub.textContent = cardSubFor(card);
        cardPanelBody.scrollTop = scroll;
        fxCarry();   // an entrance still running carries on on the redrawn card (38-motion.js)
        // Keep the rail's stored copy current too, so switching back never shows old data.
        railRecents.forEach(function (r) { if (r.kind === card.kind) r.card = card; });
    }

    // Cards whose own page/view is fully described by the card itself (a list name, a period offset), so the same endpoint can re-read them.
    function refreshUrlFor(card) {
        if (!card) return null;
        var enc = encodeURIComponent;
        switch (card.kind) {
            case 'shopping_list':   return card.title ? '/api/shopping-list.php?list=' + enc(card.title) : null;
            case 'lists':           return '/api/shopping-list.php?all=1';
            case 'moms':            return '/api/moms.php?offset=' + enc(card.offset || 0);
            case 'mileage':         return '/api/mileage.php?offset=' + enc(card.offset || 0);
            case 'pl':              return '/api/pl.php?granularity=' + enc(card.granularity || 'year') + '&offset=' + enc(card.offset || 0);
            case 'work_log':        return card.weekly ? '/api/card.php?for=work_log&offset=' + enc(card.offset || 0) : null;
            case 'cash':            return '/api/cash.php';
            case 'reminders':       return '/api/reminders.php';
            case 'recruiter':       return '/api/recruiter.php';
            case 'cycle':           return '/api/card.php?for=cycle';
            case 'power_prices':    return '/api/card.php?for=power_prices';
            case 'plug_power':      return '/api/card.php?for=plug_power&period=' + enc(card.period || 'today');
            case 'plug_profile':    return '/api/card.php?for=plug_profile';
            case 'training_program': return card.person ? null : '/api/card.php?for=training_program';
            case 'weather':         return card.refresh_url || null;     // the card says where its own place is (see GetCurrentWeather)
            case 'email_list':      return '/api/email-list.php?limit=' + enc(Math.min(25, (card.items || []).length || 12)) + (card.account_id ? '&account=' + enc(card.account_id) : '') + (card.query ? '&q=' + enc(card.query) : '');
            case 'settings':        return '/api/settings.php?card=1';
            case 'loan_pack':       return '/api/loanpack.php?year=' + enc(card.year || '');
            case 'calendar_month':  return (card.view && card.view !== 'month') ? calLoadUrl(card.view, card.anchor) : (card.month ? '/api/calendar-month.php?month=' + enc(card.month) : null);
        }
        return null;
    }
    // Can the refresh button re-read this card? (Chat answers such as the weather are snapshots: ask again for fresh data.)
    function canFreshen(card) {
        if (!card) return false;
        if (card.kind === 'location_day' || card.kind === 'places' || (card.kind === 'progression' && !card.person)) return true;
        if ((card.kind === 'income' || card.kind === 'receipt') && card.id) return true;
        if (['bookkeeping', 'feedback', 'scheduled_tasks', 'dev_ideas', 'home', 'train'].indexOf(card.kind) !== -1) return true;
        if (refreshUrlFor(card)) return true;
        return !card.person && (card.kind === 'work_hours' || card.kind === 'work_chart');
    }

    // Re-fetch the card now in the panel if it's one that goes stale (shopping list, books, work hours …),
    // e.g. right after restoring it from the rail. Other kinds keep their snapshot.
    // The panel card as the server has it now. `live` = the automatic refresh: it leaves the card ALONE when nothing changed (no flicker, no scroll jump) and
    // when the user is typing in it; an explicit refresh (the button, opening the card, a tap on the card itself) always redraws.
    // (`use` = a plugs card's live consumption: that card's own 5 s timer keeps it current, so it must not count as a change)
    function cardSig(c) {
        try { return JSON.stringify(c, function (k, v) { return (k === 'cached_at' || k === 'age_s' || k === 'generated_at' || k === 'use') ? undefined : v; }); } catch (e) { return null; }
    }
    function userIsEditingInPanel() {
        var a = document.activeElement;
        return !!(a && cardPanelBody && cardPanelBody.contains(a) && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable));
    }
    function applyFresh(newCard, live) {
        // The plug card updates its numbers in place: a redraw every few seconds made the card jump while typing in the composer.
        if (live && newCard && newCard.kind === 'plug_power' && panelCard && panelCard.kind === 'plug_power') {
            var pw = cardPanelBody.querySelector('.plug-card');
            if (pw && plugPatch(pw, newCard)) { panelCard = newCard; railRecents.forEach(function (r) { if (r.kind === 'plug_power') r.card = newCard; }); return; }
        }
        if (live) {
            if (userIsEditingInPanel()) return;
            var a = cardSig(newCard);
            if (a !== null && a === cardSig(panelCard)) return;
        }
        else if (fxSwapRunning() && cardSig(newCard) !== null && cardSig(newCard) === cardSig(panelCard)) return;   // the card just opened and nothing changed: let its entrance finish
        refreshPanelCard(newCard);
    }

    function freshenPanelCard(live) {
        var card = panelCard;
        // The Home card reads its own parts: opening it and the automatic refresh leave it alone (it keeps its valve status current itself and does not poll the lights);
        // only the header ↻ (manualRefresh) asks it to re-read the lights and the radiators live.
        if (card && (card.kind === 'home' || card.kind === 'train')) return;
        if (card && card.kind === 'settings' && live) return;    // a form: never redrawn under the user's hands by the background refresh; only the ↻ re-reads it
        if (card && card.kind === 'places') {
            postJson('/api/places.php', { action: 'list' }).then(function (j) { if (j && j.kind && panelCard === card) applyFresh(j, live); }).catch(function () { /* keep the snapshot */ });
            return;
        }
        if (card && card.kind === 'progression' && !card.person) {
            postJson('/api/workout-progress.php', { exercise: card.exercise, metric: card.metric, weeks: card.weeks }).then(function (j) { var c = j && (j.card || (j.kind ? j : null)); if (c && panelCard === card) applyFresh(c, live); }).catch(function () { /* keep the snapshot */ });
            return;
        }
        if (card && card.kind === 'location_day') {
            fetchLocationDay(card.date).then(function (j) {
                if (j && j.card && panelCard === card) applyFresh(j.card, live);
            }).catch(function () { /* keep the snapshot */ });
            return;
        }
        // Bookkeeping cards change outside the chat (Confirm on the card, an upload, the
        // cockpit) — a reopened snapshot showed an entry as unconfirmed when it was long
        // booked (report #31), so re-read these from the server too.
        var booksUrl = null;
        if (card && card.kind === 'income' && card.id) {
            booksUrl = '/api/books.php?action=entry&id=' + encodeURIComponent(card.id);
        } else if (card && card.kind === 'receipt' && card.id) {
            booksUrl = '/api/books.php?action=expense&id=' + encodeURIComponent(card.id);
        } else if (card && card.kind === 'bookkeeping') {
            booksUrl = '/api/books.php?granularity=' + encodeURIComponent(card.granularity || 'quarter')
                + '&offset=' + encodeURIComponent(card.offset || 0);
        }
        if (booksUrl) {
            fetch(booksUrl, { credentials: 'same-origin' })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (j) {
                    if (j && j.card && panelCard === card) applyFresh(j.card, live);
                })
                .catch(function () { /* keep the snapshot */ });
            return;
        }

        // Reports are resolved from chat, from other devices and from the card — re-read the list (same status filter).
        if (card && card.kind === 'feedback') {
            fetch('/api/feedback.php?status=' + encodeURIComponent(card.status || 'new') + (card.limit ? '&limit=' + encodeURIComponent(card.limit) : ''), { credentials: 'same-origin' })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (j) {
                    if (j && j.card && panelCard === card) applyFresh(j.card, live);
                    else if (!j) toast(daText('Could not refresh the reports.', 'Kunne ikke opdatere rapporterne.'));
                })
                .catch(function () { toast(daText('Could not refresh the reports.', 'Kunne ikke opdatere rapporterne.')); });
            return;
        }

        // Scheduled tasks run, pause and resume without the chat noticing — re-read them when the card is reopened.
        if (card && card.kind === 'scheduled_tasks') {
            fetch('/api/scheduled-tasks.php', { credentials: 'same-origin' })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (j) { if (j && j.card && panelCard === card) applyFresh(j.card, live); })
                .catch(function () { /* keep the snapshot */ });
            return;
        }

        // Dev ideas change status from chat and from the card itself.
        if (card && card.kind === 'dev_ideas') {
            fetch('/api/dev-ideas.php?filter=' + encodeURIComponent(card.filter || 'open'), { credentials: 'same-origin' })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (j) { if (j && j.card && panelCard === card) applyFresh(j.card, live); })
                .catch(function () { /* keep the snapshot */ });
            return;
        }

        var viewUrl = refreshUrlFor(card);
        if (viewUrl) {
            fetch(viewUrl, { credentials: 'same-origin', cache: 'no-store' })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (j) { if (j && j.card && panelCard === card) applyFresh(j.card, live); })
                .catch(function () { /* keep the snapshot */ });
            return;
        }

        if (!card || card.person || (card.kind !== 'work_hours' && card.kind !== 'work_chart')) return;
        refetchWorkCard(card).then(function (j) {
            if (j && j.card && panelCard === card) applyFresh(j.card, live);
        }).catch(function () { /* keep the snapshot */ });
    }

    // ---- Every card that can be re-read keeps itself current ----------------------------------------------------------------------------------------
    // While the app is in front, the card in the panel (also when it is minimised) is re-read in the background: every 30 s, less often for the heavier ones
    // (Google calendar, the accounts) — and at once when the app returns to the foreground or the panel is expanded. A re-read that found nothing new changes
    // nothing on screen; one that did redraws the card in the same scroll place. It waits while you are using the card (typing, or touched it in the last
    // 8 s), so it never takes a field or a tap away. Only cards with a re-read (canFreshen) take part; chat snapshots (weather, a one-off answer) stay as they are.
    var lastFreshenAt = 0, lastLiveAt = 0, lastPanelTouch = 0;
    function liveIntervalMs(card) {
        switch (card && card.kind) {
            case 'calendar_month': return 120000;                                     // Google
            case 'pl': case 'moms': case 'mileage': case 'bookkeeping': case 'loan_pack': return 90000;   // heavier sums
            case 'location_day': case 'feedback': return 60000;
            case 'plug_power': return 5000;                                           // live: the plugs report every 10 s
            case 'work_hours': case 'work_chart': return workCardIsLive(card) ? 30000 : 60000;
        }
        return 30000;
    }
    function liveNow(minGapMs) {
        if (document.visibilityState !== 'visible' || !cardPanel || cardPanel.hidden || !canFreshen(panelCard)) return;
        if (Date.now() - lastFreshenAt < (minGapMs || 0)) return;
        lastFreshenAt = lastLiveAt = Date.now();
        freshenPanelCard(true);
    }
    if (cardPanelBody) {
        ['pointerdown', 'keydown', 'focusin', 'input', 'wheel', 'touchstart'].forEach(function (ev) {
            cardPanelBody.addEventListener(ev, function () { lastPanelTouch = Date.now(); }, { passive: true, capture: true });
        });
    }
    document.addEventListener('visibilitychange', function () { liveNow(15000); });
    setInterval(function () {
        var card = panelCard;
        if (!card || Date.now() - lastLiveAt < liveIntervalMs(card)) return;
        if (Date.now() - lastPanelTouch < 8000) return;
        liveNow(0);
    }, 5000);

    (function wireCardPanel() {
        if (!cardPanel) return;
        var head    = document.getElementById('cardPanelHead');
        var close   = document.getElementById('cardPanelClose');
        var tgl     = document.getElementById('cardPanelToggle');
        var expand  = document.getElementById('cardPanelExpand');
        var refresh = document.getElementById('cardPanelRefresh');
        var workspace = document.getElementById('workspace');
        function manualRefresh(e) {
            if (e) e.stopPropagation();
            if (!canFreshen(panelCard)) { toast(daText('This one is a snapshot of the answer — ask me again for fresh data.', 'Det her er et øjebliksbillede af svaret — spørg igen for friske data.')); return; }
            var ic = refresh ? refresh.querySelector('svg') : null;
            if (ic) ic.classList.add('tl-spin');
            if (panelCard && panelCard.kind === 'home') document.dispatchEvent(new CustomEvent('kachow-home-refresh'));
            if (panelCard && panelCard.kind === 'train') document.dispatchEvent(new CustomEvent('kachow-train-refresh'));   // same as the card's own Refresh: lights + radiators, live
            freshenPanelCard();
            setTimeout(function () { if (ic) ic.classList.remove('tl-spin'); }, 700);
        }
        function toggleMin(e) {
            if (e) e.stopPropagation();
            if (cardPanel.getAttribute('data-full') === '1') return;   // full screen is never folded
            var goingMin = cardPanel.getAttribute('data-state') !== 'min';
            var pbody = document.getElementById('cardPanelBody');
            if (!REDUCED && pbody && !isDesktopLayout()) {
                if (goingMin) {   // fold: the card shrinks away, then the state flips
                    var h0 = pbody.getBoundingClientRect().height;
                    pbody.style.overflow = 'hidden';
                    var fold = pbody.animate([{ height: h0 + 'px', opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 200, easing: 'ease-in', fill: 'forwards' });
                    fold.onfinish = function () { setPanelState('min'); fold.cancel(); pbody.style.overflow = ''; };
                    return;
                }
                setPanelState('open');   // unfold
                var h1 = pbody.getBoundingClientRect().height;
                pbody.style.overflow = 'hidden';
                var unfold = pbody.animate([{ height: '0px', opacity: 0 }, { height: h1 + 'px', opacity: 1 }], { duration: 260, easing: EASE });
                unfold.onfinish = unfold.oncancel = function () { pbody.style.overflow = ''; };
                return;
            }
            setPanelState(goingMin ? 'min' : 'open');
        }
        // Desktop-only: expand the card canvas to the full viewport width (collapse the
        // chat rail) for large widgets, and back. The class does nothing on mobile.
        function toggleExpand(e) {
            if (e) e.stopPropagation();
            if (!isDesktopLayout()) {                 // phone: the card covers the whole screen (it grows from where it was)
                fxFlipBox(cardPanel, function () { setPanelFull(cardPanel.getAttribute('data-full') !== '1'); });
                return;
            }
            if (!workspace) return;
            fxFlipBox(cardPanel, function () { setExpandIcon(workspace.classList.toggle('ws-focus-card')); });
        }
        document.addEventListener('keydown', function (e) {   // Esc leaves full screen
            if (e.key === 'Escape' && cardPanel.getAttribute('data-full') === '1') setPanelFull(false);
        });
        if (head)    head.addEventListener('click', toggleMin);
        if (tgl)     tgl.addEventListener('click', toggleMin);
        if (expand)  expand.addEventListener('click', toggleExpand);
        if (refresh) refresh.addEventListener('click', manualRefresh);
        if (close)   close.addEventListener('click', function (e) { e.stopPropagation(); hidePanel(); });

        // Phone: pull a card down while it is already scrolled to the top and it closes (like the X). The card follows the finger; letting go past ~110px closes,
        // less springs back. Not on maps, fields, or anything else that handles its own drag.
        var pull = null;
        var body = document.getElementById('cardPanelBody');
        function pullFree(t) {
            if (t && t.closest && t.closest('.leaflet-container, input, textarea, select, [data-nodrag], canvas, svg.prog-svg, .home-plan-pop')) return false;
            // anything inside that can scroll on its own (a popup, a long list in a card) keeps its drag: the card is only pulled when the touch started on plain card content
            for (var n = t; n && n !== body; n = n.parentElement) {
                if (n.nodeType !== 1) continue;
                var oy = getComputedStyle(n).overflowY;
                if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 1) return false;
            }
            return true;
        }
        if (body) {
            body.addEventListener('touchstart', function (e) {
                pull = null;
                if (isDesktopLayout() || e.touches.length !== 1 || body.scrollTop > 0 || cardPanel.getAttribute('data-state') !== 'open' || !pullFree(e.target)) return;
                pull = { y: e.touches[0].clientY, x: e.touches[0].clientX, dy: 0, on: false };
            }, { passive: true });
            body.addEventListener('touchmove', function (e) {
                if (!pull) return;
                var dy = e.touches[0].clientY - pull.y, dx = Math.abs(e.touches[0].clientX - pull.x);
                if (!pull.on) {
                    if (dy < 8 || dx > dy || body.scrollTop > 0) { if (dy < -4 || body.scrollTop > 0) pull = null; return; }   // a scroll or a sideways swipe, not a pull
                    pull.on = true;
                }
                pull.dy = Math.max(0, dy);
                if (e.cancelable) e.preventDefault();   // no page bounce / pull-to-refresh under the finger
                cardPanel.style.transition = 'none';
                cardPanel.style.transform = 'translateY(' + Math.round(pull.dy * 0.7) + 'px)';
                cardPanel.style.opacity = String(Math.max(.4, 1 - pull.dy / 500));
            }, { passive: false });
            var pullEnd = function () {
                if (!pull) return;
                var p = pull; pull = null;
                if (!p.on) return;
                cardPanel.style.transition = 'transform .18s ease, opacity .18s ease';
                if (p.dy * 0.7 > 77) {
                    hidePanel();
                    setTimeout(function () { cardPanel.style.transform = ''; cardPanel.style.opacity = ''; cardPanel.style.transition = ''; }, 200);
                } else {
                    cardPanel.style.transform = ''; cardPanel.style.opacity = '';
                    setTimeout(function () { cardPanel.style.transition = ''; }, 200);
                }
            };
            body.addEventListener('touchend', pullEnd, { passive: true });
            body.addEventListener('touchcancel', pullEnd, { passive: true });
        }
    })();

    // Draggable divider: resize the desktop chat rail between 23% and 60% of the width,
    // persisted. Does nothing on mobile (the divider is display:none, so no events fire).
    (function wireSplitter() {
        var workspace = document.getElementById('workspace');
        var divider   = document.getElementById('wsDivider');
        if (!workspace || !divider) return;
        var KEY = 'kachow-chat-w';
        try { var saved = localStorage.getItem(KEY); if (saved) workspace.style.setProperty('--chat-w', saved); } catch (e) { /* private mode */ }

        var dragging = false;
        function onMove(e) {
            if (!dragging) return;
            var rect = workspace.getBoundingClientRect();
            if (rect.width <= 0) return;
            var pct = (e.clientX - rect.left) / rect.width * 100;
            pct = Math.max(23, Math.min(60, pct));
            workspace.style.setProperty('--chat-w', pct.toFixed(1) + '%');
        }
        function onUp() {
            if (!dragging) return;
            dragging = false;
            document.body.classList.remove('ws-resizing');
            try { localStorage.setItem(KEY, workspace.style.getPropertyValue('--chat-w') || ''); } catch (e) { /* ignore */ }
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        }
        divider.addEventListener('pointerdown', function (e) {
            dragging = true;
            document.body.classList.add('ws-resizing');
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
            e.preventDefault();
        });
    })();

    // ---- Desktop card rail: staple quick-cards + this session's opened cards ----
    // Staples are always present and open FRESH (live). Recents accumulate the other
    // cards you open (deduped by kind, newest first, max 6) and restore their snapshot.
    var RAIL_STAPLES = [
        { kind: 'bookkeeping', icon: 'book-open', label: 'Books',      open: function () { openBooksFresh(); } },
        { kind: 'moms',        icon: 'percent', label: 'Moms',       open: function () { openMomsFresh(); } },
        { kind: 'cash',        icon: 'landmark', label: 'Cash',       open: function () { openCashFresh(); } },
        { kind: 'pl',          icon: 'trending-up', label: 'P&L',        open: function () { openPlFresh(); } },
        { kind: 'mileage',     icon: 'car', label: 'Mileage',    open: function () { openMileageFresh(); } },
        { kind: 'appearance',  icon: 'palette', label: 'Appearance', open: function () { openAppearanceCard(); } }
    ];
    var railRecents = [];


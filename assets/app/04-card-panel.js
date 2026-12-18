    // ---- Persistent card panel (mobile-first "canvas") -------------------------
    // Cards live in their own foldable panel above the composer rather than being
    // re-posted into the transcript on every turn. "add milk" updates the panel in
    // place; switching topic swaps the card; the prose reply stays in the chat as
    // the running log.
    var cardPanel      = document.getElementById('cardPanel');
    var cardPanelBody  = document.getElementById('cardPanelBody');
    initPagingSlide();
    var cardPanelTitle = document.getElementById('cardPanelTitle');
    var cardPanelSub   = document.getElementById('cardPanelSub');
    var panelKind      = null;
    var panelCard      = null;   // the card currently in the panel (for the live refresh)

    // kind → [icon, title]. Icon names come from assets/icons.js (Lucide).
    var CARD_TITLES = {
        shopping_list: ['shopping-cart', 'Shopping list'],
        lists:         ['list-checks', 'Lists'],
        train:         ['dumbbell', 'Train'],
        reminders:     ['alarm-clock', 'Reminders'],
        loan_pack:     ['package', 'Regnskabspakke'],
        workout_timer: ['timer', 'Workout timer'],
        workout_plan:  ['clipboard-list', 'Workout plan'],
        calendar_month: ['calendar', 'Month'],
        weather:       ['cloud-sun', 'Weather'],
        work_hours:    ['clock', 'Work hours'],
        work_chart:    ['chart-column', 'Work hours'],
        chart:         ['chart-column', 'Chart'],
        power_prices:  ['zap', 'Electricity'],
        plug_power:    ['plug', 'Plugs'],
        plug_profile:  ['plug', 'Plugs'],
        work_log:      ['notebook-pen', 'Work log'],
        progression:   ['chart-line', 'Progression'],
        cycle:         ['moon', 'Cycle'],
        receipt:       ['receipt', 'Receipt'],
        expenses:      ['credit-card', 'Expenses'],
        income:        ['file-text', 'Income'],
        export_preview: ['file-text', 'Export'],
        bookkeeping:   ['book-open', 'Books'],
        moms:          ['percent', 'Moms'],
        cash:          ['landmark', 'Cash'],
        pl:            ['trending-up', 'P&L'],
        mileage:       ['car', 'Mileage'],
        location_day:  ['map', 'Location'],
        places:        ['map-pin', 'Places'],
        email_list:    ['inbox', 'Inbox'],
        email:         ['mail', 'Email'],
        email_draft:   ['pencil-line', 'Draft'],
        feedback:      ['wrench', 'Feedback'],
        recruiter:     ['briefcase', 'Recruiter'],
        dev_ideas:     ['lightbulb', 'Dev ideas'],
        scheduled_tasks: ['repeat', 'Routines'],
        settings:      ['settings', 'Settings'],
        home_cards:    ['list-checks', 'Start cards'],
        home:          ['house', 'Home'],
        training_program: ['clipboard-list', 'Programme'],
        appearance:    ['palette', 'Appearance'],
        notice:        ['circle-alert', 'Note']
    };

    // Personality dial: 1–5 (1 = off, 5 = max). Number label + blurb + a sample reply per
    // level, bilingual — the sample uses a workout-PR moment so the tone escalation is obvious.
    var PERSONALITY_LEVELS = [
        {
            value: '1',
            en: { label: '1', blurb: 'Off — plain and neutral.',        ex: 'Logged. New squat PR: 140 kg.' },
            da: { label: '1', blurb: 'Fra — neutral og enkel.',         ex: 'Noteret. Ny squat-rekord: 140 kg.' }
        },
        {
            value: '2',
            en: { label: '2', blurb: 'A faint touch of character.',      ex: 'Nice — new squat PR, 140 kg.' },
            da: { label: '2', blurb: 'Et svagt strejf af personlighed.', ex: 'Flot — ny squat-rekord, 140 kg.' }
        },
        {
            value: '3',
            en: { label: '3', blurb: 'A balanced amount of personality.', ex: 'Solid! New squat PR at 140 kg 💪' },
            da: { label: '3', blurb: 'Afbalanceret personlighed.',        ex: 'Stærkt! Ny squat-rekord på 140 kg 💪' }
        },
        {
            value: '4',
            en: { label: '4', blurb: 'Clearly characterful.',           ex: "Yesss, 140 kg squat — that's a PR! 🔥" },
            da: { label: '4', blurb: 'Tydelig personlighed.',           ex: 'Yes, 140 kg squat — det er rekord! 🔥' }
        },
        {
            value: '5',
            en: { label: '5', blurb: 'Full-on, all the energy.',        ex: "LET'S GOOO! 140 kg squat, NEW PR — absolute unit! 🔥💪" },
            da: { label: '5', blurb: 'Fuld knald på, al energien.',      ex: 'KOM SÅ! 140 kg squat, NY REKORD — din maskine! 🔥💪' }
        }
    ];

    // Visual themes. The palettes live in styles.css ([data-theme="…"]); these entries
    // drive the picker swatches + the browser theme-color. Keep ids in sync with the CSS
    // and with UserSettings::THEMES on the server. `dark` marks the looks device dark mode may use
    // (keep in step with UserSettings::DARK_THEMES).
    var THEMES = [
        { id: 'aurora',   label: 'Aurora',   bg: '#0f172a', panel: '#16233f', accent: '#38bdf8', text: '#e6edf7', radius: 14, dark: true },
        { id: 'noir',     label: 'Noir',     bg: '#141414', panel: '#242424', accent: '#e0a24e', text: '#eaeaea', radius: 10, dark: true },
        { id: 'paper',    label: 'Paper',    bg: '#f5f5f4', panel: '#ffffff', accent: '#2563eb', text: '#1c1c1c', radius: 10, dark: false },
        { id: 'lavender', label: 'Lavender', bg: '#f3f0fb', panel: '#faf8ff', accent: '#8b5cf6', text: '#2e2545', radius: 16, dark: false },
        { id: 'blush',    label: 'Blush',    bg: '#fdf2f6', panel: '#fffafc', accent: '#ec4899', text: '#3d2233', radius: 18, dark: false },
        { id: 'disco',    label: 'Disco',    bg: '#0d0221', panel: '#2a0e52', accent: '#ff2d95', text: '#ffe9ff', radius: 20, dark: true }
    ];
    // The saved choice is a look's id, or 'auto' = follow the device's light/dark setting (which an iPhone
    // can itself switch at sunset), using the chosen light look by day and the chosen dark look at night.
    var THEME_KEY = 'kachow-theme';
    var THEME_DARK_KEY = 'kachow-theme-dark';
    var THEME_LIGHT_KEY = 'kachow-theme-light';

    function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
    function themeById(id) { return THEMES.filter(function (x) { return x.id === id; })[0] || null; }

    // The look in use right now (the CSS attribute) — for 'auto', whichever look the device's mode picked.
    function currentTheme() {
        return document.documentElement.getAttribute('data-theme') || lsGet(THEME_KEY) || 'aurora';
    }
    // What the user chose: a look's id or 'auto'.
    function themeChoice() {
        var c = lsGet(THEME_KEY);
        return c === 'auto' || themeById(c) ? c : currentTheme();
    }
    // The looks 'auto' uses (a stored value of the wrong kind falls back to the default of its kind).
    function themePair() {
        var d = themeById(lsGet(THEME_DARK_KEY)), l = themeById(lsGet(THEME_LIGHT_KEY));
        return { dark: d && d.dark ? d.id : 'aurora', light: l && !l.dark ? l.id : 'paper' };
    }
    function systemDark() {
        return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    }

    function saveSetting(key, value) {
        fetch('/api/settings.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ key: key, value: value })
        }).catch(function () { /* non-fatal — localStorage already holds it */ });
    }

    // Apply a choice everywhere: set the CSS attribute, cache the choice (instant on next load),
    // sync the browser chrome colour, and (when save) persist server-side for other devices.
    function applyTheme(choice, save) {
        var auto = choice === 'auto';
        var pair = themePair();
        var t = themeById(auto ? (systemDark() ? pair.dark : pair.light) : choice) || THEMES[0];
        var set = function () { document.documentElement.setAttribute('data-theme', t.id); };
        if (save && document.documentElement.getAttribute('data-theme') !== t.id) fxThemeChange(set);   // chosen by the user: it spreads from the tap
        else set();
        lsSet(THEME_KEY, auto ? 'auto' : t.id);
        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', t.bg);
        if (save) saveSetting('theme', auto ? 'auto' : t.id);
    }

    // Choose the look 'auto' uses at night ('dark') or by day ('light').
    function setThemePair(kind, id, save) {
        lsSet(kind === 'dark' ? THEME_DARK_KEY : THEME_LIGHT_KEY, id);
        if (save) saveSetting(kind === 'dark' ? 'theme_dark' : 'theme_light', id);
        if (themeChoice() === 'auto') applyTheme('auto', false);
    }

    // The device flips between light and dark (sunset, or the user toggles it): follow it live.
    (function followDevice() {
        if (!window.matchMedia) return;
        var mq = window.matchMedia('(prefers-color-scheme: dark)');
        var onChange = function () { if (lsGet(THEME_KEY) === 'auto') applyTheme('auto', false); };
        if (mq.addEventListener) mq.addEventListener('change', onChange);
        else if (mq.addListener) mq.addListener(onChange);
    })();

    // A theme change made from chat arrives as an appearance card — apply it now. (Cards reopened from
    // history never do, so an old card can't flip the look back.)
    function applyAppearanceFromCard(card) {
        if (!card || card.kind !== 'appearance') return;
        if (card.theme_dark) lsSet(THEME_DARK_KEY, card.theme_dark);
        if (card.theme_light) lsSet(THEME_LIGHT_KEY, card.theme_light);
        if (card.theme) applyTheme(card.theme, false);
    }

    function openAppearanceCard() {
        var p = themePair();
        presentCard({ kind: 'appearance', theme: themeChoice(), theme_dark: p.dark, theme_light: p.light });
    }

    function cardIconFor(card) {
        return (CARD_TITLES[card.kind] || [])[0] || 'folder';
    }

    function cardTitleFor(card) {
        var base = (CARD_TITLES[card.kind] || [])[1] || (card.title || 'Card');
        // Attribute a connected person's card (e.g. "Progression · Alex").
        if (card.person && card.person.name) return base + ' · ' + card.person.name;
        return base;
    }

    function cardSubFor(card) {
        if (card.kind === 'training_program') {
            var nw = (card.weeks || []).length;
            return nw + daText(nw === 1 ? ' week' : ' weeks', nw === 1 ? ' uge' : ' uger');
        }
        if (card.kind === 'appearance') {
            if (card.theme === 'auto') return daText('Match device', 'Følg enheden');
            var th = THEMES.filter(function (t) { return t.id === (card.theme || currentTheme()); })[0];
            return th ? th.label : '';
        }
        // Minimised header = the card's one-line answer, so it's useful without opening.
        if ((card.kind === 'work_hours' || card.kind === 'work_chart') && card.total) {
            return card.total + (card.range ? ' · ' + card.range : '');
        }
        if (card.kind === 'cycle' && card.has_data) {
            return (card.season_label || '') + ' · ' + daText('day ', 'dag ') + card.cycle_day;
        }
        if (card.kind === 'weather' && card.current && card.current.temp_c != null) {
            return Math.round(card.current.temp_c) + '°';
        }
        if (card.kind === 'chart' && card.title) return card.title;
        if (card.kind === 'power_prices' && card.hours && card.hours.length) {
            var pi = card.now_index != null ? card.now_index : 0;
            return powerFmt(card.hours[pi].t) + ' kr/kWh';
        }
        if (card.kind === 'calendar_month' && card.view && card.view !== 'month') return card.title || '';
        if (card.kind === 'calendar_month' && card.month) {
            var mf = new Date(card.month + '-01T12:00:00');
            return isNaN(mf) ? (card.title || '') : mf.toLocaleDateString(daText('en-GB', 'da-DK'), { month: 'long', year: 'numeric' });
        }
        if (card.kind === 'dev_ideas' && card.counts) {
            return (card.counts.new || 0) + ' ' + devStatusLabel('new').toLowerCase() + ' · '
                + (card.counts.in_progress || 0) + ' ' + devStatusLabel('in_progress').toLowerCase();
        }
        if (card.kind === 'scheduled_tasks') {
            var on = (card.items || []).filter(function (t) { return t.status === 'active'; }).length;
            var off = (card.items || []).filter(function (t) { return t.status === 'paused'; }).length;
            var q = (card.requests || []).length;
            return (q ? q + ' ' + daText('waiting for you', 'venter på dig') + ' · ' : '') + on + ' ' + daText('active', 'aktive') + (off ? ' · ' + off + ' ' + daText('paused', 'på pause') : '');
        }
        if (card.kind === 'places') {
            var pc = card.count != null ? card.count : (card.places || []).length;
            return pc + ' ' + (pc === 1 ? daText('place', 'sted') : daText('places', 'steder'));
        }
        if (card.kind === 'location_day') {
            var ls = card.stats || {};
            return (card.title || '') + (ls.points ? ' · ' + ls.distance_km + ' km' : '');
        }
        if (card.kind === 'train') return card.empty ? '' : (card.progress.done + '/' + card.progress.total);
        if (card.kind === 'lists') {
            var ln = (card.lists || []).length;
            return ln + (ln === 1 ? ' list' : ' lists');
        }
        if (card.kind === 'shopping_list' && Array.isArray(card.items)) {
            var openN = card.items.filter(function (i) { return !i.done; }).length;   // hidden checked don't count
            return openN + (openN === 1 ? ' item' : ' items');
        }
        if (card.kind === 'reminders') {
            var wn = (card.open || []).length;
            return wn ? wn + daText(' waiting', ' venter') : daText('all done', 'alt klaret');
        }
        if (typeof card.remaining === 'number') return card.remaining + ' left';
        if (Array.isArray(card.items)) return card.items.length + (card.items.length === 1 ? ' item' : ' items');
        return '';
    }

    // What the user currently has open (dev idea #42), sent with each chat message so
    // the model can resolve an ambiguous reference ("add one for yesterday") to the
    // visible card without being told its name. Prefers the card's OWN title (e.g. a
    // named list like "Pakkeliste") over the generic per-kind label.
    function currentOpenView() {
        if (!panelCard || !panelCard.kind || !cardPanel || cardPanel.hidden) return null;
        return {
            kind:    panelCard.kind,
            title:   panelCard.title || cardTitleFor(panelCard),
            summary: cardSubFor(panelCard)
        };
    }

    function setPanelState(state) {
        if (!cardPanel) return;
        var was = cardPanel.getAttribute('data-state');
        cardPanel.setAttribute('data-state', state);
        if (state === 'open' && was === 'min') setTimeout(function () { liveNow(10000); }, 0);   // expanded from minimised: look at once (not twice in a row)
        var tgl = document.getElementById('cardPanelToggle');
        if (tgl) tgl.setAttribute('aria-label', state === 'min' ? 'Expand' : 'Minimise');
    }

    // The ⤢ button on the card panel: on a phone the card goes FULL SCREEN over the chat (and back); on desktop it widens the card
    // canvas over the chat rail (ws-focus-card). One icon/label for both.
    function isDesktopLayout() { return window.matchMedia && window.matchMedia('(min-width: 1024px)').matches; }
    function setExpandIcon(full) {
        var b = document.getElementById('cardPanelExpand');
        if (!b) return;
        var was = b.getAttribute('data-full');
        b.innerHTML = icon(full ? 'minimize-2' : 'maximize-2');
        if (was !== null && was !== String(!!full)) fxSpinIn(b.querySelector('svg'), full ? 90 : -90);
        b.setAttribute('data-full', String(!!full));
        b.setAttribute('aria-label', full ? daText('Back to the chat', 'Tilbage til chatten') : daText('Full screen', 'Fuld skærm'));
        b.title = b.getAttribute('aria-label');
    }
    function setPanelFull(on) {
        if (!cardPanel) return;
        if (on) { cardPanel.setAttribute('data-full', '1'); setPanelState('open'); }
        else cardPanel.removeAttribute('data-full');
        document.body.classList.toggle('card-full', !!on);
        setExpandIcon(!!on);
    }

    // A copy of the panel slides away over the spot it left, so closing is not a snap (the real panel is reset at once, nothing waits for the animation).
    function ghostClosePanel() {
        if (REDUCED || cardPanel.hidden || cardPanel.getAttribute('data-state') === 'hidden') return;
        try {
            var r = cardPanel.getBoundingClientRect();
            if (r.width < 40 || r.height < 20) return;
            var full = cardPanel.getAttribute('data-full') === '1';
            var g = cardPanel.cloneNode(true);
            g.removeAttribute('id');
            Array.prototype.forEach.call(g.querySelectorAll('[id]'), function (n) { n.removeAttribute('id'); });
            g.style.cssText = 'position:fixed;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;margin:0;z-index:150;pointer-events:none;';
            document.body.appendChild(g);
            var a = g.animate([{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(' + (full ? 60 : 24) + 'px)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' });
            a.onfinish = a.oncancel = function () { g.remove(); };
        } catch (e) { /* no animation, the panel just closes */ }
    }

    function hidePanel() {
        if (!cardPanel) return;
        ghostClosePanel();
        setPanelFull(false);
        cardPanel.hidden = true;
        setPanelState('hidden');
        cardPanelBody.innerHTML = '';
        panelKind = null;
        panelCard = null;
        // On desktop the panel is a permanent column (CSS keeps it visible even when
        // "hidden"); reset the header so a cleared column reads as the neutral empty
        // state rather than a stale card title.
        if (cardPanelTitle) cardPanelTitle.textContent = 'Workspace';
        if (cardPanelSub) cardPanelSub.textContent = '';
        renderRail();
    }

    function flashPanel() {
        if (!cardPanel) return;
        cardPanel.classList.remove('cp-flash');
        void cardPanel.offsetWidth;          // reflow so the animation can retrigger
        cardPanel.classList.add('cp-flash');
    }

    // Draw a card into the panel instead of the message stream. Every renderX()
    // appends its node via messages.appendChild(); we briefly redirect that to the
    // panel body, so none of the ~16 renderers need to change. Interactive updates
    // (period toggles, checkboxes) mutate the card in place, so they keep working.
    // mode (from the server's card_mode): 'open' = show it; 'min' = the reply already answers,
    // so on a phone the card waits minimised (header summary, one tap away); undefined =
    // rail/notification opens, which keep the default behaviour below.
    // Cards opened from the rail / cards list remember the view you left them on (Hours on Month, Books on Year, a Day/Places tab …): leaving the card keeps its
    // last state under the key it was opened with, and opening it again brings that back (then re-reads it, so the data is current). Nothing of the assistant's own
    // answers is kept this way, so asking for something specific never replaces what the rail button opens.
    var leftCards = {}, panelMemKey = null, pendingMemKey = null;
    function memorable(card) { return !!card && !card.person && ['home', 'train'].indexOf(card.kind) === -1 && canFreshen(card); }
    function stashPanelCard() { if (panelMemKey && panelCard && memorable(panelCard)) leftCards[panelMemKey] = panelCard; }
    // One 'Plugs' card: a consumption card from the assistant (get_plug_power) opens the Plugs card on its consumption view instead of a second card of its own.
    function presentPlugsUse(card, mode) {
        fetch('/api/card.php?for=plug_profile', { credentials: 'same-origin' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (j) {
                if (!j || !j.card || j.card.kind !== 'plug_profile') { presentCard(card, mode, true); return; }
                var pc = j.card;
                pc.use = card;
                plugProfSel.view = 'use'; plugProfSel.sel = null;
                plugUseSt.period = card.period || 'today'; plugUseSt.data = card;
                presentCard(pc, mode);
            })
            .catch(function () { presentCard(card, mode, true); });
    }
    function presentCard(card, mode, asIs) {
        if (!card || !card.kind) return;
        if (!cardPanel) { renderCard(card); return; }   // graceful fallback
        if (card.kind === 'plug_power' && !asIs && !card.setup && (card.plugs || []).length) { presentPlugsUse(card, mode); return; }
        if (panelCard && panelCard !== card) stashPanelCard();
        panelMemKey = pendingMemKey; pendingMemKey = null;

        var sameKind = (panelKind === card.kind);
        var hadCard  = !!panelCard;   // false while only the "Loading…" placeholder was up (it already sets panelKind)
        var wasMin   = cardPanel.getAttribute('data-state') === 'min';
        var swap     = fxCardSwapStart(card.kind, panelKind, sameKind && hadCard);   // the old card slides away (38-motion.js)
        var morph    = sameKind && hadCard ? fxMorphSnap() : null;                   // the same kind of card again: only what changed moves

        cardPanelBody.innerHTML = '';
        cardPanel.hidden = false;   // visible before drawing, so charts can measure the panel
        var orig = messages.appendChild;
        messages.appendChild = function (node) { return cardPanelBody.appendChild(node); };
        try {
            renderCard(card);
        } finally {
            messages.appendChild = orig;   // restore the real method no matter what
        }

        if (morph) fxMorph(morph);
        panelKind = card.kind;
        panelCard = card;
        recordRailCard(card);
        renderRail();
        setIconText(cardPanelTitle, cardIconFor(card), cardTitleFor(card));
        cardPanelSub.textContent   = cardSubFor(card);
        cardPanel.hidden = false;
        fxCardSwapEnd(swap);
        // Desktop keeps the card column open. On a phone: an explicit 'open' wins; 'min'
        // prepares it minimised; otherwise respect a deliberate minimise only when the SAME
        // card refreshes — a new kind (or a reopened panel) pops open so you see what changed.
        var desktop = window.matchMedia && window.matchMedia('(min-width: 1024px)').matches;
        if (mode === 'open' || desktop) {
            setPanelState('open');
        } else if (mode === 'min' || (sameKind && wasMin)) {
            setPanelState('min');
        } else {
            setPanelState('open');
        }
        // Train, the timer and Home (the floor plan wants the room) open full screen (a phone: over the chat; desktop: over the chat rail). Coming back to the same
        // card (a refresh) leaves whatever the user chose.
        if ((!sameKind || !hadCard) && (card.kind === 'train' || card.kind === 'workout_timer' || card.kind === 'home') && mode !== 'min') {
            if (isDesktopLayout()) {
                var wsEl = document.getElementById('workspace');
                if (wsEl) { wsEl.classList.add('ws-focus-card'); setExpandIcon(true); }
            } else {
                setPanelFull(true);
            }
        }
        flashPanel();
        // Every card open (fresh from chat, from the rail, reopened) re-fetches a card that's known to
        // go stale (shopping list, books, work hours …) so you never land on an old snapshot — on a phone
        // too. No-ops for kinds freshenPanelCard doesn't cover.
        freshenPanelCard();
    }


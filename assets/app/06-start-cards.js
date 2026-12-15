    // ---- Start cards: the cards the user picked (setting home_cards) open at the start screen and replace the rail's default staples ----
    function cardFromUrl(url, pick) {
        return function () {
            return fetch(url, { credentials: 'same-origin' })
                .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('load failed')); })
                .then(function (j) { return pick ? pick(j) : (j && j.card); });
        };
    }
    // A card endpoint's answer, or a failure the picker can show ("no mail account yet") instead of opening nothing.
    function cardOrFail(j) {
        if (j && j.card) return j.card;
        throw new Error((j && j.error) || 'no card');
    }
    function postJson(url, body) {
        return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) })
            .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('load failed')); })
            .then(cardOrFail);
    }
    var HOME_CARDS = {
        work_hours:      { kind: 'work_hours',      icon: 'clock',         en: "Today's hours",   da: 'Dagens timer',   load: cardFromUrl('/api/card.php?for=work_hours', function (j) { return j && j.card; }) },
        work_week:       { kind: 'work_hours',      icon: 'chart-column',  en: 'Last week',       da: 'Sidste uge',     load: cardFromUrl('/api/card.php?for=work_week', function (j) { return j && j.card; }) },
        work_log:        { kind: 'work_log',        icon: 'notebook-pen',  en: 'Work log',        da: 'Arbejdslog',     load: cardFromUrl('/api/card.php?for=work_log', function (j) { return j && j.card; }) },
        location:        { kind: 'location_day',    icon: 'map-pin',       en: 'Location',        da: 'Lokation',       load: function () { return fetchLocationDay(locToday()).then(function (j) { return j && j.card; }); } },
        calendar:        { kind: 'calendar_month',  icon: 'calendar',      en: 'Calendar',        da: 'Kalender',       load: function () { var v = calSavedView(); return cardFromUrl(v === 'month' ? '/api/calendar-month.php' : calLoadUrl(v, ''))(); } },
        cycle:           { kind: 'cycle',           icon: 'moon',          en: 'Cycle',           da: 'Cyklus',         load: cardFromUrl('/api/card.php?for=cycle', function (j) { return j && j.card; }) },
        books:           { kind: 'bookkeeping',     icon: 'book-open',     en: 'Books',           da: 'Regnskab',       load: cardFromUrl('/api/books.php?granularity=quarter&offset=0') },
        moms:            { kind: 'moms',            icon: 'percent',       en: 'Moms',            da: 'Moms',           load: cardFromUrl('/api/moms.php?offset=0') },
        cash:            { kind: 'cash',            icon: 'landmark',      en: 'Cash',            da: 'Kontanter',      load: cardFromUrl('/api/cash.php') },
        pl:              { kind: 'pl',              icon: 'trending-up',   en: 'P&L',             da: 'Resultat',       load: cardFromUrl('/api/pl.php?granularity=year&offset=0') },
        mileage:         { kind: 'mileage',         icon: 'car',           en: 'Mileage',         da: 'Kørsel',         load: cardFromUrl('/api/mileage.php?offset=0') },
        scheduled_tasks: { kind: 'scheduled_tasks', icon: 'repeat',        en: 'Routines & tasks', da: 'Rutiner og opgaver', load: cardFromUrl('/api/scheduled-tasks.php') },
        feedback:        { kind: 'feedback',        icon: 'wrench',        en: 'Reports',         da: 'Rapporter',      load: cardFromUrl('/api/feedback.php') },
        home:            { kind: 'home',            icon: 'house',         en: 'Home',            da: 'Hjem',           load: function () { return Promise.resolve({ kind: 'home', title: 'Home' }); } },
        reminders:       { kind: 'reminders',      icon: 'alarm-clock',   en: 'Reminders',       da: 'Påmindelser',    load: cardFromUrl('/api/reminders.php', cardOrFail) },
        weather:         { kind: 'weather',        icon: 'cloud-sun',     en: 'Weather',         da: 'Vejr',           load: cardFromUrl('/api/card.php?for=weather', cardOrFail) },
        places:          { kind: 'places',         icon: 'map',           en: 'Places',          da: 'Steder',         load: function () { return postJson('/api/places.php', { action: 'list' }); } },
        inbox:           { kind: 'email_list',     icon: 'inbox',         en: 'Inbox',           da: 'Indbakke',       load: cardFromUrl('/api/email-list.php?limit=20', cardOrFail) },
        train:           { kind: 'train',          icon: 'dumbbell',      en: 'Train',           da: 'Træning',        load: cardFromUrl('/api/train.php', cardOrFail) },
        training_program: { kind: 'training_program', icon: 'clipboard-list',    en: 'Training programme', da: 'Træningsprogram', load: cardFromUrl('/api/card.php?for=training_program', cardOrFail) },
        progression:     { kind: 'progression',    icon: 'chart-line',   en: 'Progress',        da: 'Fremgang',       load: function () { return postJson('/api/workout-progress.php', {}); } },
        plug_profile:    { kind: 'plug_profile',   icon: 'plug',           en: 'Plugs', da: 'Stikkontakter', load: cardFromUrl('/api/card.php?for=plug_profile', cardOrFail) },
        power_prices:    { kind: 'power_prices',   icon: 'zap',           en: 'Power prices',    da: 'Elpriser',       load: cardFromUrl('/api/card.php?for=power_prices', cardOrFail) },
        settings:        { kind: 'settings',       icon: 'settings',      en: 'Settings',        da: 'Indstillinger',  load: cardFromUrl('/api/settings.php?card=1', cardOrFail) },
        appearance:      { kind: 'appearance',     icon: 'palette',       en: 'Appearance',      da: 'Udseende',       load: function () { var p = themePair(); return Promise.resolve({ kind: 'appearance', theme: themeChoice(), theme_dark: p.dark, theme_light: p.light }); } },
        lists:           { kind: 'lists',          icon: 'list-checks',   en: 'Lists',           da: 'Lister',         load: cardFromUrl('/api/shopping-list.php?all=1') },
        recruiter:       { kind: 'recruiter',       icon: 'briefcase',          en: 'Recruiter',       da: 'Rekruttering',   load: cardFromUrl('/api/recruiter.php') },
        dev_ideas:       { kind: 'dev_ideas',       icon: 'lightbulb',     en: 'Dev ideas',       da: 'Udviklingsidéer', load: cardFromUrl('/api/dev-ideas.php') },
        timer:           { kind: 'workout_timer',   icon: 'timer',         en: 'Timer',           da: 'Timer',          load: function () { return Promise.resolve({ kind: 'workout_timer' }); } },
        loan_pack:       { kind: 'loan_pack',       icon: 'package',     en: 'Regnskabspakke',  da: 'Regnskabspakke', load: cardFromUrl('/api/loanpack.php') }
    };
    // The "All cards" list is shown in these groups (key lists must name HOME_CARDS keys; anything unlisted still shows, last).
    var CARD_GROUPS = [
        ['Work', 'Arbejde', ['work_hours', 'work_week', 'work_log']],
        ['Day', 'Dagen', ['calendar', 'reminders', 'lists', 'location', 'places', 'inbox', 'cycle', 'timer']],
        ['Training', 'Træning', ['train', 'training_program', 'progression']],
        ['Books', 'Regnskab', ['books', 'moms', 'cash', 'pl', 'mileage', 'loan_pack']],
        ['Assistant', 'Assistent', ['scheduled_tasks', 'home', 'power_prices', 'plug_profile', 'settings', 'appearance', 'feedback', 'recruiter', 'dev_ideas']]
    ];
    var HOME_CARD_ORDER = ['work_hours', 'work_week', 'work_log', 'calendar', 'reminders', 'lists', 'location', 'places', 'inbox', 'cycle', 'timer', 'train', 'training_program', 'progression', 'books', 'moms', 'cash', 'pl', 'mileage', 'loan_pack', 'scheduled_tasks', 'home', 'power_prices', 'plug_profile', 'settings', 'appearance', 'feedback', 'recruiter', 'dev_ideas'];
    HOME_CARD_ORDER = HOME_CARD_ORDER.filter(function (k) { return HOME_CARDS[k]; });   // a key without a card can never break the pickers
    var homeCards = [];             // the chosen keys, in order ([] = the default rail, nothing opened at start)
    var homeCardsReady = null;      // resolves with homeCards once the saved setting is read

    function cleanHomeCards(list) {
        var out = [];
        (list || []).forEach(function (k) { if (k === 'plug_power') k = 'plug_profile'; if (HOME_CARDS[k] && out.indexOf(k) === -1) out.push(k); });   // the plug power card is part of 'Plugs' now
        return out;
    }
    // The start-card picker's list (checkbox + order per row), shared by the ☰ menu modal and the chat card:
    // state.chosen is the ordered keys; every change calls rerender().
    function fillHomeCardsList(list, state, rerender) {
        list.innerHTML = '';
        var rest = HOME_CARD_ORDER.filter(function (k) { return state.chosen.indexOf(k) === -1; });
        state.chosen.concat(rest).forEach(function (k) {
            var on = state.chosen.indexOf(k) !== -1;
            var c = HOME_CARDS[k];
            var li = document.createElement('li');
            li.className = 'hc-row' + (on ? ' is-on' : '');
            var cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = on;
            cb.id = 'hc-' + list.id + '-' + k;
            cb.addEventListener('change', function () {
                if (cb.checked) {
                    state.chosen.push(k);
                } else state.chosen = state.chosen.filter(function (x) { return x !== k; });
                rerender();
            });
            var lab = document.createElement('label');
            lab.htmlFor = cb.id;
            lab.innerHTML = icon(c.icon, 'ic-lead') + progEsc(daText(c.en, c.da)) + (on && state.chosen[0] === k ? ' <small>' + progEsc(daText('opens at start', 'åbner ved start')) + '</small>' : '');
            li.appendChild(cb);
            li.appendChild(lab);
            if (on) {
                var i = state.chosen.indexOf(k);
                [['↑', -1], ['↓', 1]].forEach(function (d) {
                    var b = document.createElement('button');
                    b.type = 'button';
                    b.className = 'hc-move';
                    b.textContent = d[0];
                    b.setAttribute('aria-label', d[1] < 0 ? daText('Move up', 'Flyt op') : daText('Move down', 'Flyt ned'));
                    b.disabled = i + d[1] < 0 || i + d[1] >= state.chosen.length;
                    b.addEventListener('click', function () {
                        var t = state.chosen[i + d[1]]; state.chosen[i + d[1]] = state.chosen[i]; state.chosen[i] = t;
                        rerender();
                    });
                    li.appendChild(b);
                });
            }
            list.appendChild(li);
        });
    }
    // Saves the start cards (same setting on every device) and applies them to the rail; calls done(ok, message).
    function saveHomeCards(value, done) {
        fetch('/api/settings.php', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
            body: JSON.stringify({ key: 'home_cards', value: value })
        })
            .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
            .then(function (r) {
                if (!r.ok || !r.j || !r.j.ok) { done(false, (r.j && r.j.error) || daText('Could not save.', 'Kunne ikke gemme.')); return; }
                homeCards = cleanHomeCards(String(r.j.value || '').split(','));
                renderRail();
                refreshStartTiles();
                done(true, homeCards.length ? daText('Start cards saved.', 'Startkort gemt.') : daText('Back to the default.', 'Tilbage til standard.'));
            })
            .catch(function () { done(false, daText('Network error.', 'Netværksfejl.')); });
    }
    function openHomeCard(key, mode) {
        var c = HOME_CARDS[key];
        if (!c) return Promise.resolve();
        var mem = 'home:' + key; stashPanelCard(); var left = leftCards[mem];
        if (left && left.kind === c.kind && memorable(left)) { openSeq++; pendingMemKey = mem; presentCard(left, mode); return Promise.resolve(); }
        return openLoadedCard(c.kind, c.load(), mode, mem);
    }
    function railStaples() {
        if (!homeCards.length) return RAIL_STAPLES;
        return homeCards.map(function (k) {
            var c = HOME_CARDS[k];
            return { kind: c.kind, icon: c.icon, label: daText(c.en, c.da), open: function () { openHomeCard(k); } };
        });
    }
    function railStapleKinds() { return railStaples().map(function (s) { return s.kind; }); }

    function railInfo(card) {
        return { icon: cardIconFor(card), label: (CARD_TITLES[card.kind] || [])[1] || card.title || card.kind };
    }

    // A card that has to be fetched first opens its panel at once with a spinner, so a slow one (calendar, books …) never looks dead.
    function showPanelLoading(kind) {
        if (!cardPanel) return;
        var t = CARD_TITLES[kind] || [];
        stashPanelCard(); panelMemKey = null;
        fxCardLoading(kind, panelKind);   // the old card slides out (38-motion.js)
        cardPanelBody.innerHTML = '';
        var box = document.createElement('div');
        box.className = 'card-loading';
        box.innerHTML = '<span class="card-loading-spin" aria-hidden="true"></span>';
        var tx = document.createElement('span');
        tx.textContent = daText('Loading…', 'Henter…');
        box.appendChild(tx);
        cardPanelBody.appendChild(box);
        panelKind = kind;
        panelCard = null;
        setIconText(cardPanelTitle, t[0] || 'folder', t[1] || '');
        cardPanelSub.textContent = '';
        cardPanel.hidden = false;
        setPanelState('open');
        renderRail();
    }
    function showPanelLoadFailed() {
        if (!cardPanel || !cardPanelBody.querySelector('.card-loading')) return;
        cardPanelBody.innerHTML = '';
        var d = document.createElement('div');
        d.className = 'card-loading failed';
        d.textContent = daText('Could not load that card.', 'Kunne ikke hente kortet.');
        cardPanelBody.appendChild(d);
    }
    // Fetch a card (a promise of the card), showing the loading state meanwhile.
    var openSeq = 0;
    function openLoadedCard(kind, promise, mode, memKey) {
        var mine = ++openSeq;                           // opening another card meanwhile: the slower answer is dropped
        if (mode !== 'min') showPanelLoading(kind);     // a phone's start card stays minimised, nothing to show yet
        return promise.then(function (card) {
            if (mine !== openSeq) return;
            pendingMemKey = memKey || null;
            if (card && card.kind) presentCard(card, mode); else showPanelLoadFailed();
        }).catch(function () { if (mine === openSeq) showPanelLoadFailed(); });
    }
    function openFetchedCard(kind, url) {
        var key = 'fetch:' + kind; stashPanelCard(); var left = leftCards[key];
        if (left && memorable(left)) { openSeq++; pendingMemKey = key; presentCard(left); return; }
        openLoadedCard(kind, fetch(url, { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (j) { return j && j.card; }), undefined, key);
    }

    function openBooksFresh() { openFetchedCard('bookkeeping', '/api/books.php?granularity=quarter&offset=0'); }
    function openMomsFresh() { openFetchedCard('moms', '/api/moms.php?offset=0'); }
    function openCashFresh() { openFetchedCard('cash', '/api/cash.php'); }
    function openPlFresh() { openFetchedCard('pl', '/api/pl.php?granularity=year&offset=0'); }
    function openMileageFresh() { openFetchedCard('mileage', '/api/mileage.php?offset=0'); }

    // The Location card flips between a Day and a Places view (kinds location_day / places): in the rail it is ONE entry.
    function railKind(kind) { return kind === 'places' ? 'location_day' : (kind === 'plug_power' ? 'plug_profile' : kind); }

    function recordRailCard(card) {
        if (!card || !card.kind) return;
        var kind = railKind(card.kind);
        if (railStapleKinds().indexOf(kind) !== -1) return;   // staples are pinned, not recents
        railRecents = railRecents.filter(function (r) { return r.kind !== kind; });  // dedupe by kind
        var info = railInfo({ kind: kind, title: card.title });
        railRecents.unshift({ kind: kind, icon: info.icon, label: info.label, card: card });
        if (railRecents.length > 6) railRecents = railRecents.slice(0, 6);
    }

    var openAllCards = function () { /* set by the cards sheet below */ };

    function renderRail() {
        var rail = document.getElementById('cardRail');
        if (!rail) return;
        rail.innerHTML = '';
        function railBtn(iconName, title, active, onClick) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'rail-btn' + (active ? ' is-active' : '');
            b.innerHTML = icon(iconName);
            b.title = title;
            b.setAttribute('aria-label', title);
            b.addEventListener('click', onClick);
            return b;
        }
        // Every card in one place — the desktop twin of the phone's cards button.
        rail.appendChild(railBtn('layout-grid', daText('All cards', 'Alle kort'), false, function (ev) { ev.stopPropagation(); openAllCards(); }));
        var sepTop = document.createElement('div'); sepTop.className = 'rail-sep'; rail.appendChild(sepTop);
        railStaples().forEach(function (s) {
            rail.appendChild(railBtn(s.icon, s.label, railKind(panelKind) === s.kind, s.open));
        });
        if (railRecents.length) {
            var sep = document.createElement('div'); sep.className = 'rail-sep'; rail.appendChild(sep);
            railRecents.forEach(function (r) {
                rail.appendChild(railBtn(r.icon, r.label, railKind(panelKind) === r.kind, function () {
                    presentCard(r.card);   // desktop-only rail — presentCard() itself now freshens
                }));
            });
        }
        fxRailActive();
    }

    renderRail();   // seed the rail with staples on load

    // The saved start cards (setting home_cards, same on every device).
    homeCardsReady = fetch('/api/settings.php', { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
            var raw = j && j.values && j.values.home_cards ? String(j.values.home_cards) : '';
            homeCards = cleanHomeCards(raw.split(','));
            if (homeCards.length) renderRail();
            refreshStartTiles();
            return homeCards;
        })
        .catch(function () { return []; });

    // Display polish: capitalise the first letter of a list item (æøå-aware),
    // without mutating the stored text (matching/dedup rely on the raw value).
    function capFirst(s) {
        s = (s == null ? '' : String(s));
        return s ? s.charAt(0).toLocaleUpperCase('da-DK') + s.slice(1) : s;
    }


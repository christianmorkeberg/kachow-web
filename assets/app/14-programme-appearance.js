    // Training programme card: a programme's weeks as chips, the chosen week's days with their exercises — for checking what the assistant saved
    // from a note. Read-only; changes go through the chat.
    // A preview of an export (timesheet / table): the printable page in a frame, with buttons to open it (print / save as PDF) and to download the CSV.
    function renderExportPreview(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card ep-card';
        var head = document.createElement('div');
        head.className = 'ep-head';
        var name = document.createElement('div');
        name.className = 'ep-name';
        name.textContent = card.title || daText('Export', 'Eksport');
        head.appendChild(name);
        var actions = document.createElement('div');
        actions.className = 'ep-actions';
        var pdf = document.createElement('button');
        pdf.type = 'button';
        pdf.className = 'ep-btn is-main';
        setIconText(pdf, 'file-down', 'PDF');
        pdf.addEventListener('click', function () { downloadUrl(card.pdf_url); });
        actions.appendChild(pdf);
        var open = document.createElement('a');
        open.className = 'ep-btn';
        open.href = card.print_url || '#';
        open.target = '_blank';
        open.rel = 'noopener';
        setIconText(open, 'file-text', daText('Open', 'Åbn'));
        actions.appendChild(open);
        var csv = document.createElement('button');
        csv.type = 'button';
        csv.className = 'ep-btn';
        csv.textContent = 'CSV';
        csv.addEventListener('click', function () { downloadUrl(card.csv_url); });
        actions.appendChild(csv);
        if (card.zip_url) {
            var zip = document.createElement('button');
            zip.type = 'button';
            zip.className = 'ep-btn';
            zip.textContent = daText('Receipts ZIP', 'Bilag (ZIP)');
            zip.addEventListener('click', function () { downloadUrl(card.zip_url); });
            actions.appendChild(zip);
        }
        head.appendChild(actions);
        wrap.appendChild(head);
        if (card.summary) {
            var sum = document.createElement('div');
            sum.className = 'ep-sum';
            sum.textContent = card.summary;
            wrap.appendChild(sum);
        }
        var frame = document.createElement('iframe');
        frame.className = 'ep-frame';
        frame.title = card.title || 'Export';
        frame.loading = 'lazy';
        frame.src = (card.print_url || '') + '&embed=1';
        wrap.appendChild(frame);
        messages.appendChild(wrap);
    }

    function renderTrainingProgram(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card tp-card';
        var p = card.program || {};
        var head = document.createElement('div');
        head.className = 'tp-head';
        var name = document.createElement('div');
        name.className = 'tp-name';
        name.textContent = p.name || card.title || daText('Programme', 'Program');
        head.appendChild(name);
        var pill = document.createElement('span');
        pill.className = 'sched-pill' + (p.status === 'active' ? '' : ' draft');
        pill.textContent = p.status === 'active' ? daText('Active', 'Aktiv') : daText('Archived', 'Arkiveret');
        if (!card.empty) head.appendChild(pill);
        wrap.appendChild(head);
        var meta = document.createElement('div');
        meta.className = 'tp-meta';
        meta.textContent = p.week_mode === 'relative'
            ? daText('Week 1, 2, 3 … from ', 'Uge 1, 2, 3 … fra ') + (p.start_date || '?') + (p.repeat_weeks ? daText(', repeats every ', ', gentages hver ') + p.repeat_weeks + daText(' weeks', '. uge') : '')
            : daText('Calendar weeks', 'Kalenderuger');
        if (!card.empty) wrap.appendChild(meta);

        var weeks = card.weeks || [];
        if (!weeks.length) {
            var empty = document.createElement('div');
            empty.className = 'prog-empty';
            empty.textContent = card.empty
                ? daText('No training programme yet. Paste yours in the chat and ask Kachow to save it.', 'Intet træningsprogram endnu. Indsæt dit i chatten, og bed Kachow gemme det.')
                : daText('No days in this programme yet.', 'Ingen dage i dette program endnu.');
            wrap.appendChild(empty);
            messages.appendChild(wrap);
            return;
        }
        var today = card.today || {};
        var sel = 0;
        weeks.forEach(function (w, i) { if (w.week === today.week) sel = i; });
        var chips = document.createElement('div');
        chips.className = 'tp-weeks';
        var body = document.createElement('div');
        body.className = 'tp-body';
        function weekLabel(w) { return (p.week_mode === 'relative' ? daText('Week ', 'Uge ') : daText('Wk ', 'Uge ')) + w.week; }
        function draw() {
            chips.innerHTML = '';
            weeks.forEach(function (w, i) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'tp-week' + (i === sel ? ' is-on' : '') + (w.week === today.week ? ' is-now' : '');
                b.textContent = weekLabel(w);
                b.addEventListener('click', function () { sel = i; draw(); });
                chips.appendChild(b);
            });
            body.innerHTML = '';
            var w = weeks[sel];
            w.days.forEach(function (d) {
                var row = document.createElement('div');
                row.className = 'tp-day' + (w.week === today.week && d.weekday === today.weekday ? ' is-today' : '');
                var h = document.createElement('div');
                h.className = 'tp-day-head';
                var dn = document.createElement('b');
                dn.textContent = daText(d.name, ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag'][d.weekday - 1] || d.name);
                h.appendChild(dn);
                if (d.title) { var tt = document.createElement('span'); tt.textContent = ' · ' + d.title; h.appendChild(tt); }
                if (p.shared && (p.people || []).length > 1) {
                    // Who the day is for: tap cycles Both → one person → the other → Both. Saved at once.
                    var ppl = p.people, cur = d.audience === null || d.audience === undefined ? 'both' : d.audience;
                    var ab = document.createElement('button'); ab.type = 'button'; ab.className = 'tp-aud';
                    var paint = function () {
                        var one = ppl.filter(function (x) { return x.id === cur; })[0];
                        ab.innerHTML = icon(one ? 'user' : 'users');
                        ab.appendChild(document.createTextNode(one ? one.first : daText('Both', 'Begge')));
                    };
                    paint();
                    ab.addEventListener('click', function () {
                        var order = ['both'].concat(ppl.map(function (x) { return x.id; }));
                        var nxt = order[(order.indexOf(cur) + 1) % order.length];
                        ab.disabled = true;
                        fetch('/api/train.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
                            body: JSON.stringify({ action: 'audience', program_id: p.id, week: w.week, year: w.year, weekday: d.weekday, audience: nxt }) })
                            .then(function (r) { return r.json().catch(function () { return {}; }); })
                            .then(function (j) {
                                ab.disabled = false;
                                if (j && j.ok) { cur = nxt; d.audience = nxt === 'both' ? null : nxt; paint(); }
                                else toast((j && j.error) || daText('That did not work.', 'Det virkede ikke.'));
                            })
                            .catch(function () { ab.disabled = false; toast(daText('Network error.', 'Netværksfejl.')); });
                    });
                    h.appendChild(ab);
                }
                row.appendChild(h);
                var ul = document.createElement('ul');
                (d.items || []).forEach(function (it) { var li = document.createElement('li'); li.textContent = it; ul.appendChild(li); });
                row.appendChild(ul);
                if (d.note) { var nt = document.createElement('div'); nt.className = 'tp-note'; nt.textContent = d.note; row.appendChild(nt); }
                body.appendChild(row);
            });
        }
        wrap.appendChild(chips);
        wrap.appendChild(body);
        draw();
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    // Start-cards card (chat): pick which cards open at start and stay one tap away, and in what order.
    function renderHomeCards(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card homecards-card';
        var intro = document.createElement('div');
        intro.className = 'persona-intro';
        intro.textContent = daText('Pick the cards you want — changes save by themselves. The first opens when the app starts; the rest stay one tap away.',
            'Vælg de kort du vil have — ændringer gemmes af sig selv. Det første åbner når appen starter; resten er et tryk væk.');
        wrap.appendChild(intro);
        var list = document.createElement('ul');
        list.className = 'hc-list';
        list.id = 'hcc' + Date.now();
        wrap.appendChild(list);
        var state = { chosen: cleanHomeCards(card.chosen || []) };
        var status = document.createElement('span');
        status.className = 'set-status';
        var saveTimer = null;
        // Every tick / reorder saves by itself (a moment after the last change); there is no Save button.
        function onChange() {
            draw();
            clearTimeout(saveTimer);
            status.className = 'set-status';
            status.textContent = '…';
            saveTimer = setTimeout(function () {
                saveHomeCards(state.chosen.join(','), function (ok, msg) {
                    status.className = 'set-status ' + (ok ? 'is-ok' : 'is-err');
                    status.textContent = ok ? daText('Saved', 'Gemt') : msg;
                });
            }, 500);
        }
        function draw() { fillHomeCardsList(list, state, onChange); card.chosen = state.chosen.slice(); }
        draw();
        var actions = document.createElement('div');
        actions.className = 'sched-actions';
        var reset = document.createElement('button');
        reset.type = 'button';
        reset.className = 'sched-btn';
        reset.textContent = daText('Back to default', 'Tilbage til standard');
        reset.addEventListener('click', function () {
            clearTimeout(saveTimer);
            reset.disabled = true;
            saveHomeCards('', function (ok, msg) {
                reset.disabled = false;
                status.className = 'set-status ' + (ok ? 'is-ok' : 'is-err');
                status.textContent = ok ? daText('Saved', 'Gemt') : msg;
                if (ok) { state.chosen = []; draw(); }
            });
        });
        actions.appendChild(reset);
        actions.appendChild(status);
        wrap.appendChild(actions);
        wrap.appendChild(shortcutBox());
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    // "Home-screen shortcut": pick a card, get a link that opens the app straight on it. On iPhone: open the link in Safari →
    // Share → Add to Home Screen (it gets its own icon); on Android the same, or long-press the app icon for the built-in ones.
    function shortcutBox() {
        var box = document.createElement('details');
        box.className = 'hc-shortcut';
        var sum = document.createElement('summary');
        sum.textContent = daText('Home-screen shortcut', 'Genvej på hjemmeskærmen');
        box.appendChild(sum);
        var row = document.createElement('div');
        row.className = 'hc-sc-row';
        var sel = document.createElement('select');
        sel.className = 'hc-sc-select';
        HOME_CARD_ORDER.forEach(function (k) {
            var o = document.createElement('option');
            o.value = k;
            o.textContent = daText(HOME_CARDS[k].en, HOME_CARDS[k].da);
            sel.appendChild(o);
        });
        var link = document.createElement('input');
        link.type = 'text';
        link.readOnly = true;
        link.className = 'hc-sc-link';
        function url() { return location.origin + '/?open=' + encodeURIComponent(sel.value); }
        function sync() { link.value = url(); }
        sel.addEventListener('change', sync);
        sync();
        var copy = document.createElement('button');
        copy.type = 'button';
        copy.className = 'sched-btn';
        copy.textContent = daText('Copy link', 'Kopiér link');
        copy.addEventListener('click', function () {
            function done() { toast(daText('Link copied', 'Link kopieret')); }
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url()).then(done, function () { link.select(); });
            else { link.select(); try { document.execCommand('copy'); done(); } catch (e) { /* the text is selected */ } }
        });
        var open = document.createElement('a');
        open.className = 'sched-btn';
        open.target = '_blank';
        open.rel = 'noopener';
        open.textContent = daText('Open', 'Åbn');
        function syncOpen() { open.href = url(); }
        sel.addEventListener('change', syncOpen);
        syncOpen();
        row.appendChild(sel);
        row.appendChild(link);
        row.appendChild(copy);
        row.appendChild(open);
        box.appendChild(row);
        var how = document.createElement('div');
        how.className = 'persona-intro';
        how.textContent = daText('iPhone: open the link in Safari → Share → Add to Home Screen. Android: the browser menu → Add to Home screen (or long-press the Kachow icon for the built-in shortcuts).',
            'iPhone: åbn linket i Safari → Del → Føj til hjemmeskærm. Android: browsermenuen → Føj til startskærm (eller hold fingeren på Kachow-ikonet for de indbyggede genveje).');
        box.appendChild(how);
        return box;
    }

    // Appearance picker card: "Match my device" (light by day, dark at night) or one fixed look. Each swatch
    // mimics its theme (bg + a panel chip with accent dot + text bar, and its corner rounding), so you can see
    // the look before committing. With the switch on there are two pickers — the look for light mode and the
    // look for dark mode; off, one picker with all six.
    function renderAppearance(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card appearance-card';

        var intro = document.createElement('div');
        intro.className = 'persona-intro';
        intro.textContent = daText('Pick a look — tap to apply it instantly.',
            'Vælg et udseende — tryk for at anvende det med det samme.');
        wrap.appendChild(intro);

        var box = document.createElement('div');
        box.className = 'theme-box';
        wrap.appendChild(box);

        var pair = { dark: card.theme_dark || themePair().dark, light: card.theme_light || themePair().light };
        var auto = (card.theme || themeChoice()) === 'auto';

        function syncSub() {
            card.theme = auto ? 'auto' : currentTheme();
            card.theme_dark = pair.dark;
            card.theme_light = pair.light;
            if (cardPanelSub && panelKind === 'appearance') cardPanelSub.textContent = cardSubFor(card);
        }

        function swatch(t, on, onPick) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'theme-opt' + (on ? ' is-on' : '');
            b.style.background = t.bg;
            b.style.borderRadius = Math.max(8, Math.min(t.radius, 16)) + 'px';
            var panel = document.createElement('span');
            panel.className = 'theme-pv-panel';
            panel.style.background = t.panel;
            panel.style.borderRadius = Math.round(t.radius / 2) + 'px';
            var dot = document.createElement('span');
            dot.className = 'theme-pv-dot';
            dot.style.background = t.accent;
            var bar = document.createElement('span');
            bar.className = 'theme-pv-bar';
            bar.style.background = t.text;
            panel.appendChild(dot);
            panel.appendChild(bar);
            b.appendChild(panel);
            var name = document.createElement('span');
            name.className = 'theme-name';
            name.style.color = t.text;
            name.textContent = t.label;
            b.appendChild(name);
            b.addEventListener('click', onPick);
            return b;
        }

        function group(headText, themes, selectedId, onPick) {
            var head = document.createElement('div');
            head.className = 'theme-group-head';
            head.textContent = headText;
            box.appendChild(head);
            var grid = document.createElement('div');
            grid.className = 'theme-grid';
            themes.forEach(function (t) { grid.appendChild(swatch(t, t.id === selectedId, function () { onPick(t); })); });
            box.appendChild(grid);
        }

        function build() {
            box.innerHTML = '';

            // The switch row.
            var row = document.createElement('label');
            row.className = 'theme-auto';
            var text = document.createElement('span');
            text.className = 'theme-auto-text';
            var h = document.createElement('b');
            h.textContent = daText('Match my device', 'Følg min enhed');
            var sub = document.createElement('span');
            sub.textContent = daText('Light by day, dark at night — follows your phone\'s appearance setting (on an iPhone: Settings › Display & Brightness › Automatic).',
                'Lys om dagen, mørk om natten — følger din telefons udseende-indstilling (på iPhone: Indstillinger › Skærm og lysstyrke › Automatisk).');
            text.appendChild(h);
            text.appendChild(sub);
            var sw = document.createElement('span');
            sw.className = 'switch';
            var input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = auto;
            var slider = document.createElement('span');
            slider.className = 'slider';
            sw.appendChild(input);
            sw.appendChild(slider);
            row.appendChild(text);
            row.appendChild(sw);
            input.addEventListener('change', function () {
                auto = input.checked;
                if (auto) {
                    // The look in use becomes the look for its own kind of mode; save the pair, then follow the device.
                    var cur = themeById(currentTheme());
                    if (cur) { if (cur.dark) pair.dark = cur.id; else pair.light = cur.id; }
                    setThemePair('dark', pair.dark, true);
                    setThemePair('light', pair.light, true);
                    applyTheme('auto', true);
                } else {
                    applyTheme(currentTheme(), true);   // freeze whatever the device mode gave us right now
                }
                syncSub();
                build();
            });
            box.appendChild(row);

            if (auto) {
                group(daText('Light look', 'Lyst udseende'), THEMES.filter(function (t) { return !t.dark; }), pair.light, function (t) {
                    pair.light = t.id; setThemePair('light', t.id, true); syncSub(); build();
                });
                group(daText('Dark look', 'Mørkt udseende'), THEMES.filter(function (t) { return t.dark; }), pair.dark, function (t) {
                    pair.dark = t.id; setThemePair('dark', t.id, true); syncSub(); build();
                });
                var now = document.createElement('div');
                now.className = 'theme-now';
                var inUse = themeById(currentTheme());
                now.textContent = daText('Right now: ', 'Lige nu: ') + (systemDark() ? daText('dark', 'mørk') : daText('light', 'lys'))
                    + (inUse ? ' · ' + inUse.label : '');
                box.appendChild(now);
            } else {
                group(daText('Look', 'Udseende'), THEMES, currentTheme(), function (t) {
                    applyTheme(t.id, true); syncSub(); build();
                });
            }
        }
        build();

        // Card text size — per device (a phone wants it smaller than a desktop), so it's
        // kept in localStorage, not the server. Default: Compact on phones, Normal on desktop.
        var sizeHead = document.createElement('div');
        sizeHead.className = 'persona-intro appearance-sub';
        sizeHead.textContent = daText('Card size on this device', 'Kortstørrelse på denne enhed');
        wrap.appendChild(sizeHead);
        var seg = document.createElement('div');
        seg.className = 'prog-seg';
        var curSize = currentCardSize();
        CARD_SIZES.forEach(function (z) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'prog-seg-btn' + (z.id === curSize ? ' on' : '');
            b.textContent = daText(z.en, z.da);
            b.addEventListener('click', function () {
                applyCardSize(z.id);
                Array.prototype.forEach.call(seg.children, function (c) { c.classList.remove('on'); });
                b.classList.add('on');
            });
            seg.appendChild(b);
        });
        wrap.appendChild(seg);

        // The whole app (top bar, chat, composer, panel header, rail), padding included — also per device.
        var uiHead = document.createElement('div');
        uiHead.className = 'persona-intro appearance-sub';
        uiHead.textContent = daText('Interface size on this device', 'Grænsefladestørrelse på denne enhed');
        wrap.appendChild(uiHead);
        var uiSeg = document.createElement('div');
        uiSeg.className = 'prog-seg';
        var curUi = document.documentElement.getAttribute('data-ui-size') || 'normal';
        CARD_SIZES.forEach(function (z) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'prog-seg-btn' + (z.id === curUi ? ' on' : '');
            b.textContent = daText(z.en2 || z.en, z.da2 || z.da);
            b.addEventListener('click', function () {
                document.documentElement.setAttribute('data-ui-size', z.id);
                try { localStorage.setItem('kachow-ui-size', z.id); } catch (e) { /* private mode */ }
                Array.prototype.forEach.call(uiSeg.children, function (c) { c.classList.remove('on'); });
                b.classList.add('on');
            });
            uiSeg.appendChild(b);
        });
        wrap.appendChild(uiSeg);

        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    var CARD_SIZES = [
        { id: 'normal',  en: 'Normal',  da: 'Normal' },
        { id: 'compact', en: 'Compact', da: 'Kompakt' },
        { id: 'small',   en: 'Small',   da: 'Lille' }
    ];
    var CARD_SIZE_KEY = 'kachow-card-size';

    function currentCardSize() {
        var z = document.documentElement.getAttribute('data-card-size');
        if (z) return z;
        return (window.matchMedia && window.matchMedia('(min-width: 1024px)').matches) ? 'normal' : 'compact';
    }

    function applyCardSize(id) {
        document.documentElement.setAttribute('data-card-size', id);
        try { localStorage.setItem(CARD_SIZE_KEY, id); } catch (e) { /* private mode */ }
    }

    function renderNotice(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card notice-card' + (card.tone ? ' notice-' + card.tone : '');
        var title = document.createElement('div');
        title.className = 'notice-title';
        title.textContent = card.title || '';
        wrap.appendChild(title);
        if (card.detail) {
            var d = document.createElement('div');
            d.className = 'notice-detail';
            d.textContent = card.detail;
            wrap.appendChild(d);
        }
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }


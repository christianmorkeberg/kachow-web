    // Well-spread hues so distinct calendars are easy to tell apart.
    const CAL_PALETTE = ['#38bdf8', '#f472b6', '#34d399', '#fbbf24', '#a78bfa', '#f87171', '#fb923c', '#a3e635'];

    // Assign colours by first-appearance order within a card, so the calendars
    // actually shown get maximally-different colours (no hash collisions).
    function makeCalColorMap(days) {
        const map = {};
        let next = 0;
        (days || []).forEach(function (d) {
            (d.events || []).forEach(function (ev) {
                const name = ev.calendar;
                if (name && !(name in map)) {
                    map[name] = CAL_PALETTE[next % CAL_PALETTE.length];
                    next++;
                }
            });
        });
        return map;
    }

    // Month grid: Monday-first weeks; on a wide (desktop) card the cells list the first titles,
    // on a phone they show coloured dots. Tapping a day lists its events under the grid.
    // ‹ › page months via /api/calendar-month.php and rebuild the card in place.
    function renderCalendarMonth(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card cal-month-card';
        buildCalendarMonth(wrap, card, null);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    var calViewKey = 'kachow-cal-view';
    function calSavedView() { try { var v = localStorage.getItem(calViewKey); return ['day', '3day', 'week', 'month'].indexOf(v) !== -1 ? v : 'month'; } catch (e) { return 'month'; } }
    function calLoadUrl(view, date) {
        return '/api/calendar-month.php?view=' + encodeURIComponent(view) + '&date=' + encodeURIComponent(date || '');
    }

    function buildCalendarMonth(wrap, card, selected) {
        wrap.innerHTML = '';
        var days = card.days || {};
        var month = card.month || '';
        var view = card.view || 'month';
        var allDays = Object.keys(days).map(function (k) { return { events: days[k] }; });
        var colors = makeCalColorMap(allDays);
        var da = (navigator.language || '').toLowerCase().indexOf('da') === 0;

        var head = document.createElement('div');
        head.className = 'cm-head';
        var prev = document.createElement('button');
        prev.type = 'button'; prev.className = 'cm-nav'; chevBtn(prev, -1);
        prev.setAttribute('aria-label', daText('Previous', 'Forrige'));
        var next = document.createElement('button');
        next.type = 'button'; next.className = 'cm-nav'; chevBtn(next, 1);
        next.setAttribute('aria-label', daText('Next', 'Næste'));
        var title = document.createElement('div');
        title.className = 'plan-card-title cm-title';
        var first = new Date(month + '-01T12:00:00');
        title.textContent = view !== 'month' ? (card.title || '') : (isNaN(first) ? (card.title || '') : first.toLocaleDateString(da ? 'da-DK' : 'en-GB', { month: 'long', year: 'numeric' }));
        head.appendChild(prev); head.appendChild(title); head.appendChild(next);
        wrap.appendChild(head);

        // One calendar, several views: day / 3 days / week / month — the same data, a different window.
        function loadView(url) {
            wrap.classList.add('loading');
            fetch(url, { credentials: 'same-origin' })
                .then(function (r) { return r.json(); })
                .then(function (j) {
                    wrap.classList.remove('loading');
                    if (j && j.card) {
                        buildCalendarMonth(wrap, j.card, null);
                        if (panelCard && panelCard.kind === 'calendar_month') {
                            panelCard = j.card;
                            if (cardPanelSub) cardPanelSub.textContent = cardSubFor(j.card);
                        }
                    } else {
                        toast((j && j.error) || daText('Could not load the calendar.', 'Kunne ikke hente kalenderen.'));
                    }
                })
                .catch(function () { wrap.classList.remove('loading'); toast(daText('Network error.', 'Netværksfejl.')); });
        }
        var anchor = card.anchor || (card.today && card.today.slice(0, 7) === month ? card.today : month + '-01');
        prev.addEventListener('click', function () { if (card.prev) loadView(view === 'month' ? '/api/calendar-month.php?month=' + encodeURIComponent(card.prev) : calLoadUrl(view, card.prev)); });
        next.addEventListener('click', function () { if (card.next) loadView(view === 'month' ? '/api/calendar-month.php?month=' + encodeURIComponent(card.next) : calLoadUrl(view, card.next)); });

        var sw = document.createElement('div');
        sw.className = 'cm-views';
        [['day', daText('Day', 'Dag')], ['3day', daText('3 days', '3 dage')], ['week', daText('Week', 'Uge')], ['month', daText('Month', 'Måned')]].forEach(function (v) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'cm-view' + (v[0] === view ? ' on' : '');
            b.textContent = v[1];
            b.addEventListener('click', function () {
                if (v[0] === view) return;
                try { localStorage.setItem(calViewKey, v[0]); } catch (e) { /* ignore */ }
                loadView(calLoadUrl(v[0], anchor));
            });
            sw.appendChild(b);
        });
        var todayBtn = document.createElement('button');
        todayBtn.type = 'button';
        todayBtn.className = 'cm-view cm-today-btn';
        todayBtn.textContent = daText('Today', 'I dag');
        todayBtn.addEventListener('click', function () { loadView(calLoadUrl(view, card.today)); });
        sw.appendChild(todayBtn);
        wrap.appendChild(sw);

        function eventList(list) {
            var ul = document.createElement('ul');
            ul.className = 'agenda-items';
            list.forEach(function (ev) {
                var li = document.createElement('li');
                if (ev.all_day) li.classList.add('all-day');
                var t = document.createElement('span');
                t.className = 'agenda-time';
                t.textContent = ev.all_day ? daText('All day', 'Hele dagen') : (ev.time === 'cont.' ? daText('cont.', 'fortsat') : ev.time);
                var body = document.createElement('span');
                body.className = 'agenda-body';
                var ttl = document.createElement('span');
                ttl.className = 'agenda-title';
                if (ev.calendar) {
                    var dot = document.createElement('span');
                    dot.className = 'cal-dot';
                    dot.style.background = colors[ev.calendar];
                    ttl.appendChild(dot);
                }
                ttl.appendChild(document.createTextNode(ev.summary));
                body.appendChild(ttl);
                var meta = [ev.calendar, ev.location].filter(Boolean).join(' · ');
                if (meta) {
                    var m = document.createElement('span');
                    m.className = 'agenda-meta';
                    m.textContent = meta;
                    body.appendChild(m);
                }
                li.appendChild(t); li.appendChild(body);
                ul.appendChild(li);
            });
            return ul;
        }

        // Day / 3-day / week: the days of the range one under the other, empty days included ("Nothing scheduled").
        if (view !== 'month') {
            var from0 = new Date((card.range_from || anchor) + 'T12:00:00');
            var to0 = new Date((card.range_to || anchor) + 'T12:00:00');
            var list = document.createElement('div');
            list.className = 'cm-range';
            for (var dd = new Date(from0); dd <= to0; dd.setDate(dd.getDate() + 1)) {
                var k = dd.getFullYear() + '-' + String(dd.getMonth() + 1).padStart(2, '0') + '-' + String(dd.getDate()).padStart(2, '0');
                var blk = document.createElement('div');
                blk.className = 'plan-day cm-range-day' + (k === card.today ? ' today' : '');
                var dh = document.createElement('div');
                dh.className = 'plan-day-head';
                dh.textContent = dd.toLocaleDateString(da ? 'da-DK' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
                blk.appendChild(dh);
                var evs0 = days[k] || [];
                if (!evs0.length) {
                    var em = document.createElement('div');
                    em.className = 'plan-empty';
                    em.textContent = daText('Nothing scheduled.', 'Intet i kalenderen.');
                    blk.appendChild(em);
                } else {
                    blk.appendChild(eventList(evs0));
                }
                list.appendChild(blk);
            }
            wrap.appendChild(list);
            return;
        }

        var grid = document.createElement('div');
        grid.className = 'cm-grid';
        var wd = da ? ['man', 'tir', 'ons', 'tor', 'fre', 'lør', 'søn'] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
        wd.forEach(function (w) {
            var h = document.createElement('div');
            h.className = 'cm-wd';
            h.textContent = w;
            grid.appendChild(h);
        });

        var detail = document.createElement('div');
        detail.className = 'cm-detail';

        function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
        function showDay(date, cell) {
            grid.querySelectorAll('.cm-day.sel').forEach(function (c) { c.classList.remove('sel'); });
            if (cell) cell.classList.add('sel');
            detail.innerHTML = '';
            var d = new Date(date + 'T12:00:00');
            var h = document.createElement('div');
            h.className = 'plan-day-head';
            h.textContent = d.toLocaleDateString(da ? 'da-DK' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
            detail.appendChild(h);
            var list = days[date] || [];
            if (!list.length) {
                var e = document.createElement('div');
                e.className = 'plan-empty';
                e.textContent = daText('Nothing scheduled.', 'Intet i kalenderen.');
                detail.appendChild(e);
                return;
            }
            detail.appendChild(eventList(list));
        }

        var from = new Date((card.grid_from || month + '-01') + 'T12:00:00');
        var to = new Date((card.grid_to || month + '-28') + 'T12:00:00');
        var todayCell = null;
        for (var d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
            var key = iso(d);
            var evs = days[key] || [];
            var cell = document.createElement('button');
            cell.type = 'button';
            cell.className = 'cm-day' + (key.slice(0, 7) !== month ? ' out' : '') + (key === card.today ? ' today' : '')
                + (evs.length ? ' has' : '');
            var num = document.createElement('span');
            num.className = 'cm-num';
            num.textContent = d.getDate();
            cell.appendChild(num);
            if (evs.length) {
                var titles = document.createElement('span');
                titles.className = 'cm-titles';
                evs.slice(0, 3).forEach(function (ev) {
                    var t = document.createElement('span');
                    t.className = 'cm-ev' + (ev.all_day ? ' all-day' : '');
                    t.style.borderLeftColor = colors[ev.calendar] || 'var(--accent)';
                    t.textContent = (ev.all_day || ev.time === 'cont.' ? '' : ev.time.slice(0, 5) + ' ') + ev.summary;
                    titles.appendChild(t);
                });
                if (evs.length > 3) {
                    var more = document.createElement('span');
                    more.className = 'cm-more';
                    more.textContent = '+' + (evs.length - 3);
                    titles.appendChild(more);
                }
                cell.appendChild(titles);
                var dots = document.createElement('span');
                dots.className = 'cm-dots';
                evs.slice(0, 4).forEach(function (ev) {
                    var dt = document.createElement('span');
                    dt.className = 'cm-dot';
                    dt.style.background = colors[ev.calendar] || 'var(--accent)';
                    dots.appendChild(dt);
                });
                cell.appendChild(dots);
            }
            cell.setAttribute('aria-label', key + (evs.length ? ', ' + evs.length + ' ' + daText('events', 'begivenheder') : ''));
            (function (k, c) { c.addEventListener('click', function () { showDay(k, c); }); })(key, cell);
            if (key === card.today) todayCell = cell;
            grid.appendChild(cell);
        }
        wrap.appendChild(grid);
        wrap.appendChild(detail);

        // Open on today when it's in this month, else the 1st.
        if (todayCell && card.today && card.today.slice(0, 7) === month) showDay(card.today, todayCell);
        else showDay(selected || month + '-01', grid.querySelector('.cm-day:not(.out)'));
    }

    // Put a plain-language reference to an event into the composer, ready for the
    // user to finish (e.g. "… delete it" / "… move to 16:00"). Enough detail
    // (title + day + start time) for the assistant to find the right event.
    function prefillEvent(day, ev) {
        const start = ev.all_day ? (day.weekday + ' ' + day.label + ' (all day)')
                                 : (day.weekday + ' ' + day.label + ' at ' + String(ev.time).split('–')[0]);
        input.value = 'My "' + ev.summary + '" event on ' + start + ' — ';
        autogrow();
        input.focus();
        // Land the caret at the end so they type straight after the dash.
        const len = input.value.length;
        try { input.setSelectionRange(len, len); } catch (e) { /* ignore */ }
    }

    // Loose weather-intent check (EN + DA) so we can show a themed waiting animation.
    function looksLikeWeather(text) {
        // Leading \b on each stem so weather words don't match INSIDE unrelated words —
        // e.g. Danish "regn" (rain) must not fire on "afregning" (billing), nor "rain"
        // on "training", nor "storm" on "brainstorm".
        return /(?:\bweather|\bforecast|\btemperature|\brain|\bsnow|\bsunny|\bsun\b|\bwindy|\bcloud|\bstorm|\bdegrees|\bumbrella|\bvejr|\bregn|\bsne|\bsolen|\bsolskin|\btemperatur|\bvind|\bblæs|\bskyet|\bgrader|\bparaply|\bbyge)/i.test(String(text || ''));
    }

    // List rows: date and name as separate parts — read as "date  name" on a phone, and
    // line up as table columns on the desktop card canvas.
    function rowDateName(el, date, name) {
        el.textContent = '';
        var d = document.createElement('span');
        d.className = 'row-date';
        d.textContent = date || '';
        var n = document.createElement('span');
        n.className = 'row-name';
        n.textContent = name || '';
        el.appendChild(d);
        el.appendChild(n);
    }

    function fmtMoney(n, currency) {
        n = Number(n) || 0;
        return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + (currency || 'DKK');
    }

    // A clearly-visible delete button (SVG trash in currentColor, red on hover) —
    // beats the low-contrast 🗑 emoji on the dark theme.
    function deleteButton(label) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'icon-del';
        b.title = 'Delete';
        b.setAttribute('aria-label', label || 'Delete');
        b.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"'
            + ' stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
            + '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>'
            + '<path d="M10 11v6M14 11v6"/></svg>';
        return b;
    }

    // A small download/export icon button (down-arrow into a tray).
    function exportButton(label) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'icon-export';
        b.title = 'Export';
        b.setAttribute('aria-label', label || 'Export');
        b.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"'
            + ' stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
            + '<path d="M12 3v12"/><path d="M8 11l4 4 4-4"/><path d="M4 21h16"/></svg>';
        return b;
    }

    // Triggers a same-origin file download (session cookie is sent) without leaving the page.
    // On iPhone/iPad a plain download link opens the file FULL SCREEN over the app with no way back (the installed app has no browser buttons), so
    // there the file is fetched in the background and handed to the share sheet (Save to Files, AirDrop, …), which closes back to the app.
    function isIOS() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
    function downloadUrl(url) {
        if (!isIOS()) { downloadLink(url, null); return; }
        fetch(url, { credentials: 'same-origin' }).then(function (r) {
            if (r.status === 401) { window.location.href = '/index.php'; return null; }
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.blob().then(function (blob) { return { blob: blob, name: fileNameFromResponse(r, url) }; });
        }).then(function (o) { if (o) shareFileIOS(o.blob, o.name); })
          .catch(function (e) { toast(daText('Could not download that file.', 'Kunne ikke hente filen.') + (e && e.message ? ' (' + e.message + ')' : '')); });
    }
    function downloadLink(href, name) {
        var a = document.createElement('a');
        a.href = href;
        if (name) a.download = name;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
    }
    function fileNameFromResponse(r, url) {
        var cd = r.headers.get('Content-Disposition') || '';
        var m = /filename\*=UTF-8''([^;]+)/i.exec(cd) || /filename="?([^";]+)"?/i.exec(cd);
        if (m) { try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; } }
        return url.split('?')[0].split('/').pop() || 'download';
    }
    function shareFileIOS(blob, name) {
        var file = null, types = [blob.type, 'text/plain'];   // some types (markdown) are refused by the share sheet: fall back to plain text
        for (var i = 0; i < types.length && !file; i++) {
            var f = new File([blob], name, { type: types[i] || 'application/octet-stream' });
            if (navigator.canShare && navigator.canShare({ files: [f] })) file = f;
        }
        if (!file || !navigator.share) {   // no file sharing here: the in-app browser view (it has a Done button) rather than a screen with no exit
            var u = URL.createObjectURL(blob), a = document.createElement('a');
            a.href = u; a.target = '_blank'; a.rel = 'noopener';
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
            return;
        }
        navigator.share({ files: [file] }).catch(function (e) {
            if (e && e.name === 'AbortError') return;   // the user closed the sheet
            savePrompt(file);                             // the tap was too long ago for iOS to allow sharing: ask for one more tap
        });
    }
    function savePrompt(file) {
        var bar = document.createElement('div');
        bar.className = 'dl-prompt';
        var label = document.createElement('span');
        label.textContent = file.name;
        var save = document.createElement('button');
        save.type = 'button'; save.className = 'dl-save'; save.textContent = daText('Save', 'Gem');
        save.addEventListener('click', function () { bar.remove(); navigator.share({ files: [file] }).catch(function () { /* closed */ }); });
        var close = document.createElement('button');
        close.type = 'button'; close.className = 'dl-close'; close.setAttribute('aria-label', daText('Close', 'Luk')); close.textContent = '×';
        close.addEventListener('click', function () { bar.remove(); });
        bar.appendChild(label); bar.appendChild(save); bar.appendChild(close);
        document.body.appendChild(bar);
    }

    // Small standalone notice card (e.g. "Expense deleted") so a delete turn shows
    // a clear outcome instead of re-rendering the item as if it still exists.
    // Personality slider card: a 3-stop range (Off / Subtle / Full) that saves the
    // `personality` setting on release and live-previews a sample reply per level.
    // The personality dial (a section of the Settings card): slide or tap to set how much character the assistant's replies carry; saved at once.
    function buildPersonality(wrap, card) {
        var levels = PERSONALITY_LEVELS;
        var idx = levels.map(function (l) { return l.value; }).indexOf(String(card.level || '2'));
        if (idx < 0) idx = 1;

        var intro = document.createElement('div');
        intro.className = 'persona-intro';
        intro.textContent = daText(
            'How much character should I bring? Slide to taste.',
            'Hvor meget personlighed skal jeg have? Skru efter behov.'
        );
        wrap.appendChild(intro);

        var slider = document.createElement('input');
        slider.type = 'range';
        slider.min = '0'; slider.max = String(levels.length - 1); slider.step = '1';
        slider.value = String(idx);
        slider.className = 'persona-slider';
        wrap.appendChild(slider);

        var ticks = document.createElement('div');
        ticks.className = 'persona-ticks';
        levels.forEach(function (l, i) {
            var t = document.createElement('button');
            t.type = 'button';
            t.className = 'persona-tick';
            t.textContent = daText(l.en.label, l.da.label);
            t.addEventListener('click', function () { slider.value = String(i); apply(i, true); });
            ticks.appendChild(t);
        });
        wrap.appendChild(ticks);

        var blurb = document.createElement('div');
        blurb.className = 'persona-blurb';
        wrap.appendChild(blurb);

        var ex = document.createElement('div');
        ex.className = 'persona-example';
        wrap.appendChild(ex);

        var saving = false;
        function paint(i) {
            var l = levels[i];
            blurb.textContent = daText(l.en.blurb, l.da.blurb);
            ex.textContent = '“' + daText(l.en.ex, l.da.ex) + '”';
            Array.prototype.forEach.call(ticks.children, function (c, j) {
                c.classList.toggle('is-on', j === i);
            });
        }
        function apply(i, save) {
            paint(i);
            card.level = levels[i].value;   // keep the snapshot in sync (panel restore, sub label)
            if (!save || saving) return;
            saving = true;
            fetch('/api/settings.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ key: 'personality', value: levels[i].value })
            }).catch(function () { /* non-fatal — the model reads the setting fresh each turn */ })
              .finally(function () { saving = false; });
        }

        slider.addEventListener('input', function () { paint(parseInt(slider.value, 10) || 0); });
        slider.addEventListener('change', function () { apply(parseInt(slider.value, 10) || 0, true); });

        paint(idx);
    }


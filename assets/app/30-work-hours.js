    // ---- Work hours card ------------------------------------------------------------------
    // ONE card for hours (it used to be a sessions card plus a separate bar chart): a summary tile with the
    // total as the hero and, above the session lines, one bar per day/week/month — tap a bar and the lines
    // narrow to it. A toggle (Today / Week / 4 wks / 12 wks / Year) re-reads the card in place. Colours come
    // from theme tokens only. Cards stored before this lack some fields and still render: no `bars` → one bar
    // per day is derived from `from`/`to` when the range is known; no `date` → grouped by the day text.
    var WK_WD  = { en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], da: ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør'] };
    var WK_MON = {
        en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
        da: ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']
    };
    var WK_MODES = [['today', 'Today', 'I dag'], ['week', 'Week', 'Uge'], ['month', 'Month', 'Måned'], ['year', 'Year', 'År']];
    var WK_WORDS = { day: ['day', 'days', 'dag', 'dage'], week: ['week', 'weeks', 'uge', 'uger'], month: ['month', 'months', 'måned', 'måneder'] };

    function wkIsoToDate(iso) {
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
        return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
    }
    function wkDateToIso(d) {
        function p(n) { return (n < 10 ? '0' : '') + n; }
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    }
    // "Sat 17 Oct" / "lør 17 okt" from an ISO date (falls back to the server's own text).
    function wkDayLabel(iso, fallback) {
        var d = wkIsoToDate(iso);
        if (!d) return fallback || '';
        var l = daText('en', 'da');
        return WK_WD[l][d.getDay()] + ' ' + d.getDate() + ' ' + WK_MON[l][d.getMonth()];
    }
    function wkMinutes(hhmm) {
        var m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || '');
        return m ? Number(m[1]) * 60 + Number(m[2]) : null;
    }
    function wkWord(word, n) {
        var w = WK_WORDS[word] || WK_WORDS.day;
        return n === 1 ? daText(w[0], w[2]) : daText(w[1], w[3]);
    }
    function wkEl(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }
    // 460 → <span class="wk-n">7</span><span class="wk-unit">h</span><span class="wk-n">40</span><span class="wk-unit">m</span>
    function wkTotalHtml(min, fallback) {
        if (typeof min !== 'number' || isNaN(min)) return progEsc(fallback || '0m');
        var h = Math.floor(min / 60), m = min % 60, out = '';
        if (h > 0) out += '<span class="wk-n">' + h + '</span><span class="wk-unit">h</span>';
        if (m > 0 || h === 0) out += '<span class="wk-n">' + m + '</span><span class="wk-unit">m</span>';
        return out;
    }

    // One bar for a single day: where in the day the sessions sit.
    function wkTimeline(sessions, colorOf) {
        var segs = [];
        sessions.forEach(function (x) {
            var s = wkMinutes(x.in);
            if (s != null) segs.push({ s: s, e: Math.min(1440, s + Math.max(1, x.minutes || 0)), x: x });
        });
        if (!segs.length) return null;
        var lo = Math.min.apply(null, segs.map(function (g) { return g.s; }));
        var hi = Math.max.apply(null, segs.map(function (g) { return g.e; }));
        var start = Math.max(0, Math.floor((lo - 30) / 60) * 60);
        var end = Math.min(1440, Math.ceil((hi + 30) / 60) * 60);
        while (end - start < 480 && !(start === 0 && end === 1440)) {   // never narrower than 8 hours
            if (start > 0) start -= 60;
            if (end - start < 480 && end < 1440) end += 60;
        }
        var span = end - start;

        var box = wkEl('div', 'wk-viz');
        var tlTip = wkTipFor(box);
        var track = wkEl('div', 'wk-tl');
        segs.forEach(function (g) {
            var seg = wkEl('span', 'wk-seg' + (g.x.ongoing ? ' is-live' : ''));
            seg.style.left = (100 * (g.s - start) / span) + '%';
            seg.style.width = Math.max(1.5, 100 * (g.e - g.s) / span) + '%';
            if (!g.x.ongoing) seg.style.background = colorOf(g.x.place || '');
            (function (seg, g) {
                function at() {
                    var hb = box.getBoundingClientRect(), sb = seg.getBoundingClientRect();
                    tlTip.show(sb.left - hb.left + sb.width / 2, track.offsetTop, track.offsetTop + track.offsetHeight, g.x.in + ' – ' + (g.x.out || daText('now', 'nu')), g.x.duration || '',
                        g.x.place ? [[colorOf(g.x.place), g.x.place, '', null]] : []);
                }
                seg.addEventListener('pointerenter', at);
                seg.addEventListener('pointerdown', at);
                tipLeave(seg, tlTip.hide);
            })(seg, g);
            track.appendChild(seg);
        });
        box.appendChild(track);
        var ticks = wkEl('div', 'wk-ticks');
        var step = Math.ceil(span / 4 / 60) * 60;
        for (var t = start; t <= end; t += step) {
            var lab = wkEl('span', 'wk-tick' + (t === start ? ' first' : '') + (t === end ? ' last' : ''), ((t / 60) % 24 < 10 ? '0' : '') + ((t / 60) % 24) + ':00');
            lab.style.left = (100 * (t - start) / span) + '%';
            ticks.appendChild(lab);
        }
        box.appendChild(ticks);
        return box;
    }

    // The bars the card shows: the server's (one per day / week / month), or — for a card without them whose
    // range is known — one per day worked out from its sessions.
    function wkBars(card, sessions) {
        if (card.bars && card.bars.length > 1) return card.bars;
        var a = wkIsoToDate(card.from), b = wkIsoToDate(card.to);
        if (!a || !b) return [];
        var n = Math.round((b - a) / 86400000) + 1;
        if (n < 2 || n > 62) return [];
        var perDay = {};
        sessions.forEach(function (x) {
            if (!x.date) return;
            var g = perDay[x.date] || (perDay[x.date] = { minutes: 0, ongoing: false });
            g.minutes += x.minutes || 0;
            g.ongoing = g.ongoing || !!x.ongoing;
        });
        var lang = daText('en', 'da'), out = [];
        for (var i = 0; i < n; i++) {
            var d = new Date(a.getFullYear(), a.getMonth(), a.getDate() + i), iso = wkDateToIso(d), g = perDay[iso];
            out.push({
                label: n <= 8 ? WK_WD[lang][d.getDay()] : String(d.getDate()), sub: wkDayLabel(iso, ''), from: iso, to: iso,
                minutes: g ? g.minutes : 0, total: g ? wchFmtMin(g.minutes) : '0m', ongoing: g ? g.ongoing : false
            });
        }
        return out;
    }

    // A readable name for one bar ("Tue 13 Oct", "Week of 12 Oct", "Oct 2026").
    // Tooltips on a touch screen: a finger that lifts has not "left" — the tooltip stays until the next touch elsewhere (a mouse still hides it on leave).
    function tipLeave(el, hide) {
        el.addEventListener('pointerleave', function (e) { if (e.pointerType !== 'touch') hide(); });
    }
    document.addEventListener('pointerdown', function (e) {
        document.querySelectorAll('.pp-tip').forEach(function (t) {
            if (t.style.display !== 'none' && !(t.parentNode && t.parentNode.contains(e.target))) t.style.display = 'none';
        });
        document.querySelectorAll('.wk-bars.is-hov').forEach(function (g) {
            if (!g.parentNode.contains(e.target)) { g.classList.remove('is-hov'); g.querySelectorAll('.is-hv').forEach(function (c) { c.classList.remove('is-hv'); }); }
        });
        document.querySelectorAll('.pu-hov, .pl-hline').forEach(function (h) {
            if (h.style.display !== 'none' && !(h.closest('div') && h.closest('div').contains(e.target))) h.style.display = 'none';
        });
    }, true);

    // The hours card's hover tooltip (same look as the plug charts' .pp-tip): a title, a bold figure, and rows of [dot colour, label, value, class].
    function wkTipFor(host) {
        host.style.position = 'relative';
        var tip = wkEl('div', 'pp-tip wk-tip');
        tip.style.display = 'none';
        host.appendChild(tip);
        return {
            hide: function () { tip.style.display = 'none'; },
            show: function (cx, anchorTop, anchorBottom, title, big, rows) {
                tip.textContent = '';
                if (title) tip.appendChild(wkEl('div', 'pp-tip-t', title));
                if (big) tip.appendChild(wkEl('b', null, big));
                (rows || []).forEach(function (r) {
                    var row = wkEl('div', 'pp-tip-r' + (r[3] ? ' ' + r[3] : ''));
                    if (r[0]) { var dot = wkEl('i', 'pu-tdot'); dot.style.background = r[0]; row.appendChild(dot); }
                    row.appendChild(document.createTextNode(r[1]));
                    row.appendChild(wkEl('b', null, r[2]));
                    tip.appendChild(row);
                });
                tip.style.display = '';
                var tw = tip.offsetWidth, th = tip.offsetHeight, hw = host.clientWidth;
                tip.style.left = Math.max(0, Math.min(hw - tw, cx - tw / 2)) + 'px';
                var top = anchorTop === null ? 0 : anchorTop - th - 6;
                tip.style.top = (top >= 0 ? top : anchorBottom + 6) + 'px';
            }
        };
    }

    function wkBarTitle(card, b) {
        if (b.from && b.from === b.to) return wkDayLabel(b.from, b.sub || b.label);
        if (card.bucket_word === 'month') return b.label + ' ' + b.sub;
        return daText('Week of ', 'Uge fra ') + (b.from ? wkDayLabel(b.from, b.sub) : b.sub);
    }

    function wkGroupByDay(sessions) {
        var keys = [], groups = {};
        sessions.forEach(function (x) {
            var k = x.date || x.day;
            if (!groups[k]) { groups[k] = { label: wkDayLabel(x.date, x.day), items: [], minutes: 0 }; keys.push(k); }
            groups[k].items.push(x);
            groups[k].minutes += x.minutes || 0;
        });
        return { keys: keys, groups: groups };
    }

    // Lines for a stretch of days the card doesn't carry (a tapped bar of a long range): one small request, cached.
    function wkFetchSessions(card, b) {
        if (card.person) return Promise.reject(new Error('shared card'));   // never ask for OUR hours under someone else's name
        var key = b.from + '|' + b.to;
        card._cache = card._cache || {};
        if (card._cache[key]) return Promise.resolve(card._cache[key]);
        var q = card.query || {};
        return fetch('/api/work-hours.php', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
            body: JSON.stringify({ only: 'sessions', date: b.from, to: b.to, place: q.place || undefined })
        }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
            if (!j || !j.sessions) throw new Error('no sessions');
            card._cache[key] = j.sessions;
            return j.sessions;
        });
    }

    // Switch the period (Today / Week / …): the same card, re-read in place.
    // A calendar month (1st – last day of one month): the view behind the Month mode and its ‹ › arrows.
    function wkMonthOf(card) {
        var f = wkIsoToDate(card && card.from), t = wkIsoToDate(card && card.to);
        if (!f || !t || f.getDate() !== 1 || f.getMonth() !== t.getMonth() || f.getFullYear() !== t.getFullYear()) return null;
        var last = new Date(f.getFullYear(), f.getMonth() + 1, 0);
        return t.getDate() === last.getDate() ? { y: f.getFullYear(), m: f.getMonth() } : null;
    }
    function wkMonthBody(y, m, place) {
        var first = new Date(y, m, 1), last = new Date(y, m + 1, 0);
        return { date: wkDateToIso(first), to: wkDateToIso(last), bucket: 'day', place: place || undefined };
    }
    // Tap a session's workplace: a row of the known workplaces (and a new one) under it. Both punches of the session move; the same view reloads.
    function wkPlaceChooser(wrap, card, x, li) {
        var open = li.nextSibling;
        if (open && open.classList && open.classList.contains('wk-pick')) { open.parentNode.removeChild(open); return; }
        Array.prototype.forEach.call(li.parentNode.querySelectorAll('.wk-pick'), function (n) { n.parentNode.removeChild(n); });
        var row = wkEl('li', 'wk-pick');
        var names = [];
        (card.known_places || []).concat((card.places || []).map(function (p) { return p.place; })).forEach(function (n) {
            if (n && names.indexOf(n) < 0) names.push(n);
        });
        function assign(name) {
            var q = card.query || {};
            var body = card.from && card.to
                ? { date: card.from, to: card.to, bucket: card.bucket_word === 'month' ? 'month' : (card.bucket_word === 'week' ? 'week' : 'day'), place: q.place || undefined }
                : { period: 'today', place: q.place || undefined };
            body.action = 'set_place'; body.in_id = x.in_id; body.out_id = x.out_id || undefined; body.set_place = name;
            wkLoad(wrap, card, body, true);
        }
        names.forEach(function (n) {
            var b = wkEl('button', 'wk-pick-btn' + (n === x.place ? ' on' : ''), n);
            b.type = 'button';
            b.addEventListener('click', function () { if (n !== x.place) assign(n); else row.parentNode.removeChild(row); });
            row.appendChild(b);
        });
        var more = wkEl('button', 'wk-pick-btn', daText('Other…', 'Andet…'));
        more.type = 'button';
        more.addEventListener('click', function () {
            var v = window.prompt(daText('Workplace name', 'Navn på arbejdssted'), '');
            if (v && v.trim()) assign(v.trim());
        });
        row.appendChild(more);
        li.parentNode.insertBefore(row, li.nextSibling);
    }
    function wkLoad(wrap, card, body, keep) {
        wrap.classList.add('loading');
        fetch('/api/work-hours.php', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body)
        }).then(function (r) { return r.ok ? r.json() : null; }).then(function (res) {
            wrap.classList.remove('loading');
            if (res && res.card) {
                if (keep) { res.card._sel = card._sel; res.card._hidden = card._hidden; res.card._open = card._open; }
                buildWorkHours(wrap, res.card);
                // Keep the once-a-minute refresh on the view just switched to.
                if (panelKind === 'work_hours' && cardPanelBody.contains(wrap)) panelCard = res.card;
            } else {
                toast(daText('Could not load that period.', 'Kunne ikke hente den periode.'));
            }
        }).catch(function () {
            wrap.classList.remove('loading');
            toast(daText('Could not load that period.', 'Kunne ikke hente den periode.'));
        });
    }
    // The card's range as a week (Mon–Sun), a calendar month or a calendar year — each can be paged with ‹ ›. `a` is the first day, as a local Date.
    function wkRangeKind(card) {
        if (!card.from || !card.to || card.from === card.to) return null;
        var a = wkIsoToDate(card.from), b = wkIsoToDate(card.to);
        if (!a || !b) return null;
        var days = Math.round((b - a) / 86400000) + 1;
        if (days === 7 && a.getDay() === 1) return { kind: 'week', a: a };
        if (a.getDate() === 1 && b.getDate() === new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate() && a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) return { kind: 'month', a: a };
        if (a.getMonth() === 0 && a.getDate() === 1 && b.getMonth() === 11 && b.getDate() === 31 && a.getFullYear() === b.getFullYear()) return { kind: 'year', a: a };
        return null;
    }
    function wkIsoWeek(d) {
        var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
        var day = t.getUTCDay() || 7;
        t.setUTCDate(t.getUTCDate() + 4 - day);
        return Math.ceil(((t - new Date(Date.UTC(t.getUTCFullYear(), 0, 1))) / 86400000 + 1) / 7);
    }
    function wkBodyFor(kind, a, place) {
        var first, last, bucket = 'day';
        if (kind === 'week') { first = a; last = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 6); }
        else if (kind === 'month') { first = new Date(a.getFullYear(), a.getMonth(), 1); last = new Date(a.getFullYear(), a.getMonth() + 1, 0); }
        else { first = new Date(a.getFullYear(), 0, 1); last = new Date(a.getFullYear(), 11, 31); bucket = 'month'; }
        return { date: wkDateToIso(first), to: wkDateToIso(last), bucket: bucket, place: place || undefined };
    }
    function wkStep(kind, a, dir) {
        if (kind === 'week') return new Date(a.getFullYear(), a.getMonth(), a.getDate() + 7 * dir);
        if (kind === 'month') return new Date(a.getFullYear(), a.getMonth() + dir, 1);
        return new Date(a.getFullYear() + dir, 0, 1);
    }
    function wkSwitchPeriod(wrap, card, key) {
        var q = card.query || {};
        var now = new Date();
        if (key === 'today') { wkLoad(wrap, card, { period: 'today', place: q.place || undefined }); return; }
        var a = key === 'week' ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)) : now;
        wkLoad(wrap, card, wkBodyFor(key, a, q.place));
    }
    // "−1h 12m" / "+3h 05m" as plain minutes → text
    function wkSigned(m) { var a = Math.abs(m); return (m < 0 ? '−' : '+') + Math.floor(a / 60) + 'h ' + ('0' + (a % 60)).slice(-2) + 'm'; }
    function wkHM(m) { return Math.floor(m / 60) + 'h ' + ('0' + (m % 60)).slice(-2) + 'm'; }

    function renderWorkHours(card) {
        clearEmptyHint();
        var wrap = wkEl('div', 'plan-card work-card');
        buildWorkHours(wrap, card);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    function buildWorkHours(wrap, card) {
        wrap.innerHTML = '';
        var shared = !!card.person;   // someone else's hours: look only — nothing here may fetch or act on OUR data
        wrap.classList.toggle('no-modes', shared || !card.query);
        var sessions = (card.sessions || []).slice();
        if (sessions.length > 1 && sessions.every(function (x) { return x.date; })) {
            sessions.sort(function (p, q) { return p.date === q.date ? (p.in < q.in ? -1 : p.in > q.in ? 1 : 0) : (p.date < q.date ? -1 : 1); });
        }
        var places = card.places || [];
        var multi = places.length > 1;
        var placeIdx = {};
        places.forEach(function (p, i) { placeIdx[p.place || ''] = i; });
        // Workplaces the user switched off by tapping them in the legend: everything below (bars, totals, sessions) counts only the rest.
        var hid = multi ? (card._hidden || {}) : {};
        var anyHid = places.some(function (p) { return hid[p.place || '']; });
        var vTotal = card.total_minutes || 0;
        if (anyHid) {
            sessions = sessions.filter(function (x) { return !hid[x.place || '']; });
            vTotal = places.reduce(function (s, p) { return s + (hid[p.place || ''] ? 0 : (p.minutes || 0)); }, 0);
        }
        function visBars(list) {
            if (!anyHid) return list;
            return list.map(function (b) {
                if (!b.split) return b;
                var sp = b.split.map(function (m, si) { return places[si] && hid[places[si].place || ''] ? 0 : m; });
                var mins = sp.reduce(function (s, m) { return s + (m || 0); }, 0);
                var nb = {};
                for (var k in b) nb[k] = b[k];
                nb.split = sp; nb.minutes = mins; nb.total = mins ? wchFmtMin(mins) : '0m';
                return nb;
            });
        }
        function colorOf(name) { return multi ? seriesColor(placeIdx.hasOwnProperty(name) ? placeIdx[name] : 5) : 'var(--accent)'; }

        var bars = visBars(wkBars(card, sessions));
        var multiDay = bars.length > 1 || (card.from && card.to && card.from !== card.to) || wkGroupByDay(sessions).keys.length > 1;
        // Do the carried sessions cover the whole range? (A long range carries only its latest bar's.)
        var sc = card.sessions_scope;
        var complete = !sc || !card.from || (sc.from <= card.from && sc.to >= card.to);

        // Which bar is selected: null = the whole range. Kept on the card so a refresh doesn't lose it.
        var sel = card._sel;
        if (sel === undefined || (sel !== null && !bars[sel])) {
            sel = null;
            if (bars.length && !complete) {
                for (var i = bars.length - 1; i >= 0; i--) { if (bars[i].minutes > 0) { sel = i; break; } }
            }
        }
        card._sel = sel;

        // ---- header + period toggle ----
        var head = wkEl('div', 'wk-head');
        var title = wkEl('div', 'wk-title');
        setIconText(title, 'clock', card.title || 'Work');
        head.appendChild(title);
        if (card.range && card.range !== card.title) head.appendChild(wkEl('div', 'wk-range', card.range));
        wrap.appendChild(head);


        // The ONE place that says whether you are clocked in: a strip with the workplace, since when, and the button for the opposite.
        if (!shared && card.clock) {
            var openSess = (card.clock.open || [])[0] || null;
            var strip = wkEl('div', 'wk-status' + (openSess ? ' is-on' : ''));
            strip.appendChild(wkEl('i', 'wk-dot'));
            strip.appendChild(wkEl('span', 'wk-status-text', openSess
                ? daText('On the clock', 'Stemplet ind') + (openSess.place ? ' · ' + openSess.place : '') + ' · ' + daText('since ', 'siden ') + openSess.since
                : daText('Not clocked in', 'Ikke stemplet ind')));
            var sbtn = wkEl('button', 'wk-status-btn', openSess ? daText('Clock out', 'Stempl ud') : daText('Clock in', 'Stempl ind'));
            sbtn.type = 'button';
            sbtn.addEventListener('click', function () {
                sbtn.disabled = true;
                fetch('/api/work-hours.php', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
                    body: JSON.stringify({ action: 'clock', kind: openSess ? 'out' : 'in', place: openSess ? (openSess.place || undefined) : undefined })
                }).then(function (r) { return r.json().catch(function () { return {}; }); }).then(function (res) {
                    if (res && res.card) {
                        buildWorkHours(wrap, res.card);
                        if (panelKind === 'work_hours' && cardPanelBody.contains(wrap)) panelCard = res.card;
                    }
                    toast(res && res.ok ? daText(openSess ? 'Clocked out.' : 'Clocked in.', openSess ? 'Stemplet ud.' : 'Stemplet ind.') : ((res && res.error) || daText('Could not clock.', 'Kunne ikke stemple.')));
                }).catch(function () { sbtn.disabled = false; toast(daText('Network error.', 'Netværksfejl.')); });
            });
            strip.appendChild(sbtn);
            wrap.appendChild(strip);
        }

        if (!shared && card.query) {
            var ctl = wkEl('div', 'prog-controls wk-modes');
            var seg = wkEl('div', 'prog-seg');
            var rk = card.mode === 'today' || (card.from && card.from === card.to) ? { kind: 'today' } : wkRangeKind(card);
            var curMode = rk ? rk.kind : (card.mode || null);
            WK_MODES.forEach(function (m) {
                var btn = wkEl('button', 'prog-seg-btn' + (m[0] === curMode ? ' on' : ''), daText(m[1], m[2]));
                btn.type = 'button';
                btn.addEventListener('click', function () { if (m[0] !== curMode) wkSwitchPeriod(wrap, card, m[0]); });
                seg.appendChild(btn);
            });
            ctl.appendChild(seg);
            wrap.appendChild(ctl);
            if (rk && rk.a) {   // ‹ 2–8 Nov › / ‹ November 2026 › / ‹ 2026 › — page through weeks, months or years (never into the future)
                var nav = wkEl('div', 'wk-monthnav');
                var now0 = new Date();
                var nextA = wkStep(rk.kind, rk.a, 1);
                var atNow = nextA > now0;
                var go = function (dir) { wkLoad(wrap, card, wkBodyFor(rk.kind, wkStep(rk.kind, rk.a, dir), (card.query || {}).place)); };
                var prevB = wkEl('button', 'wk-navbtn'); chevBtn(prevB, -1); prevB.type = 'button'; prevB.setAttribute('aria-label', daText('Previous', 'Forrige'));
                prevB.addEventListener('click', function () { go(-1); });
                var nextB = wkEl('button', 'wk-navbtn'); chevBtn(nextB, 1); nextB.type = 'button'; nextB.setAttribute('aria-label', daText('Next', 'Næste'));
                nextB.disabled = atNow;
                nextB.addEventListener('click', function () { go(1); });
                var loc = daText('en-GB', 'da-DK'), lbl;
                if (rk.kind === 'week') { var endD = new Date(rk.a.getFullYear(), rk.a.getMonth(), rk.a.getDate() + 6); lbl = daText('Week ', 'Uge ') + wkIsoWeek(rk.a) + ' · ' + rk.a.toLocaleDateString(loc, { day: 'numeric', month: 'short' }) + ' – ' + endD.toLocaleDateString(loc, { day: 'numeric', month: 'short' }); }
                else if (rk.kind === 'month') { lbl = rk.a.toLocaleDateString(loc, { month: 'long', year: 'numeric' }); lbl = lbl.charAt(0).toUpperCase() + lbl.slice(1); }
                else lbl = String(rk.a.getFullYear());
                nav.appendChild(prevB); nav.appendChild(wkEl('span', 'wk-monthlbl', lbl)); nav.appendChild(nextB);
                wrap.appendChild(nav);
            }
        }

        // ---- summary tile ----
        var side = wkEl('div', 'work-side');
        var hero = wkEl('div', 'wk-hero');
        var total = wkEl('div', 'work-total');
        total.innerHTML = wkTotalHtml(vTotal, anyHid ? wchFmtMin(vTotal) : card.total);
        total.setAttribute('aria-label', card.total || '');
        hero.appendChild(total);
        side.appendChild(hero);

        var meta = null;
        if (bars.length > 1) {
            var active = bars.filter(function (b) { return b.minutes > 0; }).length;
            var word = card.bucket_word || 'day';
            var avgMin = active ? Math.round(vTotal / active) : 0;
            meta = active + ' ' + wkWord(word, active) + ' · ' + daText('avg ', 'gns. ') + (!anyHid && card.avg ? card.avg : wchFmtMin(avgMin)) + ' / ' + wkWord(word, 1)
                + (complete && sessions.length ? ' · ' + sessions.length + ' ' + daText(sessions.length === 1 ? 'session' : 'sessions', sessions.length === 1 ? 'session' : 'sessioner') : '');
        } else if (sessions.length && !multiDay) {
            var lastS = sessions[sessions.length - 1];
            meta = sessions.length + ' ' + daText(sessions.length === 1 ? 'session' : 'sessions', sessions.length === 1 ? 'session' : 'sessioner')
                + ' · ' + sessions[0].in + ' – ' + (lastS.out || daText('now', 'nu'));
        }
        var daysAvg = null;
        if (bars.length > 1) {
            var activeN = bars.filter(function (b) { return b.minutes > 0; }).length;
            if (activeN) daysAvg = daText('avg ', 'gns. ') + (!anyHid && card.avg ? card.avg : wchFmtMin(Math.round(vTotal / activeN))) + ' / ' + wkWord(card.bucket_word || 'day', 1);
            meta = null;
        }
        if (meta) side.appendChild(wkEl('div', 'work-stats', meta));

        // Bars (several days) or the day's timeline.
        var barsBox = null, cols = [];
        function paintSel() {
            if (!barsBox) return;
            barsBox.classList.toggle('has-sel', sel !== null);
            cols.forEach(function (c, i) {
                c.classList.toggle('is-sel', i === sel);
                c.setAttribute('aria-pressed', i === sel ? 'true' : 'false');
            });
        }
        if (bars.length > 1) {
            var todayIso = wkDateToIso(new Date());
            var oneSc = card.schedule && card.schedule.scopes && card.schedule.scopes.length === 1;
            var H = 56, max = Math.max.apply(null, bars.map(function (b) { return b.minutes; }).concat(oneSc ? bars.map(function (b) { return b.sch && b.sch[0] ? b.sch[0].target : 0; }) : []).concat([1]));
            var every = bars.length <= 12 ? 1 : Math.ceil(bars.length / 8);
            barsBox = wkEl('div', 'wk-viz');
            var dayTip = wkTipFor(barsBox);
            var grid = wkEl('div', 'wk-bars' + (bars.length > 16 ? ' dense' : ''));
            bars.forEach(function (b, idx) {
                var col = wkEl('button', 'wk-col' + (b.minutes === 0 ? ' is-empty' : '') + (b.ongoing ? ' is-live' : '')
                    + (b.from && b.from <= todayIso && todayIso <= (b.to || b.from) ? ' is-today' : ''));
                col.type = 'button';
                var bar = wkEl('span', 'wk-bar');
                bar.style.height = (b.minutes > 0 ? Math.max(5, Math.round(H * b.minutes / max)) : 3) + 'px';
                if (card.stacked && b.split) {
                    bar.classList.add('stacked');
                    b.split.forEach(function (m, si) {
                        if (!m) return;
                        var part = wkEl('i', 'wk-bpart');
                        part.style.flex = m + ' 1 0';
                        part.style.background = seriesColor(si);
                        bar.appendChild(part);
                    });
                }
                col.appendChild(bar);
                if (oneSc && b.sch && b.sch[0] && b.sch[0].target > 0) {   // the schedule's target for that bar: a thin mark across it
                    var tick = wkEl('i', 'wk-target');
                    tick.style.bottom = (17 + Math.round(H * b.sch[0].target / max)) + 'px';
                    tick.title = daText('Target ', 'Mål ') + wkHM(b.sch[0].target);
                    col.appendChild(tick);
                }
                col.appendChild(wkEl('span', 'wk-lab', (idx % every === 0 || idx === bars.length - 1) ? String(b.label) : ''));
                col.addEventListener('click', function () { choose(idx === sel && complete ? null : idx); });
                (function (col, b) {
                    function at() {
                        var hb = barsBox.getBoundingClientRect(), cb = col.getBoundingClientRect();
                        var rows2 = [];
                        if (card.stacked && b.split) b.split.forEach(function (m, si) { if (m) rows2.push([seriesColor(si), (places[si] && places[si].place) || '—', wchFmtMin(m), null]); });
                        if (oneSc && b.sch && b.sch[0] && b.sch[0].target > 0) rows2.push([null, daText('Target', 'Mål'), wkHM(b.sch[0].target), null]);
                        grid.classList.add('is-hov');
                        cols.forEach(function (c) { c.classList.toggle('is-hv', c === col); });
                        dayTip.show(cb.left - hb.left + cb.width / 2, null, 0, wkBarTitle(card, b), b.minutes ? wchFmtMin(b.minutes) : '–', rows2);
                    }
                    function off() { grid.classList.remove('is-hov'); cols.forEach(function (c) { c.classList.remove('is-hv'); }); dayTip.hide(); }
                    col.addEventListener('pointerenter', at);
                    col.addEventListener('pointerdown', at);
                    tipLeave(col, off);
                })(col, b);
                cols.push(col);
                grid.appendChild(col);
            });
            barsBox.appendChild(grid);
        } else if (sessions.length && !multiDay) {
            var tl = wkTimeline(sessions, colorOf);
            if (tl) side.appendChild(tl);
        }

        // One row per workplace: hours worked, and where it has a plan (its schedule, or the work calendar at 7.5 h a day) a bar of worked / expected by today / planned.
        var planBy = {};
        (card.plan || []).forEach(function (e) { planBy[e.place] = e; });
        var rowNames = [], rowSeen = {};
        places.forEach(function (p) { rowNames.push(p.place || ''); rowSeen[p.place || ''] = true; });
        (card.plan || []).forEach(function (e) { if (!rowSeen[e.place]) { rowNames.push(e.place); rowSeen[e.place] = true; } });
        if (rowNames.length) {
            var workedOf = function (n) { var pi = placeIdx.hasOwnProperty(n) ? places[placeIdx[n]] : null; return pi ? (pi.minutes || 0) : (planBy[n] ? planBy[n].worked : 0); };
            // A row: worked so far, + paid off (days you are paid off, ahead too), + planned (calendar days from tomorrow × 7.5 h), against the target when there is one.
            // The track is the target (or, with none, worked + planned). ONE scale for every row, so equal bars mean equal hours.
            var sumOf = function (n) { var e = planBy[n]; return workedOf(n) + (e ? (e.paid_off || 0) + (e.planned || 0) : 0); };
            var goalOf = function (n) { var e = planBy[n]; return e && e.target != null ? e.target : sumOf(n); };
            var scaleAll = Math.max.apply(null, rowNames.map(function (n) { return Math.max(sumOf(n), goalOf(n)); }).concat([1]));
            var rowsBox = wkEl('div', 'wk-prows');
            var rowTip = wkTipFor(rowsBox);
            rowNames.forEach(function (n) {
                var e = planBy[n], w = workedOf(n);
                var hasTarget = !!e && e.target != null;
                var behind = hasTarget && e.projected != null && e.projected < 0;
                var row = wkEl('div', 'wk-prow' + (behind ? ' behind' : ''));
                var top = wkEl('div', 'wk-prow-top');
                top.appendChild(wkEl('span', 'wk-name', n || '—'));
                var vals = wkEl('span', 'wk-pvals');
                vals.appendChild(wkEl('b', null, wkHM(w)));
                if (e && e.paid_off) vals.appendChild(wkEl('span', 'wk-pplus', '+ ' + wkHM(e.paid_off)));
                if (e && e.planned) vals.appendChild(wkEl('span', 'wk-pplus', '+ ' + wkHM(e.planned)));
                if (hasTarget) vals.appendChild(wkEl('span', 'wk-pof', '/ ' + wkHM(e.target)));
                var multiVals = e && (e.paid_off || e.planned || hasTarget);
                if (!multiVals) top.appendChild(vals);   // a plain workplace: name and hours on one line
                if (hasTarget && e.projected != null) top.appendChild(wkEl('span', 'wk-pbal', wkSigned(e.projected)));
                row.appendChild(top);
                if (multiVals) { vals.classList.add('wk-pvals-sub'); row.appendChild(vals); }   // the sum on its own line, so nothing is squeezed
                var track = wkEl('div', 'wk-pbar');
                var paid = e && e.paid_off ? e.paid_off : 0, plannedM = e && e.planned ? e.planned : 0;
                var missing = hasTarget && e.planned != null ? Math.max(0, e.target - (w + paid + plannedM)) : 0;
                var lc = daText('en-GB', 'da-DK');
                var dayLbl = function (d) { return d ? d.toLocaleDateString(lc, { day: 'numeric', month: 'short' }) : ''; };
                var fmtPct = function (m) { return hasTarget && e.target ? ' · ' + Math.round(100 * m / e.target) + '%' : ''; };
                // Hover: one tooltip per piece of the bar (each segment and each line) — [title, big figure, [rows]].
                function tipFor(el, title, big, rowsFn) {
                    function at() {
                        var hb = rowsBox.getBoundingClientRect(), eb = el.getBoundingClientRect();
                        rowTip.show(eb.left - hb.left + eb.width / 2, row.offsetTop, row.offsetTop + row.offsetHeight, title, big, rowsFn ? rowsFn() : []);
                    }
                    el.addEventListener('pointerenter', at);
                    el.addEventListener('pointerdown', at);
                    tipLeave(el, rowTip.hide);
                }
                var pos = 0;
                [['worked', w, daText('Worked', 'Arbejdet'), daText('Hours worked up to now', 'Timer arbejdet indtil nu')],
                 ['paid', paid, daText('Paid off', 'Afspadseret'), daText('Days you are paid off, ahead included', 'Dage med afspadsering, også fremover')],
                 ['plan', plannedM, daText('Planned', 'Planlagt'), daText('Calendar days from tomorrow × 7.5 h', 'Kalenderdage fra i morgen × 7,5 t')],
                 ['miss', missing, daText('Missing', 'Mangler'), daText('Still to plan to reach the target', 'Mangler at blive planlagt for at nå målet')]].forEach(function (sg) {
                    if (!sg[1]) return;
                    var seg = wkEl('i', 'wk-pseg wk-p-' + sg[0]);
                    seg.style.left = (100 * pos / scaleAll) + '%';
                    seg.style.width = (100 * sg[1] / scaleAll) + '%';
                    if (sg[0] === 'worked') seg.style.background = multi ? colorOf(n) : 'var(--accent)';
                    track.appendChild(seg);
                    tipFor(seg, (n || '—') + ' · ' + sg[2], wkHM(sg[1]) + fmtPct(sg[1]), function () { return [[null, sg[3], '', 'wk-tipnote']]; });
                    pos += sg[1];
                });
                if (hasTarget) {
                    var vline = function (minutes, cls, title, big, rowsFn) {
                        if (!(minutes > 0) || minutes > scaleAll) return;
                        var ln = wkEl('i', 'wk-pline ' + cls);
                        ln.style.left = (100 * minutes / scaleAll) + '%';
                        track.appendChild(ln);
                        tipFor(ln, title, big, rowsFn);
                    };
                    vline(e.expected, 'wk-pl-today', daText('Target by ', 'Mål pr. ') + dayLbl(new Date()), wkHM(e.expected), function () {
                        return [[null, daText('Worked + paid off so far', 'Arbejdet + afspadseret indtil nu'), wkHM(w + (e.credited || 0)), null], [null, daText('Right now', 'Lige nu'), wkSigned(e.balance), e.balance < 0 ? 'behind' : 'ahead']];
                    });
                    vline(e.target, 'wk-pl-end', daText('Target by ', 'Mål pr. ') + dayLbl(wkIsoToDate(card.to)), wkHM(e.target), function () {
                        return [[null, daText('Worked + paid off + planned', 'Arbejdet + afspadseret + planlagt'), wkHM(e.total == null ? w + paid : e.total), null],
                            e.projected != null ? [null, e.projected < 0 ? daText('Short', 'Mangler') : daText('Over', 'Over'), wkHM(Math.abs(e.projected)), e.projected < 0 ? 'behind' : 'ahead'] : null].filter(Boolean);
                    });
                }
                row.appendChild(track);
                rowsBox.appendChild(row);
                (function (n, e, w, hasTarget, top) {
                    function at(ev) {
                        var r = rowsBox.getBoundingClientRect();
                        var lines = [[null, daText('Worked', 'Arbejdet'), wkHM(w), null]];
                        if (e && e.paid_off != null) lines.push([null, daText('Paid off', 'Afspadseret'), wkHM(e.paid_off), null]);
                        if (e && e.planned != null) lines.push([null, daText('Planned from tomorrow', 'Planlagt fra i morgen'), wkHM(e.planned), null]);
                        if (e && e.total != null) lines.push([null, daText('Worked + paid off + planned', 'Arbejdet + afspadseret + planlagt'), wkHM(e.total), null]);
                        if (hasTarget) lines.push([null, daText('Target', 'Mål'), wkHM(e.target), null]);
                        var big = hasTarget && e.projected != null ? (e.projected < 0 ? wkHM(-e.projected) + ' ' + daText('short of the target', 'under målet') : wkHM(e.projected) + ' ' + daText('over the target', 'over målet')) : wkHM(w);
                        rowTip.show(ev.clientX - r.left, row.offsetTop, row.offsetTop + row.offsetHeight, n || '—', big, lines);
                    }
                    top.addEventListener('pointermove', at);
                    top.addEventListener('pointerdown', at);
                    tipLeave(top, rowTip.hide);
                    vals.addEventListener('pointermove', at);
                    tipLeave(vals, rowTip.hide);
                })(n, e, w, hasTarget, top);
            });
            side.appendChild(rowsBox);
        }


        // A forgotten clock-out.
        if ((card.needs_fix || []).length) {
            var f = card.needs_fix[0], more = card.needs_fix.length - 1;
            var warn = wkEl('div', 'wk-alert');
            warn.appendChild(iconEl('triangle-alert', 'ic-lead'));
            var wt = wkEl('div', 'wk-alert-text');
            wt.appendChild(wkEl('b', null, daText('Missing clock-out', 'Mangler stempling ud')));
            wt.appendChild(wkEl('span', null, f.day + (f.place ? ' · ' + f.place : '') + ' · ' + daText('in at ', 'ind kl. ') + f.in
                + (more > 0 ? ' (+' + more + ')' : '') + '. ' + daText("Tell me when you left and I'll fix it.", 'Sig hvornår du gik, så retter jeg det.')));
            warn.appendChild(wt);
            side.appendChild(warn);
        }
        if (barsBox) {   // the day-by-day chart folds away; tapping a bar still picks its sessions below
            var dayDet = wkEl('details', 'wk-details wk-days');
            var daySum = wkEl('summary', null, (function (t) { return t.charAt(0).toUpperCase() + t.slice(1); })(wkWord(card.bucket_word || 'day', 2)) + (daysAvg ? ' · ' + daysAvg : ''));
            dayDet.appendChild(daySum);
            dayDet.appendChild(barsBox);
            dayDet.open = sel !== null || card._daysOpen === true;
            dayDet.addEventListener('toggle', function () { card._daysOpen = dayDet.open; });
            side.appendChild(dayDet);
        }
        wrap.appendChild(side);

        // ---- the lines: the whole range, or the bar you tapped ----
        var tile = null;
        function inScope(b) { return !sc || (sc.from <= b.from && b.to <= sc.to); }
        function sessionsFor(b) {
            if (inScope(b)) return sessions.filter(function (x) { return !x.date || (x.date >= b.from && x.date <= b.to); });
            var cached = card._cache && card._cache[b.from + '|' + b.to];
            return cached ? cached.filter(function (x) { return !hid[x.place || '']; }) : null;   // null = not loaded yet
        }
        function buildTile() {
            var ul = wkEl('ul', 'work-sessions');
            var b = sel !== null ? bars[sel] : null;
            var list = b ? sessionsFor(b) : sessions;

            if (b) {
                var hd = wkEl('li', 'wk-selhead');
                hd.appendChild(wkEl('span', 'wk-selname', wkBarTitle(card, b)));
                hd.appendChild(wkEl('span', 'wk-seltotal', b.minutes ? wchFmtMin(b.minutes) : '–'));
                if (complete) {
                    var clear = wkEl('button', 'wk-selclear');
                    clear.type = 'button';
                    clear.setAttribute('aria-label', daText('Show the whole period', 'Vis hele perioden'));
                    clear.appendChild(iconEl('x', 'ic-lead'));
                    clear.addEventListener('click', function () { choose(null); });
                    hd.appendChild(clear);
                }
                ul.appendChild(hd);
            }
            if (list === null) {
                ul.appendChild(wkEl('li', 'wk-note', daText('Loading…', 'Henter…')));
                wkFetchSessions(card, b).then(function () {
                    if (sel !== null && bars[sel] === b) swapTile();
                }).catch(function () {
                    if (sel !== null && bars[sel] === b) { ul.lastChild.textContent = daText("Couldn't load these.", 'Kunne ikke hente dem.'); }
                });
                return ul;
            }
            if (!list.length) {
                ul.appendChild(wkEl('li', 'wk-note', b ? daText('Nothing logged here.', 'Intet registreret her.') : daText('No time logged yet.', 'Ingen tid registreret endnu.')));
                return ul;
            }
            var g = wkGroupByDay(list);
            var byDay = g.keys.length > 1 || (b && b.from !== b.to);
            g.keys.forEach(function (k) {
                var grp = g.groups[k];
                if (byDay) {
                    var dh = wkEl('li', 'wk-day');
                    dh.appendChild(wkEl('span', null, grp.label));
                    if (grp.items.length > 1) dh.appendChild(wkEl('span', 'wk-day-total', wchFmtMin(grp.minutes)));   // one session: its own row says it
                    ul.appendChild(dh);
                }
                grp.items.forEach(function (x) {
                    var li = wkEl('li', 'wk-sess' + (x.ongoing ? ' is-live' : ''));
                    var when = wkEl('span', 'wk-when');
                    when.appendChild(wkEl('span', 'wk-time', x.in + ' – ' + (x.out || (x.ongoing ? daText('now', 'nu') : '?'))));
                    var canSet = !shared && card.query && x.in_id && !x.ongoing;
                    var where = wkEl(canSet ? 'button' : 'span', 'wk-where' + (x.place ? '' : (canSet ? ' is-unset' : ' is-none')) + (canSet ? ' is-set' : ''));
                    if (x.place) {
                        var dot = wkEl('i', 'wk-sw');
                        dot.style.background = colorOf(x.place);
                        where.appendChild(dot);
                        where.appendChild(document.createTextNode(x.place));
                    } else if (canSet) {
                        where.appendChild(document.createTextNode(daText('Set workplace', 'Vælg arbejdssted')));
                    }
                    if (canSet) {
                        where.type = 'button';
                        where.title = daText('Change workplace', 'Skift arbejdssted');
                        where.addEventListener('click', function (e) { e.stopPropagation(); wkPlaceChooser(wrap, card, x, li); });
                    }
                    when.appendChild(where);
                    li.appendChild(when);
                    li.appendChild(wkEl('span', 'wk-dur', x.duration));
                    ul.appendChild(li);
                });
            });
            return ul;
        }
        function swapTile() {
            var next = buildTile();
            if (tile && tile.parentNode) tile.parentNode.replaceChild(next, tile);
            tile = next;
        }
        function choose(i) {
            sel = i;
            card._sel = i;
            paintSel();
            swapTile();
        }

        // The raw list of work days folds away (open for a single day, or when a bar is tapped): the overview above is the answer, the lines are the detail.
        var det = wkEl('details', 'wk-details');
        var dsum = wkEl('summary', null);
        det.appendChild(dsum);
        function dsumText() {
            var n = sessions.length;
            dsum.textContent = daText('Sessions', 'Sessioner') + (multiDay ? ' · ' + n : '');
        }
        dsumText();
        det.open = !multiDay || sel !== null || card._open === true;
        det.addEventListener('toggle', function () { card._open = det.open; });
        tile = buildTile();
        det.appendChild(tile);
        wrap.appendChild(det);
        paintSel();
    }


    // ---------- Cycle (period) card ----------
    // Inner-seasons framing: the ring, centre and legend all key off these so colours
    // are consistent by construction. `clinical` is the medical phase name shown as a
    // subtitle. `cls` matches the CSS arc/swatch colour.
    var CYCLE_SEASONS = {
        winter: { icon: 'snowflake', label: 'Winter', cls: 'cyc-winter', clinical: 'menstrual' },
        spring: { icon: 'sprout',    label: 'Spring', cls: 'cyc-spring', clinical: 'follicular' },
        summer: { icon: 'sun',       label: 'Summer', cls: 'cyc-summer', clinical: 'ovulation' },
        autumn: { icon: 'leaf',      label: 'Autumn', cls: 'cyc-autumn', clinical: 'luteal' }
    };
    var CYCLE_SEASON_ORDER = ['winter', 'spring', 'summer', 'autumn'];
    var CYCLE_MOODS = ['😢', '😕', '😐', '🙂', '😄'];

    function cycShortDate(iso) {
        if (!iso) return '';
        var p = String(iso).split('-');
        if (p.length !== 3) return iso;
        var d = new Date(+p[0], +p[1] - 1, +p[2]);
        var days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        var mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        return days[d.getDay()] + ' ' + d.getDate() + ' ' + mon[d.getMonth()];
    }

    // Build the animated SVG "cycle ring": four phase arcs + a marker on today.
    function cycleRingSvg(card) {
        var L = card.cycle_length || 28;
        var pLen = card.period_length || 5;
        var ovDay = Math.max(2, L - 14);
        var fStart = Math.max(pLen + 1, ovDay - 5);
        var fEnd = Math.min(L, ovDay + 1);
        var cx = 90, r = 70, C = 2 * Math.PI * r;

        function arc(a, b, cls) {
            if (b < a) return '';
            var startFrac = (a - 1) / L;
            var seg = ((b - a + 1) / L) * C;
            var rot = startFrac * 360 - 90;
            return '<circle class="cyc-arc ' + cls + '" cx="' + cx + '" cy="' + cx + '" r="' + r
                + '" fill="none" stroke-width="14" stroke-linecap="butt"'
                + ' stroke-dasharray="' + seg.toFixed(2) + ' ' + (C - seg).toFixed(2) + '"'
                + ' transform="rotate(' + rot.toFixed(2) + ' ' + cx + ' ' + cx + ')"/>';
        }

        var arcs;
        if ((card.seasons || []).length) {
            // Server-computed season ranges (Momkind boundaries) — one source of truth.
            arcs = card.seasons.map(function (x) {
                return arc(x.from_day, Math.min(x.to_day, L), 'cyc-' + x.season);
            }).join('');
        } else {
            arcs = arc(1, pLen, 'cyc-winter')
                + arc(pLen + 1, fStart - 1, 'cyc-spring')
                + arc(fStart, fEnd, 'cyc-summer')
                + arc(fEnd + 1, L, 'cyc-autumn');
        }

        var day = Math.min(Math.max(card.cycle_day || 1, 1), L);
        var markAngle = ((day - 0.5) / L) * 360;
        var marker = '<g transform="rotate(' + markAngle.toFixed(2) + ' ' + cx + ' ' + cx + ')">'
            + '<circle class="cyc-marker" cx="' + cx + '" cy="' + (cx - r) + '" r="9"/></g>';

        var sMeta = CYCLE_SEASONS[card.season] || null;
        var center = '<svg class="cyc-emoji ' + (sMeta ? sMeta.cls : '') + '" x="75" y="56" width="30" height="30" viewBox="0 0 24 24"'
            + ' fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
            + (ICONS[sMeta ? sMeta.icon : 'flower-2'] || '') + '</svg>'
            + '<text class="cyc-dayn" x="90" y="108" text-anchor="middle">Day ' + day + '</text>';

        return '<svg class="cyc-ring" viewBox="0 0 180 180" width="180" height="180" aria-hidden="true">'
            + '<circle class="cyc-track" cx="90" cy="90" r="70" fill="none" stroke-width="14"/>'
            + arcs + marker + center + '</svg>';
    }

    function renderCycle(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card cycle-card';
        buildCycle(wrap, card);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    function buildCycle(wrap, card) {
        wrap.innerHTML = '';
        var readOnly = !!card.read_only;

        var title = document.createElement('div');
        title.className = 'plan-card-title';
        title.textContent = card.owner && card.owner.name
            ? card.owner.name + '’s cycle'
            : 'Cycle';
        wrap.appendChild(title);

        if (!card.has_data) {
            var empty = document.createElement('div');
            empty.className = 'cycle-empty';
            empty.textContent = readOnly
                ? 'No periods logged yet.'
                : 'No periods logged yet. Log when your period starts and I’ll predict the next one.';
            wrap.appendChild(empty);
            if (!readOnly) wrap.appendChild(cycleLogControls(wrap, card));
            return;
        }

        var showFertile = !!card.show_fertile;
        var isSummer = card.season === 'summer';

        // Ring + season label (season primary, clinical phase as subtitle).
        var ring = document.createElement('div');
        ring.className = 'cycle-ring-wrap';
        ring.innerHTML = cycleRingSvg(card);
        var phaseLbl = document.createElement('div');
        phaseLbl.className = 'cycle-phase';
        var seasonName = document.createElement('span');
        seasonName.className = 'cycle-season';
        setIconText(seasonName, (CYCLE_SEASONS[card.season] || {}).icon, card.season_label || '');
        phaseLbl.appendChild(seasonName);
        // Clinical subtitle — hidden for the summer/fertile phase when fertility is off.
        if (!(isSummer && !showFertile)) {
            var sub = document.createElement('span');
            sub.className = 'cycle-phase-sub';
            sub.textContent = card.phase_label + (card.predicted ? '' : ' · estimate');
            phaseLbl.appendChild(sub);
        }
        ring.appendChild(phaseLbl);
        wrap.appendChild(ring);

        // What this season tends to feel like + how long it lasts this cycle.
        if (card.season_note) {
            var note = document.createElement('div');
            note.className = 'cycle-season-note';
            var cur = (card.seasons || []).filter(function (x) { return x.season === card.season; })[0];
            note.textContent = card.season_note
                + (cur ? ' (' + cycShortDate(cur.from) + ' – ' + cycShortDate(cur.to) + ', ' + cur.days + ' day' + (cur.days === 1 ? '' : 's') + ')' : '');
            wrap.appendChild(note);
        }

        // Legend (fixes colour↔phase clarity): a swatch per season.
        var legend = document.createElement('div');
        legend.className = 'cycle-legend';
        CYCLE_SEASON_ORDER.forEach(function (s) {
            var meta = CYCLE_SEASONS[s];
            var item = document.createElement('span');
            item.className = 'cycle-legend-item' + (card.season === s ? ' on' : '');
            var sw = document.createElement('span');
            sw.className = 'cycle-swatch ' + meta.cls;
            var txt = document.createElement('span');
            // Hide the "ovulation/fertile" clinical word on summer when fertility is off.
            var clin = (s === 'summer' && !showFertile) ? '' : ' · ' + meta.clinical;
            setIconText(txt, meta.icon, meta.label + clin);
            item.appendChild(sw);
            item.appendChild(txt);
            legend.appendChild(item);
        });
        wrap.appendChild(legend);

        // Countdown.
        var count = document.createElement('div');
        count.className = 'cycle-count';
        var du = card.days_until;
        if (du === 0) count.innerHTML = '<b>Period expected today</b>';
        else if (du > 0) count.innerHTML = 'Next period in <b>' + du + '</b> day' + (du === 1 ? '' : 's') + ' · ' + cycShortDate(card.next_period);
        else count.innerHTML = '<b>' + Math.abs(du) + '</b> day' + (du === -1 ? '' : 's') + ' late · expected ' + cycShortDate(card.next_period);
        wrap.appendChild(count);

        // Fertile window — shown only when enabled (clearly an estimate, not contraception).
        if (showFertile) {
            var fert = document.createElement('div');
            fert.className = 'cycle-fertile' + (card.in_fertile ? ' active' : '');
            fert.innerHTML = icon('sun', 'ic-lead') + 'Fertile window (est.): ' + cycShortDate(card.fertile_from) + ' – ' + cycShortDate(card.fertile_to)
                + '<span class="cycle-caveat">estimate for planning, not contraception</span>';
            wrap.appendChild(fert);
        }
        // Toggle to show/hide the fertile window (own view only).
        if (!readOnly) {
            var toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.className = 'cycle-fertile-toggle';
            toggle.textContent = showFertile ? 'Hide fertile window' : 'Show fertile window';
            toggle.addEventListener('click', function () { cyclePost({ action: 'toggle_fertile' }, wrap); });
            wrap.appendChild(toggle);
        }

        // Mood / energy.
        wrap.appendChild(cycleMoodEnergy(wrap, card, readOnly));

        // Recent periods.
        if (card.recent && card.recent.length) {
            var rec = document.createElement('div');
            rec.className = 'cycle-recent';
            var rh = document.createElement('div');
            rh.className = 'cycle-recent-head';
            rh.textContent = 'Recent';
            rec.appendChild(rh);
            card.recent.forEach(function (p) {
                var row = document.createElement('div');
                row.className = 'cycle-recent-row';
                var lbl = document.createElement('span');
                var len = p.length ? ' · ' + p.length + 'd' : '';
                lbl.textContent = cycShortDate(p.start) + len;
                row.appendChild(lbl);
                if (!readOnly) {
                    var del = deleteButton('Remove period');
                    del.addEventListener('click', function () {
                        if (!window.confirm('Remove this logged period?')) return;
                        cyclePost({ action: 'remove', id: p.id }, wrap);
                    });
                    row.appendChild(del);
                }
                rec.appendChild(row);
            });
            wrap.appendChild(rec);
        }

        if (!readOnly) wrap.appendChild(cycleLogControls(wrap, card));

        if (card.season_source && card.season_source.url) {
            var src = document.createElement('a');
            src.className = 'cycle-source';
            src.href = card.season_source.url;
            src.target = '_blank';
            src.rel = 'noopener noreferrer';
            src.textContent = 'Seasons based on: ' + (card.season_source.title || 'source');
            wrap.appendChild(src);
        }

        // Two blocks (same order as before, so a phone looks identical): the ring + season
        // info, and the day-to-day part (mood/energy, history, logging). A wide desktop
        // panel shows them side by side.
        var colA = document.createElement('div'); colA.className = 'cycle-col cycle-col-a';
        var colB = document.createElement('div'); colB.className = 'cycle-col cycle-col-b';
        Array.prototype.slice.call(wrap.children).forEach(function (el) {
            if (el.classList.contains('plan-card-title')) return;
            var dayToDay = el.classList.contains('cycle-mood') || el.classList.contains('cycle-recent')
                || el.classList.contains('cycle-log') || el.classList.contains('cycle-source');
            (dayToDay ? colB : colA).appendChild(el);
        });
        wrap.appendChild(colA);
        wrap.appendChild(colB);
    }

    function cycTodayIso() {
        var d = new Date();
        return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    }

    // Log controls: a start-date picker (defaults to today, can backdate) and the log
    // button. The button label reflects the chosen date.
    function cycleLogControls(wrap, card) {
        var box = document.createElement('div');
        box.className = 'cycle-log';
        var today = cycTodayIso();

        // Current period still going / ended (report #24): the Winter phase follows the
        // logged end of THIS period, so these move the ring instead of a fixed day count.
        if (card.has_data && card.cycle_day && card.cycle_day <= 14) {
            var cur = document.createElement('div');
            cur.className = 'cycle-current';
            var still = document.createElement('button');
            still.type = 'button';
            still.className = 'cycle-fertile-toggle';
            setIconText(still, card.period_ongoing ? 'check' : 'droplet', 'Still going today');
            still.disabled = !!card.period_ongoing;
            still.addEventListener('click', function () { still.disabled = true; cyclePost({ action: 'ongoing' }, wrap); });
            cur.appendChild(still);
            if (card.season === 'winter') {
                var ended = document.createElement('button');
                ended.type = 'button';
                ended.className = 'cycle-fertile-toggle';
                ended.textContent = 'Ended today';
                ended.addEventListener('click', function () { ended.disabled = true; cyclePost({ action: 'ended' }, wrap); });
                cur.appendChild(ended);
            }
            box.appendChild(cur);
        }

        var dateRow = document.createElement('label');
        dateRow.className = 'cycle-date-row';
        var dateLbl = document.createElement('span');
        dateLbl.textContent = 'Started';
        var dateIn = document.createElement('input');
        dateIn.type = 'date';
        dateIn.className = 'cycle-date-input';
        dateIn.value = today;
        dateIn.max = today; // no logging a period in the future
        dateRow.appendChild(dateLbl);
        dateRow.appendChild(dateIn);

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cycle-log-btn';
        function syncBtn() {
            btn.textContent = (dateIn.value === today || !dateIn.value)
                ? '＋ Period started today'
                : '＋ Log period · ' + cycShortDate(dateIn.value);
        }
        syncBtn();
        dateIn.addEventListener('change', syncBtn);
        btn.addEventListener('click', function () {
            btn.disabled = true;
            cyclePost({ action: 'log', start_date: dateIn.value || today }, wrap);
        });

        box.appendChild(dateRow);
        box.appendChild(btn);
        return box;
    }

    function moodColor(level) {
        return ['#f87171', '#fb923c', '#fbbf24', '#a3e635', '#34d399'][Math.max(1, Math.min(5, level)) - 1];
    }

    // A 1–5 picker row for mood (emoji faces) or energy (rising bars).
    function moodEnergyPicker(wrap, card, key, label, emojis) {
        var row = document.createElement('div');
        row.className = 'cycle-me-row';
        var lbl = document.createElement('span');
        lbl.className = 'cycle-me-label';
        lbl.textContent = label;
        row.appendChild(lbl);
        var opts = document.createElement('div');
        opts.className = 'cycle-me-opts';
        var current = key === 'mood' ? card.mood_today : card.energy_today;
        for (var i = 1; i <= 5; i++) {
            (function (level) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'cycle-me-opt' + (current === level ? ' on' : '') + (emojis ? ' is-mood' : ' is-energy');
                b.title = label + ' ' + level;
                if (emojis) {
                    b.textContent = emojis[level - 1];
                } else {
                    var fill = document.createElement('span');
                    fill.className = 'cycle-energy-fill';
                    fill.style.height = (level * 16 + 12) + '%';
                    b.appendChild(fill);
                }
                b.addEventListener('click', function () {
                    var body = { action: 'log_day' };
                    body[key] = level;
                    cyclePost(body, wrap);
                });
                opts.appendChild(b);
            })(i);
        }
        row.appendChild(opts);
        return row;
    }

    // Mood & energy section: today's pickers (own view) + a 14-day trend strip
    // (dot = mood colour, bar = energy height).
    function cycleMoodEnergy(wrap, card, readOnly) {
        var box = document.createElement('div');
        box.className = 'cycle-mood';
        var head = document.createElement('div');
        head.className = 'cycle-mood-head';
        head.textContent = readOnly ? 'Mood & energy' : 'How do you feel today?';
        box.appendChild(head);

        if (!readOnly) {
            box.appendChild(moodEnergyPicker(wrap, card, 'mood', 'Mood', CYCLE_MOODS));
            box.appendChild(moodEnergyPicker(wrap, card, 'energy', 'Energy', null));
        }

        if (card.trend && card.trend.length) {
            var trend = document.createElement('div');
            trend.className = 'cycle-trend';
            var trendTip = wkTipFor(trend);
            card.trend.forEach(function (d) {
                var col = document.createElement('div');
                col.className = 'cycle-trend-col';
                (function (col, d) {
                    function at() {
                        var rows3 = [];
                        if (d.mood) rows3.push([moodColor(d.mood), 'Mood', String(d.mood), null]);
                        if (d.energy) rows3.push([null, 'Energy', String(d.energy), null]);
                        trendTip.show(col.offsetLeft + col.offsetWidth / 2, col.offsetTop, col.offsetTop + col.offsetHeight, d.date, '', rows3);
                    }
                    col.addEventListener('pointerenter', at);
                    col.addEventListener('pointerdown', at);
                    tipLeave(col, trendTip.hide);
                })(col, d);
                var dot = document.createElement('span');
                dot.className = 'cycle-trend-mood' + (d.mood ? '' : ' empty');
                if (d.mood) dot.style.background = moodColor(d.mood);
                var barWrap = document.createElement('span');
                barWrap.className = 'cycle-trend-barwrap';
                var bar = document.createElement('span');
                bar.className = 'cycle-trend-bar' + (d.energy ? '' : ' empty');
                if (d.energy) bar.style.height = (d.energy * 20) + '%';
                barWrap.appendChild(bar);
                col.appendChild(dot);
                col.appendChild(barWrap);
                trend.appendChild(col);
            });
            box.appendChild(trend);
            var tl = document.createElement('div');
            tl.className = 'cycle-trend-legend';
            tl.textContent = 'Last 14 days · dot = mood, bar = energy';
            box.appendChild(tl);
        }
        return box;
    }

    function cyclePost(body, wrap) {
        return fetch('/api/cycle.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(body)
        }).then(function (r) { return r.json(); }).then(function (res) {
            if (res && res.card) buildCycle(wrap, res.card);
        }).catch(function () { /* non-fatal */ });
    }


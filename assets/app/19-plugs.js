    // ---- Smart-plug power card (kind 'plug_power', from get_plug_power) ----------------
    // Per plug: its name, what it draws now, the energy / cost of the period and little bars (hours for a day, days for a week / month).
    // Plugs are named by the assistant ("call that plug the dryer").
    function renderPlugPower(card) {
        clearEmptyHint();
        var wrap = wkEl('div', 'plan-card plug-card');
        buildPlugPower(wrap, card);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }
    function plugNum(n, d) { return n.toFixed(d).replace('.', daText('.', ',')); }
    function plugFmtW(w) { return w >= 1000 ? plugNum(w / 1000, 2) + ' kW' : Math.round(w) + ' W'; }
    function plugFmtKwh(k) { return k > 0 && k < 0.01 ? Math.round(k * 1000) + ' Wh' : plugNum(k, k >= 10 ? 1 : 2) + ' kWh'; }   // a few minutes of a plug is a few Wh: "0.00 kWh" would read as nothing
    function plugFmtKr(c) { return c == null ? '–' : plugNum(c, 2) + ' kr'; }
    // The live refresh patches the numbers in place (same elements, no redraw), so the card never blinks or loses its scroll under your hands while you type.
    function plugSig(card) { return (card.period || '') + '|' + (card.setup || '') + '|' + (card.total_cost == null ? 'n' : 'c') + '|' + (card.plugs || []).map(function (p) { return p.plug + (p.cost == null ? 'n' : 'c') + (p.bars || []).length; }).join(','); }
    function plugPatch(wrap, card) {
        var R = wrap._plugRefs;
        if (!R || R.sig !== plugSig(card)) return false;
        R.total.textContent = plugFmtKwh(card.total_kwh || 0);
        if (R.cost) R.cost.textContent = plugFmtKr(card.total_cost);
        R.now.textContent = daText('Drawing now ', 'Trækker nu ') + plugFmtW(card.live_watts || 0);
        (card.plugs || []).forEach(function (p) {
            var r = R.rows[p.plug];
            if (!r) return;
            var stale = p.age_s > 600;
            r.li.classList.toggle('is-stale', stale);
            r.dot.className = 'plug-dot' + (stale ? ' off' : (p.on === false ? ' idle' : ''));
            r.w.textContent = stale ? daText('offline', 'offline') : (p.on === false ? daText('off', 'slukket') : plugFmtW(p.watts));
            r.seen.textContent = plugSeen(p.age_s);
            r.kwh.textContent = plugFmtKwh(p.kwh);
            r.kr.textContent = plugFmtKr(p.cost);
            var mx = Math.max.apply(null, (p.bars || []).map(function (b) { return b.k; }).concat([0.0001]));
            (p.bars || []).forEach(function (b, i) {
                var c = r.bars[i];
                if (!c) return;
                c.style.height = (b.k > 0 ? Math.max(6, Math.round(100 * b.k / mx)) : 3) + '%';
                c.classList.toggle('is-empty', b.k <= 0);
                c.title = b.l + ' · ' + plugFmtKwh(b.k);
            });
        });
        return true;
    }
    function plugSeen(age) { return age < 90 ? daText('reporting now', 'melder nu') : (age < 3600 ? daText('last report ', 'sidste melding for ') + Math.round(age / 60) + daText(' min ago', ' min siden') : daText('last report ', 'sidste melding for ') + Math.round(age / 3600) + daText(' h ago', ' t siden')); }
    function buildPlugPower(wrap, card) {
        wrap.innerHTML = '';
        wrap._plugRefs = null;
        var head = wkEl('div', 'plan-card-title');
        var ttl = wkEl('span', 'plug-title');
        setIconText(ttl, 'zap', daText('Plug power', 'Stikkontakter'));
        head.appendChild(ttl);
        // The date (or span of dates) the numbers below cover, small and quiet.
        var df = card.from ? new Date(card.from + 'T12:00:00') : null, dt = card.to ? new Date(card.to + 'T12:00:00') : null;
        if (df && dt && !isNaN(df.getTime()) && !isNaN(dt.getTime())) {
            var loc = daText('en-GB', 'da-DK'), dm = { day: 'numeric', month: 'short' };
            var rng = card.from === card.to
                ? df.toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'short' })
                : df.toLocaleDateString(loc, dm) + ' – ' + dt.toLocaleDateString(loc, dm);
            head.appendChild(wkEl('span', 'plug-date', rng));
        }
        wrap.appendChild(head);

        var seg = wkEl('div', 'prog-seg plug-seg');
        [['today', 'Today', 'I dag'], ['yesterday', 'Yesterday', 'I går'], ['week', '7 days', '7 dage'], ['month', '30 days', '30 dage']].forEach(function (m) {
            var b = wkEl('button', 'prog-seg-btn' + (m[0] === card.period ? ' on' : ''), daText(m[1], m[2]));
            b.type = 'button';
            b.addEventListener('click', function () {
                if (m[0] === card.period) return;
                wrap.classList.add('loading');
                fetch('/api/card.php?for=plug_power&period=' + encodeURIComponent(m[0]), { credentials: 'same-origin' })
                    .then(function (r) { return r.ok ? r.json() : null; })
                    .then(function (j) {
                        wrap.classList.remove('loading');
                        if (j && j.card) {
                            buildPlugPower(wrap, j.card);
                            if (panelKind === 'plug_power' && cardPanelBody.contains(wrap)) panelCard = j.card;
                        } else toast(daText('Could not load that period.', 'Kunne ikke hente den periode.'));
                    }).catch(function () { wrap.classList.remove('loading'); toast(daText('Network error.', 'Netværksfejl.')); });
            });
            seg.appendChild(b);
        });
        wrap.appendChild(seg);

        if (card.setup) {
            wrap.appendChild(wkEl('div', 'prog-empty', card.setup === 'no_tables'
                ? daText('Plug monitoring is not set up on the server yet.', 'Overvågning af stikkontakter er ikke sat op på serveren endnu.')
                : daText('No plug has reported yet. Ask me for the plug script and put it on each plug.', 'Ingen stikkontakt har meldt sig endnu. Bed mig om stikkontakt-scriptet og læg det på hver stikkontakt.')));
            return;
        }

        var sum = wkEl('div', 'plug-sum');
        var big = wkEl('div', 'plug-big');
        big.appendChild(wkEl('span', 'plug-big-n', plugFmtKwh(card.total_kwh || 0)));
        if (card.total_cost != null) big.appendChild(wkEl('span', 'plug-big-sub', plugFmtKr(card.total_cost)));
        sum.appendChild(big);
        var nowEl = wkEl('div', 'plug-now', daText('Drawing now ', 'Trækker nu ') + plugFmtW(card.live_watts || 0));
        sum.appendChild(nowEl);
        wrap.appendChild(sum);
        var refs = { sig: plugSig(card), total: big.firstChild, cost: card.total_cost != null ? big.lastChild : null, now: nowEl, rows: {} };
        wrap._plugRefs = refs;

        var list = wkEl('ul', 'plug-list');
        (card.plugs || []).forEach(function (p) {
            var stale = p.age_s > 600;
            var li = wkEl('li', 'plug-row' + (stale ? ' is-stale' : ''));
            var top = wkEl('div', 'plug-top');
            var nm = wkEl('span', 'plug-name');
            nm.appendChild(wkEl('i', 'plug-dot' + (stale ? ' off' : (p.on === false ? ' idle' : ''))));
            nm.appendChild(document.createTextNode(p.label));
            top.appendChild(nm);
            var wEl = wkEl('span', 'plug-w', stale ? daText('offline', 'offline') : (p.on === false ? daText('off', 'slukket') : plugFmtW(p.watts)));
            top.appendChild(wEl);
            li.appendChild(top);
            var seenEl = wkEl('div', 'plug-seen', plugSeen(p.age_s));
            li.appendChild(seenEl);
            var mid = wkEl('div', 'plug-mid');
            var kwhEl = wkEl('span', null, plugFmtKwh(p.kwh)), krEl = wkEl('span', 'muted', plugFmtKr(p.cost));
            mid.appendChild(kwhEl);
            mid.appendChild(krEl);
            li.appendChild(mid);
            var mx = Math.max.apply(null, (p.bars || []).map(function (b) { return b.k; }).concat([0.0001]));
            var bars = wkEl('div', 'plug-bars' + ((p.bars || []).length > 12 ? ' dense' : ''));
            var barEls = [];
            (p.bars || []).forEach(function (b) {
                var c = wkEl('span', 'plug-bar' + (b.k <= 0 ? ' is-empty' : ''));
                c.style.height = (b.k > 0 ? Math.max(6, Math.round(100 * b.k / mx)) : 3) + '%';
                c.title = b.l + ' · ' + plugFmtKwh(b.k);
                bars.appendChild(c);
                barEls.push(c);
            });
            refs.rows[p.plug] = { li: li, dot: nm.firstChild, w: wEl, seen: seenEl, kwh: kwhEl, kr: krEl, bars: barEls };
            li.appendChild(bars);
            // The x axis under the bars: every 6th hour for a day, each day for a week, every 5th day for a month (the last one always).
            var nb = (p.bars || []).length, step = card.bucket === 'hour' ? 6 : (nb <= 8 ? 1 : 5);
            var ax = wkEl('div', 'plug-axis' + (nb > 12 ? ' dense' : ''));
            (p.bars || []).forEach(function (b, i) {
                var lab = (i % step === 0 || (step > 1 && i === nb - 1 && (nb - 1) % step > 2)) ? (card.bucket === 'hour' ? ('0' + b.l).slice(-2) : b.l) : '';
                ax.appendChild(wkEl('span', null, lab));
            });
            li.appendChild(ax);
            list.appendChild(li);
        });
        wrap.appendChild(list);
        wrap.appendChild(wkEl('div', 'plug-foot', card.total_cost == null
            ? daText('Cost needs the hourly electricity prices, which were not available.', 'Prisen kræver de timevise elpriser, som ikke var tilgængelige.')
            : daText('Cost at the all-in hourly price incl. VAT.', 'Pris ved den samlede timepris inkl. moms.')));
    }

    // ---- Appliance profiles (kind 'plug_profile', from get_plug_profile) ---------------
    // Per white good: the typical run (mean watts by minute, with the lowest / highest run as a band), its energy, and what one run costs if it starts now or at each
    // hour ahead with the hourly electricity price (the cheapest start highlighted).
    function renderPlugProfile(card) {
        clearEmptyHint();
        var wrap = wkEl('div', 'plan-card plug-card plug-prof');
        buildPlugProfile(wrap, card);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }
    function plugDur(min) { return min >= 60 ? Math.floor(min / 60) + 'h' + (min % 60 ? ' ' + (min % 60) + 'm' : '') : min + 'm'; }
    function plugProfileSvg(p, run) {
        var dims = chartDims(320, 130), W = dims[0], H = dims[1], padL = 6, padR = 6, padT = 14, padB = 20;
        var cv = p.curve || [], n = cv.length;
        if (!n) return '';
        var rc = run && run.curve && run.curve.length ? run.curve : null;
        var mx = Math.max.apply(null, cv.map(function (c) { return c.hi; }).concat(rc || [], [1]));
        var iw = W - padL - padR, ih = H - padT - padB;
        var span = (cv[n - 1].m + p.bucket_min) || 1;
        function X(m) { return padL + iw * m / span; }
        function Y(w) { return padT + ih - ih * w / mx; }
        var top = '', bot = '', line = '';
        cv.forEach(function (c, i) {
            var x0 = X(c.m), x1 = X(c.m + p.bucket_min);
            top += (i ? 'L' : 'M') + x0.toFixed(1) + ' ' + Y(c.hi).toFixed(1) + 'L' + x1.toFixed(1) + ' ' + Y(c.hi).toFixed(1);
            line += (i ? 'L' : 'M') + x0.toFixed(1) + ' ' + Y(c.w).toFixed(1) + 'L' + x1.toFixed(1) + ' ' + Y(c.w).toFixed(1);
        });
        for (var i = n - 1; i >= 0; i--) {
            bot += 'L' + X(cv[i].m + p.bucket_min).toFixed(1) + ' ' + Y(cv[i].lo).toFixed(1) + 'L' + X(cv[i].m).toFixed(1) + ' ' + Y(cv[i].lo).toFixed(1);
        }
        var rline = '';
        if (rc) {   // the chosen run on the same buckets, cut off where the average run ends
            rc.forEach(function (w, i) {
                var m0 = i * p.bucket_min;
                if (m0 >= span) return;
                rline += (rline ? 'L' : 'M') + X(m0).toFixed(1) + ' ' + Y(w).toFixed(1) + 'L' + X(Math.min(span, m0 + p.bucket_min)).toFixed(1) + ' ' + Y(w).toFixed(1);
            });
        }
        var band = p.runs > 1 ? '<path class="pp-band" d="' + top + bot + 'Z"/>' : '';
        var area = line + 'L' + X(span).toFixed(1) + ' ' + Y(0).toFixed(1) + 'L' + X(0).toFixed(1) + ' ' + Y(0).toFixed(1) + 'Z';
        var ticks = '', stepMin = span > 150 ? 60 : (span > 60 ? 30 : 15);
        for (var m = 0; m <= span; m += stepMin) {
            ticks += '<text class="pp-xlab" x="' + X(m).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="' + (m === 0 ? 'start' : 'middle') + '">' + (m === 0 ? '0' : plugDur(m)) + '</text>';
        }
        return '<svg class="pp-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img">'
            + '<line class="pp-grid" x1="' + padL + '" y1="' + Y(0) + '" x2="' + (W - padR) + '" y2="' + Y(0) + '"/>'
            + '<text class="pp-ylab" x="' + padL + '" y="' + (padT - 4) + '">' + plugFmtW(mx) + daText(' power', ' effekt') + '</text>'
            + '<text class="pp-ylab" x="' + (W - padR) + '" y="' + (padT - 4) + '" text-anchor="end">' + daText('minutes since start', 'minutter siden start') + '</text>'
            + band + '<path class="pp-area" d="' + area + '"/><path class="pp-line' + (rline ? ' dim' : '') + '" d="' + line + '"/>' + (rline ? '<path class="pp-runline" d="' + rline + '"/>' : '') + ticks
            + '<line class="pp-hline" x1="0" y1="' + padT + '" x2="0" y2="' + Y(0) + '" style="display:none"/></svg>';
    }
    // Draws the run profile and lets you hover / touch it: the minute into the run, the average power there and (with several runs) the lowest to highest.
    function plugProfileMount(box, p, run) {
        box.innerHTML = plugProfileSvg(p, run);
        var svg = box.querySelector('svg'), cv = p.curve || [];
        if (!svg || !cv.length) return;
        box.style.position = 'relative';
        var vb = svg.viewBox.baseVal, W = vb.width, padL = 6, padR = 6, iw = W - padL - padR, span = (cv[cv.length - 1].m + p.bucket_min) || 1;
        var hl = svg.querySelector('.pp-hline'), tip = wkEl('div', 'pp-tip'); tip.style.display = 'none'; box.appendChild(tip);
        function hide() { hl.style.display = 'none'; tip.style.display = 'none'; }
        function at(ev) {
            var r = svg.getBoundingClientRect();
            if (!r.width) return;
            var m = ((ev.clientX - r.left) / r.width * W - padL) / iw * span, c = null;
            cv.forEach(function (b) { if (m >= b.m && m < b.m + p.bucket_min) c = b; });
            if (!c) return hide();
            var gx = padL + iw * (c.m + p.bucket_min / 2) / span;
            hl.setAttribute('x1', gx.toFixed(1)); hl.setAttribute('x2', gx.toFixed(1)); hl.style.display = '';
            tip.innerHTML = '';
            tip.appendChild(wkEl('div', 'pp-tip-t', plugDur(Math.round(c.m)) + (p.bucket_min > 1 ? '–' + plugDur(Math.round(c.m + p.bucket_min)) : '')));
            tip.appendChild(wkEl('b', null, plugFmtW(c.w)));
            if (p.runs > 1) tip.appendChild(wkEl('div', 'pp-tip-t', plugFmtW(c.lo) + ' – ' + plugFmtW(c.hi)));
            var rw = run && run.curve ? run.curve[Math.round(c.m / p.bucket_min)] : null;
            if (rw != null) tip.appendChild(wkEl('div', 'pp-tip-t pp-tip-run', daText('This run: ', 'Denne kørsel: ') + plugFmtW(rw)));
            tip.style.display = '';
            var gpx = gx / W * r.width, tw = tip.offsetWidth;
            tip.style.left = Math.max(0, Math.min(r.width - tw, gpx - tw / 2)) + 'px';
        }
        svg.addEventListener('pointermove', at);
        svg.addEventListener('pointerdown', at);
        tipLeave(svg, hide);
        svg.style.touchAction = 'pan-y';
    }
    // A row of cells shaded by how many runs fall in it (hour of day, weekday), with a short label under or in each; the tooltip has the count.
    function plugHeat(counts, label, under, tipFn) {
        var mx = Math.max.apply(null, counts.concat([1])), box = wkEl('div', 'pp-heat' + (under ? ' under' : ''));
        box.style.gridTemplateColumns = 'repeat(' + counts.length + ', 1fr)';
        var heatTip = wkTipFor(box);
        counts.forEach(function (c, i) {
            var cell = wkEl('div', 'pp-hc', under ? '' : label(i));
            cell.style.background = c ? 'color-mix(in srgb, var(--accent) ' + Math.round(25 + 65 * c / mx) + '%, var(--panel))' : 'var(--panel-2)';
            (function (cell, i, c) {
                function at() { heatTip.show(cell.offsetLeft + cell.offsetWidth / 2, cell.offsetTop, cell.offsetTop + cell.offsetHeight, String(tipFn(i, c)), '', []); }
                cell.addEventListener('pointerenter', at);
                cell.addEventListener('pointerdown', at);
                tipLeave(cell, heatTip.hide);
            })(cell, i, c);
            box.appendChild(cell);
        });
        if (!under) return box;
        var out = wkEl('div', 'pp-heatwrap');
        out.appendChild(box);
        var lab = wkEl('div', 'pp-heatlab');
        lab.style.gridTemplateColumns = 'repeat(' + counts.length + ', 1fr)';
        counts.forEach(function (c, i) { lab.appendChild(wkEl('span', null, label(i))); });
        out.appendChild(lab);
        return out;
    }
    var plugProfSel = { sel: undefined, prog: undefined, off: {}, pick: {}, run: {} };   // what was picked survives the live refresh that redraws the card
    try { plugProfSel.off = JSON.parse(localStorage.getItem('kachowPlanOff') || '{}') || {}; } catch (e) { plugProfSel.off = {}; }
    function plugColor(card, plug) {
        var ids = ((card.use && card.use.plugs) || card.plugs || []).map(function (p) { return p.plug; }).sort();   // one colour per plug in every view of the card
        return seriesColor(Math.max(0, ids.indexOf(plug)));
    }
    // The programme an appliance is planned with: the one picked in its detail view, else its biggest.
    function plugPlanProg(pl) {
        var pk = plugProfSel.pick[pl.plug], ps = pl.programmes || [];
        return ps.filter(function (g) { return String(g.n) === pk; })[0] || ps.filter(function (g) { return !g.other; })[0] || ps[0];
    }
    function plugClock(ts) { var d = new Date(ts * 1000); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
    function plugDay(ts, nowTs) {
        var a = new Date(ts * 1000), b = new Date(nowTs * 1000);
        a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0);
        var diff = Math.round((a - b) / 86400000);
        if (diff <= 0) return daText('today', 'i dag');
        if (diff === 1) return daText('tomorrow', 'i morgen');
        return new Date(ts * 1000).toLocaleDateString(daText('en-GB', 'da-DK'), { weekday: 'long' });
    }
    // ---- Plugs card: the live ring and the consumption view ----------------------------------------------------------------------------------------
    // The merged 'Plugs' card opens on the planner ("When should I run them?"). A small ring in its corner shows what the plugs draw right now; tapping it opens the
    // consumption view (period, stacked bars per plug, one row per plug). Both refresh themselves every 5 s while on screen: the numbers are patched in place.
    var plugUseSt = { period: 'today', data: null };
    // An icon for the plug from what the user called it ("Dishwasher", "Opvaskemaskine", "Tørretumbler"); the plain plug when nothing fits. The dish test comes first: "dishwasher" contains "wash".
    function plugIconFor(label) {
        var l = String(label || '').toLowerCase();
        var map = [[/opvask|dish/, 'utensils'], [/vask|wash|laundry/, 'washing-machine'], [/tør|dry|tumbl/, 'wind'], [/køl|fryser|frys|fridge|freez/, 'refrigerator'], [/lamp|lys|light/, 'lamp'],
            [/\btv\b|fjernsyn|telev/, 'tv'], [/mikro|micro|ovn|oven/, 'microwave'], [/router|wifi|modem/, 'router'], [/laptop/, 'laptop'], [/\bpc\b|computer|skærm|monitor|desk|screen/, 'monitor']];
        for (var i = 0; i < map.length; i++) if (map[i][0].test(l)) return map[i][1];
        return 'plug';
    }
    // A ring that fills with the draw (square-root scale so 100 W is visible next to a 2 kW kettle), the watts in the middle.
    function plugRing(size, sw) {
        var r = (size - sw) / 2, c = 2 * Math.PI * r, m = size / 2;
        var el = wkEl('span', 'pr' + (size > 50 ? ' big' : ''));
        el.style.width = el.style.height = size + 'px';
        el.innerHTML = '<svg viewBox="0 0 ' + size + ' ' + size + '" aria-hidden="true"><circle class="pr-track" cx="' + m + '" cy="' + m + '" r="' + r + '" stroke-width="' + sw + '"/>'
            + '<circle class="pr-arc" cx="' + m + '" cy="' + m + '" r="' + r + '" stroke-width="' + sw + '" stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + c.toFixed(2) + '" transform="rotate(-90 ' + m + ' ' + m + ')"/></svg>'
            + '<span class="pr-t"><b></b><i></i></span>';
        var arc = el.querySelector('.pr-arc'), val = el.querySelector('b'), unit = el.querySelector('i');
        return {
            el: el,
            set: function (w) {
                w = Math.max(0, +w || 0);
                arc.style.strokeDashoffset = (c * (1 - (w > 1 ? Math.min(1, Math.sqrt(w / 2500)) : 0))).toFixed(2);
                val.textContent = w >= 1000 ? plugNum(w / 1000, 1) : String(Math.round(w));
                unit.textContent = w >= 1000 ? 'kW' : 'W';
                el.classList.toggle('idle', w < 1);
            }
        };
    }
    // Refreshes the consumption of the given period every 5 s while `wrap` is on screen; a redraw of the card (same element) cancels the old timer first.
    function plugLive(wrap, period, apply) {
        clearInterval(wrap._plugLive);
        wrap._plugLive = setInterval(function () {
            if (!wrap.isConnected) { clearInterval(wrap._plugLive); return; }
            if (document.visibilityState !== 'visible') return;
            fetch('/api/card.php?for=plug_power&period=' + encodeURIComponent(period()), { credentials: 'same-origin' })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (j) { if (j && j.card && wrap.isConnected) apply(j.card); })
                .catch(function () { /* keep what is shown */ });
        }, 5000);
    }
    // The ring in a card header; tapping it opens the consumption view. Nothing is added when the plugs have not reported.
    function plugAddRing(wrap, head, card) {
        var use = card.use && !card.use.setup && (card.use.plugs || []).length ? card.use : null;
        if (!use) return;
        var ring = plugRing(40, 3.5), b = wkEl('button', 'pl-live');
        b.type = 'button';
        b.title = daText('Drawing now – tap for consumption', 'Trækker nu – tryk for forbrug');
        b.setAttribute('aria-label', b.title);
        b.appendChild(ring.el);
        ring.set(use.live_watts || 0);
        b.addEventListener('click', function () {
            plugProfSel.view = 'use'; plugProfSel.sel = null;
            plugUseSt.period = 'today'; plugUseSt.data = use;
            buildPlugProfile(wrap, card, null);
        });
        head.classList.add('has-ring');
        head.appendChild(b);
        plugLive(wrap, function () { return 'today'; }, function (d) { ring.set(d.live_watts || 0); });
    }
    function plugNice(mx) {
        var steps = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500];
        for (var i = 0; i < steps.length; i++) if (steps[i] >= mx) return steps[i];
        return Math.ceil(mx / 100) * 100;
    }
    // Stacked bars (one slice per plug) for every hour of a day or every day of a week / month, with a hover / touch tooltip.
    function plugUseChart(box, d) {
        var plugs = d.plugs || [], n = plugs.length ? (plugs[0].bars || []).length : 0;
        box.textContent = '';
        if (!n) return;
        var dims = chartDims(320, 150), W = dims[0], H = dims[1], padL = 30, padR = 4, padT = 8, padB = 18;
        var iw = W - padL - padR, ih = H - padT - padB, gap = n > 12 ? 1 : 3, bw = Math.max(1, (iw - gap * (n - 1)) / n);
        var tot = [];
        for (var i = 0; i < n; i++) tot.push(plugs.reduce(function (s, p) { return s + ((p.bars[i] || {}).k || 0); }, 0));
        var mx = plugNice(Math.max.apply(null, tot.concat([0.01])));
        function Y(k) { return padT + ih - ih * k / mx; }
        var g = '';
        [0, mx / 2, mx].forEach(function (v) {
            g += '<line class="pp-grid" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '"/>'
                + '<text class="pp-ylab" x="' + (padL - 5) + '" y="' + (Y(v) + 3).toFixed(1) + '" text-anchor="end">' + plugNum(v, mx < 1 ? 2 : (v % 1 ? 1 : 0)) + '</text>';
        });
        var bars = '', step = d.bucket === 'hour' ? 6 : (n <= 8 ? 1 : 5), labs = '';
        for (var j = 0; j < n; j++) {
            var x = padL + j * (bw + gap), acc = 0;
            plugs.forEach(function (p) {
                var k = (p.bars[j] || {}).k || 0;
                if (k <= 0) return;
                var y1 = Y(acc + k), y0 = Y(acc);
                bars += '<rect x="' + x.toFixed(1) + '" y="' + y1.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, y0 - y1).toFixed(1) + '" fill="' + plugColor(d, p.plug) + '"/>';
                acc += k;
            });
            if (j % step === 0) labs += '<text class="pp-xlab" x="' + (x + bw / 2).toFixed(1) + '" y="' + (H - 4) + '" text-anchor="middle">' + (d.bucket === 'hour' ? ('0' + plugs[0].bars[j].l).slice(-2) : plugs[0].bars[j].l) + '</text>';
        }
        box.innerHTML = '<svg class="pp-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img">' + g + bars + labs
            + '<rect class="pu-hov" x="0" y="' + padT + '" width="' + bw.toFixed(1) + '" height="' + ih + '" style="display:none"/></svg>';
        var svg = box.querySelector('svg'), hov = svg.querySelector('.pu-hov'), tip = wkEl('div', 'pp-tip');
        tip.style.display = 'none';
        box.style.position = 'relative';
        box.appendChild(tip);
        function hide() { box._hov = false; hov.style.display = 'none'; tip.style.display = 'none'; }
        function at(ev) {
            var r = svg.getBoundingClientRect();
            if (!r.width) return;
            var i = Math.floor(((ev.clientX - r.left) / r.width * W - padL) / (bw + gap));
            if (i < 0 || i >= n) return hide();
            box._hov = true;
            hov.setAttribute('x', (padL + i * (bw + gap)).toFixed(1)); hov.style.display = '';
            tip.textContent = '';
            tip.appendChild(wkEl('div', 'pp-tip-t', d.bucket === 'hour' ? ('0' + plugs[0].bars[i].l).slice(-2) + ':00' : plugs[0].bars[i].l));
            tip.appendChild(wkEl('b', null, plugFmtKwh(tot[i])));
            plugs.forEach(function (p) {
                var k = (p.bars[i] || {}).k || 0;
                if (k <= 0) return;
                var row = wkEl('div', 'pp-tip-r'), dot = wkEl('i', 'pu-tdot');
                dot.style.background = plugColor(d, p.plug);
                row.appendChild(dot); row.appendChild(document.createTextNode(p.label)); row.appendChild(wkEl('b', null, plugFmtKwh(k)));
                tip.appendChild(row);
            });
            tip.style.display = '';
            var cx = (padL + i * (bw + gap) + bw / 2) / W * r.width, tw = tip.offsetWidth;
            tip.style.left = Math.max(0, Math.min(r.width - tw, cx - tw / 2)) + 'px';
        }
        svg.addEventListener('pointermove', at);
        svg.addEventListener('pointerdown', at);
        tipLeave(svg, hide);
        svg.style.touchAction = 'pan-y';
    }
    function plugStatus(p) {
        return p.age_s > 600 ? daText('offline', 'offline') : (p.on === false ? daText('off', 'slukket') : plugFmtW(p.watts));
    }
    function buildPlugUse(wrap, card) {
        wrap.innerHTML = '';
        clearInterval(wrap._plugLive);
        var st = plugUseSt;
        if (!st.data) st.data = card.use;
        var head = wkEl('div', 'plan-card-title');
        var ttl = wkEl('span', 'plug-title');
        var back = wkEl('button', 'plug-back', '‹');
        back.type = 'button';
        back.setAttribute('aria-label', daText('Back', 'Tilbage'));
        back.addEventListener('click', function () { plugProfSel.view = undefined; buildPlugProfile(wrap, card, null); });
        ttl.appendChild(back);
        var t2 = wkEl('span');
        setIconText(t2, 'plug', daText('Consumption', 'Forbrug'));
        ttl.appendChild(t2);
        head.appendChild(ttl);
        var dateEl = wkEl('span', 'plug-date');
        head.appendChild(dateEl);
        wrap.appendChild(head);

        var seg = wkEl('div', 'prog-seg plug-seg');
        [['today', 'Today', 'I dag'], ['yesterday', 'Yesterday', 'I går'], ['week', '7 days', '7 dage'], ['month', '30 days', '30 dage']].forEach(function (m) {
            var b = wkEl('button', 'prog-seg-btn' + (m[0] === st.period ? ' on' : ''), daText(m[1], m[2]));
            b.type = 'button';
            b.addEventListener('click', function () {
                if (m[0] === st.period) return;
                wrap.classList.add('loading');
                fetch('/api/card.php?for=plug_power&period=' + encodeURIComponent(m[0]), { credentials: 'same-origin' })
                    .then(function (r) { return r.ok ? r.json() : null; })
                    .then(function (j) {
                        wrap.classList.remove('loading');
                        if (j && j.card) { st.period = m[0]; st.data = j.card; buildPlugUse(wrap, card); }
                        else toast(daText('Could not load that period.', 'Kunne ikke hente den periode.'));
                    }).catch(function () { wrap.classList.remove('loading'); toast(daText('Network error.', 'Netværksfejl.')); });
            });
            seg.appendChild(b);
        });
        wrap.appendChild(seg);

        var body = wkEl('div', 'pu');
        wrap.appendChild(body);
        var R = null;
        function sigOf(d) { return d.period + '|' + (d.total_cost == null ? 'n' : 'c') + '|' + (d.plugs || []).map(function (p) { return p.plug + (p.cost == null ? 'n' : 'c') + (p.bars || []).length; }).join(','); }
        function build(d) {
            body.textContent = '';
            var hero = wkEl('div', 'pu-hero');
            var ring = plugRing(76, 6);
            ring.el.title = daText('Drawing now', 'Trækker nu');
            hero.appendChild(ring.el);
            var tot = wkEl('div', 'pu-tot');
            var kwh = wkEl('b'), kr = wkEl('span');
            tot.appendChild(kwh); tot.appendChild(kr);
            hero.appendChild(tot);
            body.appendChild(hero);
            var ct = wkEl('div', 'pu-ct', d.bucket === 'hour' ? daText('Use per hour (kWh)', 'Forbrug pr. time (kWh)') : daText('Use per day (kWh)', 'Forbrug pr. dag (kWh)'));
            body.appendChild(ct);
            var chart = wkEl('div', 'pu-chart');
            body.appendChild(chart);
            var list = wkEl('ul', 'pu-list'), rows = {};
            (d.plugs || []).forEach(function (p) {
                var color = plugColor(d, p.plug), li = wkEl('li', 'pu-row');
                var ic = wkEl('span', 'pu-ic');
                ic.style.color = color; ic.style.background = 'color-mix(in srgb, ' + color + ' 15%, var(--panel-2))';
                setIconText(ic, plugIconFor(p.label), '');
                var mid = wkEl('div', 'pu-mid');
                mid.appendChild(wkEl('div', 'pu-name', p.label));
                var stt = wkEl('div', 'pu-st');
                mid.appendChild(stt);
                var right = wkEl('div', 'pu-right');
                var rk = wkEl('b'), rc = wkEl('span');
                right.appendChild(rk); right.appendChild(rc);
                var share = wkEl('div', 'pu-share'), fill = wkEl('i');
                fill.style.background = color;
                share.appendChild(fill);
                li.appendChild(ic); li.appendChild(mid); li.appendChild(right); li.appendChild(share);
                li.classList.add('pu-tap');
                li.tabIndex = 0;
                li.setAttribute('role', 'button');
                li.setAttribute('aria-label', p.label + ' – ' + daText('statistics', 'statistik'));
                (function (plug) {
                    function open() { plugProfSel.view = 'stats'; plugProfSel.statsPlug = plug; buildPlugStats(wrap, card, plug); }
                    li.addEventListener('click', open);
                    li.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
                })(p.plug);
                list.appendChild(li);
                rows[p.plug] = { li: li, st: stt, kwh: rk, kr: rc, fill: fill };
            });
            body.appendChild(list);
            if (d.total_cost == null) body.appendChild(wkEl('div', 'plug-foot', daText('Cost needs the hourly electricity prices, which were not available.', 'Prisen kræver de timevise elpriser, som ikke var tilgængelige.')));
            R = { sig: sigOf(d), ring: ring, kwh: kwh, kr: kr, chart: chart, rows: rows, bars: null };
        }
        function fill(d) {
            if (d.setup) { body.textContent = ''; R = null; body.appendChild(wkEl('div', 'prog-empty', daText('No plug has reported yet. Ask me for the plug script and put it on each plug.', 'Ingen stikkontakt har meldt sig endnu. Bed mig om stikkontakt-scriptet og læg det på hver stikkontakt.'))); return; }
            if (!R || R.sig !== sigOf(d)) build(d);
            var df = d.from ? new Date(d.from + 'T12:00:00') : null, dt = d.to ? new Date(d.to + 'T12:00:00') : null;
            if (df && dt && !isNaN(df.getTime()) && !isNaN(dt.getTime())) {
                var loc = daText('en-GB', 'da-DK'), dm = { day: 'numeric', month: 'short' };
                dateEl.textContent = d.from === d.to ? df.toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'short' }) : df.toLocaleDateString(loc, dm) + ' – ' + dt.toLocaleDateString(loc, dm);
            }
            R.ring.set(d.live_watts || 0);
            R.kwh.textContent = plugFmtKwh(d.total_kwh || 0);
            R.kr.textContent = d.total_cost != null ? plugFmtKr(d.total_cost) : '';
            var mxk = Math.max.apply(null, (d.plugs || []).map(function (p) { return p.kwh || 0; }).concat([0.0001]));
            (d.plugs || []).forEach(function (p) {
                var r = R.rows[p.plug];
                if (!r) return;
                var stale = p.age_s > 600;
                r.li.classList.toggle('is-stale', stale);
                r.st.textContent = plugStatus(p);
                r.st.classList.toggle('live', !stale && p.on !== false && (p.watts || 0) >= 1);
                r.kwh.textContent = plugFmtKwh(p.kwh || 0);
                r.kr.textContent = p.cost != null ? plugFmtKr(p.cost) : '';
                r.fill.style.width = Math.max(p.kwh > 0 ? 2 : 0, Math.round(100 * (p.kwh || 0) / mxk)) + '%';
            });
            var bsig = JSON.stringify((d.plugs || []).map(function (p) { return (p.bars || []).map(function (b) { return Math.round(b.k * 1000); }); }));
            if (bsig !== R.bars && !R.chart._hov) { R.bars = bsig; plugUseChart(R.chart, d); }
        }
        fill(st.data);
        plugLive(wrap, function () { return st.period; }, function (d) { if (d.period === st.period) { st.data = d; fill(d); } });
    }

    // ---- One plug's statistics (kind 'plug_stats'): the page behind a tap on a plug in the consumption view -------------------------------------------
    // For appliances that have no "runs" (the coffee machine, a lamp): use per day, when it is used (hour of day, weekday), how often and what one use costs, and what it draws idle.
    function plugStatsDayChart(box, days, color) {
        var n = days.length;
        box.textContent = '';
        if (!n) return;
        var dims = chartDims(320, 130), W = dims[0], H = dims[1], padL = 34, padR = 4, padT = 8, padB = 18;
        var iw = W - padL - padR, ih = H - padT - padB, gap = 1, bw = Math.max(1, (iw - gap * (n - 1)) / n);
        var mx = plugNice(Math.max.apply(null, days.map(function (d) { return d.k; }).concat([0.01])));
        function Y(k) { return padT + ih - ih * k / mx; }
        var g = '';
        [0, mx / 2, mx].forEach(function (v) {
            g += '<line class="pp-grid" x1="' + padL + '" x2="' + (W - padR) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '"/>'
                + '<text class="pp-ylab" x="' + (padL - 5) + '" y="' + (Y(v) + 3).toFixed(1) + '" text-anchor="end">' + plugNum(v, mx < 1 ? 2 : (v % 1 ? 1 : 0)) + '</text>';
        });
        var bars = '', labs = '';
        days.forEach(function (d, i) {
            var x = padL + i * (bw + gap);
            if (d.k > 0) bars += '<rect x="' + x.toFixed(1) + '" y="' + Y(d.k).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, Y(0) - Y(d.k)).toFixed(1) + '" fill="' + color + '"/>';
            if ((i % 7 === 0 && n - 1 - i >= 4) || i === n - 1) labs += '<text class="pp-xlab" x="' + (x + bw / 2).toFixed(1) + '" y="' + (H - 4) + '" text-anchor="' + (i === n - 1 ? 'end' : 'middle') + '">' + d.l + '</text>';
        });
        box.innerHTML = '<svg class="pp-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + daText('Use per day (kWh), last 30 days', 'Forbrug pr. dag (kWh), seneste 30 dage') + '">' + g + bars + labs
            + '<rect class="pu-hov" x="0" y="' + padT + '" width="' + bw.toFixed(1) + '" height="' + ih + '" style="display:none"/></svg>';
        var svg = box.querySelector('svg'), hov = svg.querySelector('.pu-hov'), tip = wkTipFor(box);
        function hide() { box._hov = false; hov.style.display = 'none'; tip.hide(); }
        function at(ev) {
            var r = svg.getBoundingClientRect();
            if (!r.width) return;
            var i = Math.floor(((ev.clientX - r.left) / r.width * W - padL) / (bw + gap));
            if (i < 0 || i >= n) return hide();
            var d = days[i], dt = new Date(d.d + 'T12:00:00');
            box._hov = true;
            hov.setAttribute('x', (padL + i * (bw + gap)).toFixed(1)); hov.style.display = '';
            tip.show((padL + i * (bw + gap) + bw / 2) / W * r.width, Y(d.k) / H * r.height, Y(0) / H * r.height, dt.toLocaleDateString(daText('en-GB', 'da-DK'), { weekday: 'short', day: 'numeric', month: 'short' }), plugFmtKwh(d.k), d.c != null ? [[null, daText('Cost', 'Pris'), plugFmtKr(d.c)]] : []);
        }
        svg.addEventListener('pointermove', at);
        svg.addEventListener('pointerdown', at);
        tipLeave(svg, hide);
        svg.style.touchAction = 'pan-y';
    }
    function buildPlugStats(wrap, card, plugId) {
        wrap.innerHTML = '';
        clearInterval(wrap._plugLive);
        var pl = ((card.use && card.use.plugs) || []).filter(function (p) { return p.plug === plugId; })[0] || { label: plugId };
        var color = plugColor(card, plugId);
        var head = wkEl('div', 'plan-card-title');
        var ttl = wkEl('span', 'plug-title');
        var back = wkEl('button', 'plug-back', '‹');
        back.type = 'button';
        back.setAttribute('aria-label', daText('Back', 'Tilbage'));
        back.addEventListener('click', function () { plugProfSel.view = 'use'; plugProfSel.statsPlug = undefined; buildPlugUse(wrap, card); });
        ttl.appendChild(back);
        var t2 = wkEl('span');
        setIconText(t2, plugIconFor(pl.label), pl.label);
        ttl.appendChild(t2);
        head.appendChild(ttl);
        head.appendChild(wkEl('span', 'plug-date', daText('last 30 days', 'seneste 30 dage')));
        wrap.appendChild(head);
        var body = wkEl('div', 'pu ps');
        wrap.appendChild(body);
        body.appendChild(wkEl('div', 'prog-empty', daText('Loading…', 'Henter…')));
        fetch('/api/card.php?for=plug_stats&plug=' + encodeURIComponent(plugId), { credentials: 'same-origin' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (j) {
                if (!wrap.isConnected || plugProfSel.statsPlug !== plugId) return;
                body.textContent = '';
                var d = j && j.card;
                if (!d) { body.appendChild(wkEl('div', 'prog-empty', daText('Could not load the statistics.', 'Kunne ikke hente statistikken.'))); return; }
                if (!d.has_data) { body.appendChild(wkEl('div', 'prog-empty', daText('Not enough readings yet – this plug has to report for a little while first.', 'Ikke nok målinger endnu – stikkontakten skal først melde sig lidt længere.'))); return; }
                function kv(k, v, sub) {
                    var row = wkEl('div', 'ps-kv');
                    row.appendChild(wkEl('span', 'ps-k', k));
                    var r = wkEl('span', 'ps-v');
                    r.appendChild(wkEl('b', null, v));
                    if (sub) r.appendChild(wkEl('i', null, sub));
                    row.appendChild(r);
                    return row;
                }
                var hero = wkEl('div', 'pu-hero');
                var tot = wkEl('div', 'pu-tot');
                tot.appendChild(wkEl('b', null, plugFmtKwh(d.kwh)));
                tot.appendChild(wkEl('span', null, d.kr != null ? plugFmtKr(d.kr) : ''));
                hero.appendChild(tot);
                body.appendChild(hero);
                body.appendChild(kv(daText('Per day', 'Pr. dag'), plugFmtKwh(d.per_day_kwh), d.per_day_kr != null ? plugFmtKr(d.per_day_kr) : ''));
                body.appendChild(kv(daText('A month at this rate', 'En måned i dette tempo'), plugFmtKwh(d.month_kwh), d.month_kr != null ? plugFmtKr(d.month_kr) : ''));
                if (d.covered_days < 29.5) body.appendChild(wkEl('div', 'plug-foot', daText('Based on the ' + plugNum(d.covered_days, 1) + ' days this plug has reported.', 'Baseret på de ' + plugNum(d.covered_days, 1) + ' dage stikkontakten har meldt sig.')));

                body.appendChild(wkEl('div', 'pu-ct ps-h', daText('Use per day (kWh), by date', 'Forbrug pr. dag (kWh), pr. dato')));
                var chart = wkEl('div', 'pu-chart');
                body.appendChild(chart);
                plugStatsDayChart(chart, d.days || [], color);

                body.appendChild(wkEl('div', 'pu-ct ps-h', daText('When it is used – average per day, by hour (Wh)', 'Hvornår den bruges – gennemsnit pr. dag, pr. time (Wh)')));
                body.appendChild(plugHeat((d.hours || []).map(function (v) { return Math.max(0, v); }), function (i) { return i % 6 === 0 ? ('0' + i).slice(-2) : ''; }, true, function (i, c) { return ('0' + i).slice(-2) + ':00 – ' + ('0' + ((i + 1) % 24)).slice(-2) + ':00 · ' + plugNum(c, c < 10 ? 1 : 0) + ' Wh ' + daText('a day', 'pr. dag'); }));
                var wd = [['Mon', 'Man'], ['Tue', 'Tir'], ['Wed', 'Ons'], ['Thu', 'Tor'], ['Fri', 'Fre'], ['Sat', 'Lør'], ['Sun', 'Søn']];
                body.appendChild(wkEl('div', 'pu-ct ps-h', daText('Average per day, by weekday (Wh)', 'Gennemsnit pr. dag, pr. ugedag (Wh)')));
                body.appendChild(plugHeat((d.weekdays || []).map(function (v) { return Math.max(0, v); }), function (i) { return daText(wd[i][0], wd[i][1]); }, false, function (i, c) { return daText(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i], ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag'][i]) + ' · ' + plugNum(c, c < 10 ? 1 : 0) + ' Wh ' + daText('a day', 'pr. dag'); }));

                var u = d.uses || {}, sb = d.standby || {};
                body.appendChild(wkEl('div', 'pu-ct ps-h', daText('Uses', 'Brug')));
                if (u.total > 0) {
                    body.appendChild(kv(daText('Uses per day', 'Brug pr. dag'), plugNum(u.per_day, 1), u.total + ' ' + daText('in all', 'i alt')));
                    body.appendChild(kv(daText('Each use', 'Hver gang'), plugFmtKwh(u.kwh_each), u.kr_each != null ? plugFmtKr(u.kr_each) : ''));
                    body.appendChild(kv(daText('A typical use lasts', 'En typisk gang varer'), plugDur(u.minutes)));
                } else {
                    body.appendChild(wkEl('div', 'plug-foot', daText('No use seen: it never drew 15 W or more.', 'Ingen brug set: den trak aldrig 15 W eller mere.')));
                }
                body.appendChild(wkEl('div', 'pu-ct ps-h', daText('Standby (switched on, not in use)', 'Standby (tændt, ikke i brug)')));
                body.appendChild(kv(daText('Draws', 'Trækker'), sb.watts != null ? plugNum(sb.watts, sb.watts < 10 ? 1 : 0) + ' W' : '–', sb.share_pct != null ? sb.share_pct + '% ' + daText('of its energy', 'af dens energi') : ''));
                body.appendChild(kv(daText('A month of standby', 'En måned i standby'), plugFmtKwh(sb.month_kwh || 0), sb.month_kr != null ? plugFmtKr(sb.month_kr) : ''));
                if (d.prices_ok === false || d.kr == null) body.appendChild(wkEl('div', 'plug-foot', daText('Cost needs the hourly electricity prices, which were not available.', 'Prisen kræver de timevise elpriser, som ikke var tilgængelige.')));
            })
            .catch(function () { if (wrap.isConnected) { body.textContent = ''; body.appendChild(wkEl('div', 'prog-empty', daText('Network error.', 'Netværksfejl.'))); } });
    }

    // The overview: which appliances, when each is cheapest to start (the answer), and the price with a colour strip per appliance.
    function buildPlugOverview(wrap, card) {
        clearTimeout(wrap._priceRetry);
        var plugs = card.plugs || [];
        var head = wkEl('div', 'plan-card-title');
        var ttl = wkEl('span', 'plug-title');
        setIconText(ttl, 'plug', daText('When should I run them?', 'Hvornår skal de køre?'));
        head.appendChild(ttl);
        plugAddRing(wrap, head, card);
        wrap.appendChild(head);
        var chips = wkEl('div', 'pl-chips');
        plugs.forEach(function (pl) {
            var on = !plugProfSel.off[pl.plug];
            var b = wkEl('button', 'pl-chip' + (on ? ' on' : ''));
            b.type = 'button';
            var dot = wkEl('i'); dot.style.background = plugColor(card, pl.plug);
            b.appendChild(dot); b.appendChild(document.createTextNode(pl.label));
            b.addEventListener('click', function () {
                var onCount = plugs.filter(function (q) { return !plugProfSel.off[q.plug]; }).length;
                if (on && onCount <= 1) return;
                if (on) plugProfSel.off[pl.plug] = true; else delete plugProfSel.off[pl.plug];
                try { localStorage.setItem('kachowPlanOff', JSON.stringify(plugProfSel.off)); } catch (e) { /* private mode */ }
                buildPlugProfile(wrap, card);
            });
            chips.appendChild(b);
        });
        if (plugs.length > 1) wrap.appendChild(chips);
        var items = plugs.filter(function (pl) { return !plugProfSel.off[pl.plug]; }).map(function (pl) { return { pl: pl, g: plugPlanProg(pl), color: plugColor(card, pl.plug) }; })
            .filter(function (it) { return it.g && (it.g.cost_curve || []).length; });
        var ph = card.price_hours || [];
        if (!items.length || !ph.length) {
            var why = !ph.length
                ? daText('Hourly prices were not available, so there is nothing to plan with.', 'Timepriserne var ikke tilgængelige, så der er intet at planlægge ud fra.') + (card.prices_error ? ' (' + card.prices_error + ')' : '')
                : daText('No appliance has a typical run to plan with yet.', 'Ingen apparater har en typisk kørsel at planlægge ud fra endnu.');
            wrap.appendChild(wkEl('div', 'plug-foot', why));
            if (!ph.length) {   // the prices are missing: ask again about every quarter of an hour while the card is open
                var again = function () {
                    wrap._priceRetry = setTimeout(function () {
                        if (!wrap.isConnected) return;
                        fetch('/api/card.php?for=plug_profile', { credentials: 'same-origin' })
                            .then(function (r) { return r.ok ? r.json() : null; })
                            .then(function (j) { if (j && j.card && wrap.isConnected) buildPlugProfile(wrap, j.card); else again(); })
                            .catch(again);
                    }, 15 * 60 * 1000);
                };
                again();
            }
            return;
        }
        var tiles = wkEl('div', 'pl-tiles');
        items.forEach(function (it) {
            var g = it.g, best = g.best, t = wkEl('button', 'pl-tile');
            t.type = 'button';
            var nm = wkEl('div', 'pl-tn');
            var dot = wkEl('i'); dot.style.background = it.color;
            nm.appendChild(dot); nm.appendChild(document.createTextNode(it.pl.label + (g.name ? ' · ' + g.name : '')));
            t.appendChild(nm);
            var isNow = best && best.ts <= card.now + 900;
            var tm = wkEl('div', 'pl-tt', best ? (isNow ? daText('Now', 'Nu') : plugClock(best.ts)) : '–');
            if (best && !isNow) tm.appendChild(wkEl('small', null, plugDay(best.ts, card.now)));
            t.appendChild(tm);
            var k = wkEl('div', 'pl-tk', best ? (best.fc ? '~' : '') + plugFmtKr(best.cost) : '');
            if (best && g.now_cost != null && g.now_cost - best.cost > 0.004) k.appendChild(wkEl('span', 'pl-sv', ' −' + plugFmtKr(g.now_cost - best.cost)));
            t.appendChild(k);
            t.addEventListener('click', function () { buildPlugProfile(wrap, card, it.pl.plug); });
            tiles.appendChild(t);
        });
        wrap.appendChild(tiles);
        var box = wkEl('div', 'pl-chart');
        wrap.appendChild(box);
        plugPlanMount(box, items, ph, card.now, card.price_quarters || [], card.price_avg || {}, card.price_forecast || []);
    }
    // Price line + one colour strip per appliance (pale = cheap to start, strong = expensive), a thin line where it is cheapest; hover / touch for any start time.
    function plugPlanMount(box, items, ph, nowTs, pq, pavg, pf) {
        var dims = chartDims(320, 150), W = dims[0], padL = 6, padR = 6, iw = W - padL - padR;
        pf = pf || [];
        var t0 = nowTs, tPub = ph[ph.length - 1][0] + 3600, t1 = pf.length ? Math.max(tPub, pf[pf.length - 1][0] + 3600) : tPub;   // tPub = end of the published prices; a forecast (dashed) may reach on to tomorrow midnight
        function X(t) { return padL + iw * (t - t0) / (t1 - t0); }
        var ser = pq && pq.length ? pq : ph, sw = ser === pq ? 900 : 3600;   // the price line is drawn per quarter when the server sent them, else per hour
        function avgOf(p) { var d0 = new Date(p[0] * 1000), v = sw === 900 && pavg ? pavg[d0.getHours() * 4 + Math.floor(d0.getMinutes() / 15)] : null; return v == null ? null : +v; }   // the 30-day average of this quarter of the day
        var pmin = Infinity, pmax = 0;
        ser.forEach(function (p) { var a = avgOf(p); pmin = Math.min(pmin, p[1], a === null ? Infinity : a); pmax = Math.max(pmax, p[1], a === null ? 0 : a); });
        pf.forEach(function (p) { pmin = Math.min(pmin, p[1]); pmax = Math.max(pmax, p[1]); });
        var lo = Math.max(0, pmin - (pmax - pmin) * .15), py = 18, pH = 88;   // a tall price curve and tall rows: the panel has the room, and fingers need targets
        function Y(v) { return py + pH - pH * (v - lo) / ((pmax - lo) || 1); }
        var rowH = 32, pitch = 78, top = py + pH + 30, H = top + items.length * pitch + 8;
        var o = '<text class="pl-unit" x="' + padL + '" y="9">kr/kWh</text>';
        var d = '';
        ser.forEach(function (p, i) { var a = Math.max(t0, p[0]); d += (i ? 'L' : 'M') + X(a).toFixed(1) + ' ' + Y(p[1]).toFixed(1) + 'L' + X(p[0] + sw).toFixed(1) + ' ' + Y(p[1]).toFixed(1); });
        // the forecast: the same step line, dashed and lighter, from where the published prices end
        var fd = '', flab = '';
        if (pf.length) {
            var lastV = ser[ser.length - 1][1];
            fd = 'M' + X(tPub).toFixed(1) + ' ' + Y(lastV).toFixed(1);
            pf.forEach(function (p) { fd += 'L' + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1) + 'L' + X(p[0] + 3600).toFixed(1) + ' ' + Y(p[1]).toFixed(1); });
            flab = '<text class="pl-unit pl-flab" x="' + Math.max(50, Math.min((X(tPub) + X(t1)) / 2, W - 115)).toFixed(1) + '" y="9" text-anchor="middle">' + daText('forecast', 'prognose') + '</text>';
        }
        // grid + hour labels every 6 h
        var g0 = new Date(t0 * 1000); g0.setMinutes(0, 0, 0);
        var axis = '', y0 = top + items.length * pitch - 10;
        for (var tt = g0.getTime() / 1000; tt <= t1; tt += 3600) {
            var dd = new Date(tt * 1000), hr = dd.getHours();
            if (hr % 6 || tt < t0) continue;
            var x = X(tt);
            axis += '<line class="pl-grid" x1="' + x.toFixed(1) + '" y1="' + (py + 12) + '" x2="' + x.toFixed(1) + '" y2="' + y0 + '"/>'
                + '<text class="pp-xlab" x="' + Math.min(Math.max(x, 10), W - 10).toFixed(1) + '" y="' + (y0 + 12) + '" text-anchor="middle">' + (hr === 0 ? dd.toLocaleDateString(daText('en-GB', 'da-DK'), { weekday: 'short' }) : ('0' + hr).slice(-2)) + '</text>';
        }
        // the cheapest and the most expensive hour on the curve, with their price and time, so the best time can be read without touching anything
        var pLo = null, pHi = null;
        ser.forEach(function (p) { if (p[0] + sw > t0) { if (!pLo || p[1] < pLo[1]) pLo = p; if (!pHi || p[1] > pHi[1]) pHi = p; } });
        var ext = '';
        [[pLo, 'pl-elo', Y(pLo ? pLo[1] : 0) + 14], [pHi, 'pl-ehi', Y(pHi ? pHi[1] : 0) - 5]].forEach(function (e2) {
            if (!e2[0] || (pLo && pHi && pLo === pHi)) return;
            var ex = X(Math.max(t0, e2[0][0]) + (e2[0][0] + sw - Math.max(t0, e2[0][0])) / 2);
            ext += '<text class="pl-ext ' + e2[1] + '" x="' + Math.min(Math.max(ex, e2[1] === 'pl-ehi' ? 92 : 40), W - 40).toFixed(1) + '" y="' + e2[2].toFixed(1) + '" text-anchor="middle">' + plugClock(e2[0][0]) + ' · ' + plugNum(e2[0][1], 2) + '</text>';
        });
        var da = '', prevA = false;   // the 30-day average of each quarter of the day, as a thin dashed step line behind the price
        ser.forEach(function (p) { var a = avgOf(p); if (a === null) { prevA = false; return; } var x0 = X(Math.max(t0, p[0])); da += (prevA ? 'L' : 'M') + x0.toFixed(1) + ' ' + Y(a).toFixed(1) + 'L' + X(p[0] + sw).toFixed(1) + ' ' + Y(a).toFixed(1); prevA = true; });
        if (da) o += '<text class="pl-unit pl-avglab" x="' + (W - padR) + '" y="9" text-anchor="end">' + daText('- - 30-day avg', '- - 30 dages gns.') + '</text>';
        o += axis + '<path class="pl-parea" d="' + d + 'L' + X(tPub).toFixed(1) + ' ' + Y(lo).toFixed(1) + 'L' + X(t0).toFixed(1) + ' ' + Y(lo).toFixed(1) + 'Z"/><path class="pl-pline" d="' + d + '"/>' + (fd ? '<path class="pl-fline" d="' + fd + '"/>' + flab : '') + (da ? '<path class="pl-avg" d="' + da + '"/>' : '') + ext;
        var rows = [];
        items.forEach(function (it, i) {
            var y = top + i * pitch, cv = it.g.cost_curve, cmin = Infinity, cmax = 0;
            cv.forEach(function (c) { cmin = Math.min(cmin, c[1]); cmax = Math.max(cmax, c[1]); });
            o += '<text class="pl-rn" x="' + padL + '" y="' + (y - 5) + '">' + progEsc(it.pl.label) + '</text>';
            cv.forEach(function (c) {
                var tt2 = (c[1] - cmin) / ((cmax - cmin) || 1);
                o += '<rect x="' + X(c[0]).toFixed(1) + '" y="' + y + '" width="' + (X(c[0] + 900) - X(c[0]) + .7).toFixed(2) + '" height="' + rowH + '" style="fill:color-mix(in srgb, var(--accent) ' + Math.round(10 + 80 * tt2) + '%, var(--panel))"/>';
            });
var worst = null;
            cv.forEach(function (c) { if (worst === null || c[1] > worst[1]) worst = c; });
            var bxp = it.g.best ? X(it.g.best.ts + 450) : null, wxp = worst ? X(worst[0] + 450) : null;
            function lab(x, txt, cls) { var m = cls === 'pl-blab' ? 46 : 22; return '<text class="' + cls + '" x="' + Math.min(Math.max(x, m), W - m).toFixed(1) + '" y="' + (y + rowH + 15) + '" text-anchor="middle">' + txt + '</text>'; }
            if (worst && cmax > cmin) {
                o += '<line x1="' + wxp.toFixed(1) + '" y1="' + (y - 1) + '" x2="' + wxp.toFixed(1) + '" y2="' + (y + rowH + 1) + '" class="pl-wline"/>';
                if (bxp === null || Math.abs(bxp - wxp) > 40) o += lab(wxp, plugFmtKr(worst[1]), 'pl-wlab');
            }
            if (it.g.best) {
                o += '<line x1="' + bxp.toFixed(1) + '" y1="' + (y - 3) + '" x2="' + bxp.toFixed(1) + '" y2="' + (y + rowH + 3) + '" style="stroke:' + it.color + '" stroke-width="2.5"/>' + lab(bxp, plugClock(it.g.best.ts) + ' · ' + (it.g.best.fc ? '~' : '') + plugFmtKr(it.g.best.cost), 'pl-blab');
            }
            rows.push({ y: y, cv: cv });
        });
        o += '<circle class="pl-hdot" r="3.5" cx="0" cy="0" style="display:none"/>';
        o += '<line class="pl-hline" x1="0" y1="' + (py + 12) + '" x2="0" y2="' + y0 + '" style="display:none"/>';
        box.innerHTML = '<svg class="pp-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img">' + o + '</svg>';
        var svg = box.querySelector('svg'), hl = svg.querySelector('.pl-hline'), hdot = svg.querySelector('.pl-hdot');
        box.style.position = 'relative';
        var tip = wkEl('div', 'pp-tip'); tip.style.display = 'none'; box.appendChild(tip);
        function hide() { hl.style.display = 'none'; hdot.style.display = 'none'; tip.style.display = 'none'; }
        // Hold on (or drag along) the price line: the exact price of that quarter, with what the same quarter of the day cost on average over the last 30 days.
        function priceAt(t, r) {
            var q = null;
            ser.forEach(function (p) { if (t >= p[0] && t < p[0] + sw) q = p; });
            if (!q && ser.length && t < ser[0][0]) q = ser[0];
            if (!q) return hide();
            var qs = Math.max(q[0], t0), gx = X(qs + (q[0] + sw - qs) / 2);
            hl.setAttribute('x1', gx.toFixed(1)); hl.setAttribute('x2', gx.toFixed(1)); hl.style.display = '';
            hdot.setAttribute('cx', gx.toFixed(1)); hdot.setAttribute('cy', Y(q[1]).toFixed(1)); hdot.style.display = '';
            var d0 = new Date(q[0] * 1000), idx = d0.getHours() * 4 + Math.floor(d0.getMinutes() / 15), av = pavg ? pavg[idx] : null;
            tip.innerHTML = '';
            var dayLbl = plugDay(q[0], nowTs);
            tip.appendChild(wkEl('div', 'pp-tip-t', dayLbl + ' ' + plugClock(q[0]) + (sw === 900 ? '–' + plugClock(q[0] + 900) : '')));
            var pr = wkEl('div', 'pp-tip-r'); pr.appendChild(wkEl('span', null, daText('Price', 'Pris'))); pr.appendChild(wkEl('b', null, plugNum(q[1], 2) + ' kr/kWh')); tip.appendChild(pr);
            if (av != null && sw === 900) {
                var diff = av > 0 ? Math.round((q[1] / av - 1) * 100) : null;
                var ar = wkEl('div', 'pp-tip-r' + (diff === null || diff === 0 ? '' : (diff > 0 ? ' behind' : ' ahead')));
                ar.appendChild(wkEl('span', null, daText('30-day avg, same quarter', '30 dages gns., samme kvarter')));
                ar.appendChild(wkEl('b', null, plugNum(av, 2) + (diff === null ? '' : ' · ' + (diff > 0 ? '+' : '') + diff + ' %')));
                tip.appendChild(ar);
            }
            tip.style.display = '';
            var gpx = gx / W * r.width, tw = tip.offsetWidth;
            tip.style.left = Math.max(0, Math.min(r.width - tw, gpx - tw / 2)) + 'px';
            tip.style.top = Math.max(0, (Y(q[1]) - 10) / W * r.width - tip.offsetHeight) + 'px';
        }
        function at(ev) {
            var r = svg.getBoundingClientRect();
            if (!r.width) return;
            var vx = (ev.clientX - r.left) / r.width * W, vy = (ev.clientY - r.top) / r.width * W;
            var row = null;
            rows.forEach(function (rw) { if (vy >= rw.y - 8 && vy <= rw.y + rowH + 8) row = rw; });
            var t = t0 + (vx - padL) / iw * (t1 - t0), best = null;
            if (!row) { if (vy < py + pH + 14) return priceAt(t, r); return hide(); }   // above the first appliance row: the price line
            row.cv.forEach(function (c) { if (best === null || Math.abs(c[0] - t) < Math.abs(best[0] - t)) best = c; });
            if (!best || Math.abs(best[0] - t) > 1800) return hide();
            var gx = X(best[0] + 450);
            hl.setAttribute('x1', gx.toFixed(1)); hl.setAttribute('x2', gx.toFixed(1)); hl.style.display = '';
            tip.innerHTML = '';
            tip.appendChild(wkEl('div', 'pp-tip-t', daText('Start ', 'Start ') + plugClock(best[0])));
            tip.appendChild(wkEl('b', null, plugFmtKr(best[1])));
            tip.style.display = '';
            var gpx = gx / W * r.width, tw = tip.offsetWidth;
            tip.style.left = Math.max(0, Math.min(r.width - tw, gpx - tw / 2)) + 'px';
            tip.style.top = Math.max(0, (row.y - 6) / W * r.width - tip.offsetHeight) + 'px';
        }
        svg.addEventListener('pointermove', at);
        svg.addEventListener('pointerdown', at);
        tipLeave(svg, hide);
        svg.style.touchAction = 'pan-y';
    }
    function buildPlugProfile(wrap, card, selKey, progKey) {
        clearTimeout(wrap._priceRetry);
        if (selKey === undefined) { selKey = plugProfSel.sel; progKey = plugProfSel.prog; } else { plugProfSel.sel = selKey; plugProfSel.prog = progKey; }
        clearInterval(wrap._plugLive);
        if (selKey) plugProfSel.view = undefined;
        if (plugProfSel.view === 'stats' && plugProfSel.statsPlug && card.use && !card.use.setup) { buildPlugStats(wrap, card, plugProfSel.statsPlug); return; }
        if (plugProfSel.view === 'use' && card.use && !card.use.setup) { buildPlugUse(wrap, card); return; }
        plugProfSel.view = undefined;
        wrap.innerHTML = '';
        var plugs = card.plugs || [];
        var sel = plugs.filter(function (p) { return p.plug === selKey; })[0];
        if (plugs.length && !sel) { buildPlugOverview(wrap, card); return; }
        var head = wkEl('div', 'plan-card-title');
        var ttl = wkEl('span', 'plug-title');
        if (sel) {
            var back = wkEl('button', 'plug-back', '‹');
            back.type = 'button';
            back.setAttribute('aria-label', daText('Back', 'Tilbage'));
            back.addEventListener('click', function () { buildPlugProfile(wrap, card, null); });
            ttl.appendChild(back); ttl.appendChild(document.createTextNode(sel.label));
        } else {
            setIconText(ttl, 'plug', daText('Plugs', 'Stikkontakter'));
        }
        head.appendChild(ttl);
        if (!plugs.length) plugAddRing(wrap, head, card);
        else head.appendChild(wkEl('span', 'plug-date', daText('last ', 'seneste ') + (card.days || 30) + daText(' days', ' dage')));
        wrap.appendChild(head);
        if (!plugs.length) {
            wrap.appendChild(wkEl('div', 'prog-empty', daText('No appliance runs yet. A run is at least 10 minutes above 15 W — run the dryer, washer or dishwasher on its plug and it shows up here.', 'Ingen kørsler endnu. En kørsel er mindst 10 minutter over 15 W — kør tørretumbleren, vaskemaskinen eller opvaskeren på dens stikkontakt, så dukker den op her.')));
            return;
        }

        var progs = sel.programmes || [];
        var many = progs.length > 1;
        if (many && progKey === undefined) progKey = plugProfSel.pick[sel.plug] || String((plugPlanProg(sel) || progs[0]).n);
        if (many) {
            var pseg = wkEl('div', 'prog-seg plug-seg plug-pseg');
            progs.map(function (g) { return { key: String(g.n), label: g.label + (g.other ? '' : ' · ' + plugDur(g.typical_min)) }; }).forEach(function (t) {
                var on = t.key === progKey;
                var b = wkEl('button', 'prog-seg-btn' + (on ? ' on' : ''), t.label);
                b.type = 'button';
                b.addEventListener('click', function () { if (on) return; if (t.key !== 'all') plugProfSel.pick[sel.plug] = t.key; buildPlugProfile(wrap, card, sel.plug, t.key); });
                pseg.appendChild(b);
            });
            wrap.appendChild(pseg);
        }
        var sel0 = sel;
        sel = progs.filter(function (g) { return String(g.n) === progKey; })[0] || progs[0];
        sel.plug = sel0.plug;

        function statRow(list) {
            var row = wkEl('div', 'pp-stats');
            list.forEach(function (x) {
                var c = wkEl('div', 'pp-stat');
                c.appendChild(wkEl('b', null, x[0]));
                c.appendChild(wkEl('span', null, x[1]));
                row.appendChild(c);
            });
            return row;
        }
        var cs = sel.cost_stats;
        wrap.appendChild(statRow([[plugNum(sel.kwh, 2) + ' kWh', daText('typical run', 'typisk kørsel')], [plugDur(sel.typical_min), daText('takes', 'varer')],
            cs ? [plugFmtKr(cs.median), daText('typical cost', 'typisk pris')] : [plugFmtW(sel.peak_w), daText('peak', 'spids')],
            [String(sel.runs), daText(sel.runs === 1 ? 'run seen' : 'runs seen', sel.runs === 1 ? 'kørsel set' : 'kørsler set')]]));
        if (sel.missed && sel.missed.n >= 2 && sel.missed.kr >= 0.05) {
            wrap.appendChild(wkEl('div', 'pp-best', daText('Starting each at the cheapest time within 24 h would have saved ' + plugFmtKr(sel.missed.kr) + ' (' + sel.missed.pct + '%) on these ' + sel.missed.n + ' runs.', 'Havde hver kørsel startet på det billigste tidspunkt inden for 24 timer, havde det sparet ' + plugFmtKr(sel.missed.kr) + ' (' + sel.missed.pct + '%) på disse ' + sel.missed.n + ' kørsler.')));
        }
        wrap.appendChild(wkEl('div', 'pp-sub', daText('Power during one run', 'Effekt under én kørsel')));
        var chart = wkEl('div', 'pp-chart');
        var runKey = sel0.plug + '|' + progKey, runAt = plugProfSel.run[runKey];
        function pickedRun() { return (sel.recent || []).filter(function (r) { return r.at === runAt; })[0] || null; }
        plugProfileMount(chart, sel, pickedRun());
        wrap.appendChild(chart);
        var legend = wkEl('div', 'pp-legend-row');
        wrap.appendChild(legend);
        function drawLegend() {
            legend.innerHTML = '';
            var r = pickedRun();
            if (!r) return;
            [['avg', daText('Average run', 'Gennemsnitlig kørsel')], ['run', r.at]].forEach(function (x) {
                var sp = wkEl('span', null);
                sp.appendChild(wkEl('i', 'pp-sw ' + x[0]));
                sp.appendChild(document.createTextNode(x[1]));
                legend.appendChild(sp);
            });
        }
        drawLegend();
        if (sel.runs < 3) wrap.appendChild(wkEl('div', 'plug-foot', daText('Based on ' + sel.runs + (sel.runs === 1 ? ' run' : ' runs') + ' so far — it gets more reliable with more.', 'Baseret på ' + sel.runs + (sel.runs === 1 ? ' kørsel' : ' kørsler') + ' indtil videre — bliver mere pålideligt med flere.')));
        else if (sel.runs > 1) wrap.appendChild(wkEl('div', 'plug-foot', daText('Line = the average run; the shaded band is the lowest to highest run.', 'Linjen er den gennemsnitlige kørsel; det skraverede felt er laveste til højeste kørsel.')));

        // The cost by start time lives on the overview; here only a deadline plan the assistant asked for.
        if (sel.plan) {
            wrap.appendChild(wkEl('div', 'pp-best', sel.plan.start
                ? daText('Done by ' + sel.plan.finish_by + ': start ', 'Færdig inden ' + sel.plan.finish_by + ': start ') + sel.plan.start.at + ' · ' + plugFmtKr(sel.plan.start.cost) + (sel.plan.start.saving_pct > 0 ? ' (−' + sel.plan.start.saving_pct + '%)' : '')
                : daText('Nothing fits before ' + sel.plan.finish_by + '.', 'Intet passer inden ' + sel.plan.finish_by + '.')));
        }

        var hb = sel.habits;
        if (hb && sel.runs >= 3) {
            wrap.appendChild(wkEl('div', 'pp-sub', daText('When you run it', 'Hvornår du kører den')));
            var dayLab = daText(['M', 'T', 'W', 'T', 'F', 'S', 'S'], ['M', 'T', 'O', 'T', 'F', 'L', 'S']);
            wrap.appendChild(plugHeat(hb.hours, function (i) { return i % 6 === 0 ? ('0' + i).slice(-2) : ''; }, true, function (i, c) { return ('0' + i).slice(-2) + ':00 · ' + c; }));
            wrap.appendChild(plugHeat(hb.days, function (i) { return dayLab[i]; }, false, function (i, c) { return dayLab[i] + ' · ' + c; }));
        }
        var per = sel0.period;
        if (per && per.per_month_kwh > 0) {
            wrap.appendChild(wkEl('div', 'pp-sub', daText('A month at this pace', 'En måned i dette tempo')));
            wrap.appendChild(statRow([[plugNum(per.per_month_kwh, 1) + ' kWh', daText('energy', 'energi')], per.per_month_kr != null ? [plugFmtKr(per.per_month_kr), daText('cost', 'pris')] : ['–', daText('cost', 'pris')],
                [per.share_pct != null ? per.share_pct + '%' : '–', daText('of all plugs', 'af alle stik')]]));
        }

        if ((sel.recent || []).length) {
            wrap.appendChild(wkEl('div', 'pp-sub', daText('Latest runs', 'Seneste kørsler')));
            var ul = wkEl('ul', 'pp-runs');
            var lis = [];
            function markRuns() { lis.forEach(function (x) { x.li.classList.toggle('sel', x.r.at === runAt); x.li.setAttribute('aria-pressed', x.r.at === runAt ? 'true' : 'false'); }); }
            sel.recent.forEach(function (r) {
                var li = wkEl('li', r.curve ? 'pp-run-pick' : null);
                if (r.curve) {   // tap a run to see it over the average; tap it again to clear
                    li.setAttribute('role', 'button'); li.tabIndex = 0;
                    var pick = function () {
                        runAt = runAt === r.at ? undefined : r.at;
                        if (runAt) plugProfSel.run[runKey] = runAt; else delete plugProfSel.run[runKey];
                        plugProfileMount(chart, sel, pickedRun());
                        drawLegend(); markRuns();
                    };
                    li.addEventListener('click', pick);
                    li.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
                }
                lis.push({ li: li, r: r });
                li.appendChild(wkEl('span', null, r.at));
                li.appendChild(wkEl('span', 'muted', plugDur(r.minutes) + ' · ' + plugFmtW(r.peak_w)));
                li.appendChild(wkEl('b', null, plugNum(r.kwh, 2) + ' kWh' + (r.cost != null ? ' · ' + plugFmtKr(r.cost) : '')));
                ul.appendChild(li);
            });
            markRuns();
            wrap.appendChild(ul);
        }
    }


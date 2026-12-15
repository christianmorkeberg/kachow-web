    // ---- Electricity price card (kind 'power_prices', from get_power_prices) -----------
    // One bar per hour = the all-in price (spot + tariffs + tax + VAT) in kr/kWh, coloured cheap / middle / dear by
    // thirds of the visible range; a marker on the current hour and a band over the cheapest window the user asked for.
    var powerFmt = PowerChart.fmt, powerHm = PowerChart.hm, powerDay = PowerChart.day;
    function powerSvg(card, dimsOverride) { return PowerChart.svg(card, dimsOverride || chartDims(320, 150), 9, { nowLabel: daText('now', 'nu') }); }

    function renderPowerPrices(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card wch-card pw-card';

        var head = document.createElement('div');
        head.className = 'plan-card-title';
        head.textContent = card.title || 'Electricity price';
        wrap.appendChild(head);

        var hs = card.hours || [];
        var cur = card.now_index != null ? hs[card.now_index] : null;
        var sum = document.createElement('div');
        sum.className = 'wch-summary';
        var big = document.createElement('span'); big.className = 'wch-total';
        big.textContent = cur ? powerFmt(cur.t) + ' kr/kWh' : daText('Prices', 'Priser');
        sum.appendChild(big);
        var avg = document.createElement('span'); avg.className = 'wch-avg';
        avg.textContent = daText('avg ', 'gns. ') + powerFmt(card.avg) + ' · ' + (cur ? daText('now', 'nu') : '') + ' · ' + (card.area || '');
        sum.appendChild(avg);
        wrap.appendChild(sum);

        if (card.window) {
            var win = document.createElement('div');
            win.className = 'pw-best';
            var w = card.window;
            win.textContent = daText('Cheapest ', 'Billigst ') + w.len + daText(' h: ', ' t: ')
                + powerDay(w.start).split(' ')[0] + ' ' + powerHm(w.start) + '–' + powerHm(w.end) + ' · ' + powerFmt(w.avg) + ' kr/kWh';
            wrap.appendChild(win);
        }

        var chart = document.createElement('div');
        chart.className = 'wch-chart';
        chart.innerHTML = powerSvg(card);
        wrap.appendChild(chart);

        var readout = document.createElement('div');
        readout.className = 'prog-readout';
        wrap.appendChild(readout);
        function select(i) {
            var h = hs[i]; if (!h) return;
            Array.prototype.forEach.call(chart.querySelectorAll('.pw-bar.sel'), function (el) { el.classList.remove('sel'); });
            Array.prototype.forEach.call(chart.querySelectorAll('.pw-bar[data-idx="' + i + '"]'), function (el) { el.classList.add('sel'); });
            readout.innerHTML = '<span class="prog-ro-date">' + progEsc(powerDay(h.s) + ' ' + powerHm(h.s)) + '</span>'
                + '<span class="prog-ro-val">' + progEsc(powerFmt(h.t)) + ' kr/kWh</span> '
                + '<span class="chart-source" style="display:inline;margin-left:6px">' + daText('of which spot ', 'heraf spot ') + progEsc(powerFmt(h.sp)) + '</span>';
        }
        Array.prototype.forEach.call(chart.querySelectorAll('.wch-hit'), function (hit) {
            hit.addEventListener('click', function () { select(parseInt(hit.getAttribute('data-idx'), 10)); });
        });
        select(card.now_index != null ? card.now_index : 0);

        var note = document.createElement('div');
        note.className = 'chart-source';
        note.textContent = daText('All-in per kWh: spot + grid & Energinet tariffs + tax, incl. VAT. Source: Energi Data Service.',
            'Samlet pris pr. kWh: spot + net- og Energinet-tariffer + afgift, inkl. moms. Kilde: Energi Data Service.')
            + (card.incomplete ? daText(' ⚠ A tariff was missing, price may be too low.', ' ⚠ En tarif manglede, prisen kan være for lav.') : '');
        wrap.appendChild(note);

        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    function renderWorkChart(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card wch-card';
        buildWorkChart(wrap, card);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    function buildWorkChart(wrap, card) {
        wrap.innerHTML = '';

        var head = document.createElement('div');
        head.className = 'plan-card-title';
        head.textContent = 'Work hours · ' + (card.title || '');
        wrap.appendChild(head);

        if (!card.has_data) {
            var empty = document.createElement('div');
            empty.className = 'prog-empty';
            empty.textContent = 'No hours logged in this period.';
            wrap.appendChild(empty);
            wrap.appendChild(wchControls(card, wrap));
            return;
        }

        // Workplaces switched off by tapping their chip: the bars, total and average count only the rest.
        var hid = card.stacked ? (card._hidden || {}) : {};
        var view = card;
        if ((card.places || []).some(function (p) { return hid[p.place || '']; })) {
            view = {};
            for (var vk in card) view[vk] = card[vk];
            view.bars = (card.bars || []).map(function (b) {
                if (!b.split) return b;
                var sp = b.split.map(function (m, si) { return card.places[si] && hid[card.places[si].place || ''] ? 0 : m; });
                var mins = sp.reduce(function (t, m) { return t + (m || 0); }, 0);
                var nb = {};
                for (var bk in b) nb[bk] = b[bk];
                nb.split = sp; nb.minutes = mins; nb.total = mins ? wchFmtMin(mins) : '0m';
                return nb;
            });
            var vSum = view.bars.reduce(function (t, b) { return t + b.minutes; }, 0);
            var vAct = view.bars.filter(function (b) { return b.minutes > 0; }).length;
            view.total = wchFmtMin(vSum);
            view.avg = wchFmtMin(vAct ? Math.round(vSum / vAct) : 0);
        }
        var summary = document.createElement('div');
        summary.className = 'wch-summary';
        summary.innerHTML = '<span class="wch-total">' + progEsc(view.total) + '</span>'
            + '<span class="wch-avg">avg ' + progEsc(view.avg) + ' / ' + progEsc(card.bucket_word) + '</span>'
            + '<span class="wch-range">' + progEsc(card.range || '') + '</span>';
        wrap.appendChild(summary);

        var chart = document.createElement('div');
        chart.className = 'wch-chart';
        chart.innerHTML = wchBarsSvg(view);
        wrap.appendChild(chart);

        var readout = document.createElement('div');
        readout.className = 'prog-readout';
        wrap.appendChild(readout);
        wireWchTaps(chart, readout, view);

        // Per-workplace breakdown chips (only when >1 labelled place) — doubles as the
        // legend for the stacked bars.
        if ((card.places || []).length) {
            var bd = document.createElement('div');
            bd.className = 'work-breakdown';
            card.places.forEach(function (p, pi) {
                var chip = document.createElement(card.stacked ? 'button' : 'span');
                chip.className = 'work-place-total' + (hid[p.place || ''] ? ' is-off' : '');
                if (card.stacked) {
                    chip.type = 'button';
                    chip.setAttribute('aria-pressed', hid[p.place || ''] ? 'false' : 'true');
                    chip.addEventListener('click', function () {
                        var h = card._hidden || (card._hidden = {}), key = p.place || '';
                        if (h[key]) delete h[key];
                        else {
                            if (!card.places.some(function (q) { return !h[q.place || ''] && (q.place || '') !== key; })) { toast(daText('Keep at least one workplace showing.', 'Behold mindst ét arbejdssted.')); return; }
                            h[key] = true;
                        }
                        buildWorkChart(wrap, card);
                    });
                    var sw = document.createElement('span');
                    sw.className = 'chart-swatch';
                    sw.style.background = seriesColor(pi);
                    chip.appendChild(sw);
                }
                chip.appendChild(document.createTextNode((p.place || '—') + ' ' + p.total));
                bd.appendChild(chip);
            });
            wrap.appendChild(bd);
        }

        wrap.appendChild(wchControls(card, wrap));
    }

    function wchControls(card, wrap) {
        var box = document.createElement('div');
        box.className = 'prog-controls';
        var seg = document.createElement('div');
        seg.className = 'prog-seg';
        (card.modes || []).forEach(function (m) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'prog-seg-btn' + (m.key === card.mode ? ' on' : '');
            b.textContent = m.label;
            b.addEventListener('click', function () {
                if (m.key === card.mode) return;
                // Keep a workplace filter when switching presets (a custom range resets).
                var place = card.filter && card.filter.place;
                wchPost(place ? { period: m.key, place: place } : { period: m.key }, wrap);
            });
            seg.appendChild(b);
        });
        box.appendChild(seg);
        return box;
    }

    function wchPost(body, wrap) {
        wrap.classList.add('loading');
        return fetch('/api/work-summary.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(body)
        }).then(function (r) { return r.json(); }).then(function (res) {
            wrap.classList.remove('loading');
            if (res && res.card) {
                buildWorkChart(wrap, res.card);
                // Keep the live refresh on the view the user just switched to.
                if (panelKind === 'work_chart' && cardPanelBody.contains(wrap)) panelCard = res.card;
            }
        }).catch(function () { wrap.classList.remove('loading'); });
    }

    function wireWchTaps(chart, readout, card) {
        var svg = chart.querySelector('.wch-svg');
        if (!svg) return;
        var bars = card.bars || [];

        function select(idx) {
            var b = bars[idx];
            if (!b) return;
            Array.prototype.forEach.call(svg.querySelectorAll('.wch-bar.sel'), function (el) { el.classList.remove('sel'); });
            Array.prototype.forEach.call(svg.querySelectorAll('.wch-bar[data-idx="' + idx + '"]'), function (el) { el.classList.add('sel'); });

            var tag = b.ongoing ? '<span class="prog-ro-tag est">on the clock</span>' : '';
            readout.innerHTML = '<span class="prog-ro-date">' + progEsc(wchWhen(card, b)) + '</span>'
                + '<span class="prog-ro-val">' + progEsc(b.minutes > 0 ? b.total : '0m') + '</span>'
                + (b.minutes > 0 ? '' : '<span class="prog-ro-detail">no hours</span>')
                + (card.stacked && b.split && b.minutes > 0
                    ? '<span class="prog-ro-detail">' + b.split.map(function (m, si) {
                        return m ? progEsc(((card.places[si] && card.places[si].place) || '—') + ' ' + wchFmtMin(m)) : '';
                    }).filter(Boolean).join(' · ') + '</span>'
                    : '')
                + tag;
        }

        Array.prototype.forEach.call(svg.querySelectorAll('.wch-hit'), function (h) {
            h.addEventListener('click', function () {
                select(parseInt(h.getAttribute('data-idx'), 10));
            });
        });
        // Default to the most recent bar that has hours (else the last bar).
        var def = bars.length - 1;
        for (var i = bars.length - 1; i >= 0; i--) { if (bars[i].minutes > 0) { def = i; break; } }
        select(def);
    }


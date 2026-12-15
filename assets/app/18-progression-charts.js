    // ---- Workout progression card ------------------------------------------------
    var PROG_METRIC_SHORT = { est_1rm: 'Est. 1RM', top_weight: 'Top set', volume: 'Volume' };

    // Escapes text before it goes into an SVG string (exercise names are user data).
    function progEsc(s) {
        return String(s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function progFmt(v) {
        if (v == null) return '–';
        var s = (Math.round(v * 10) / 10).toFixed(1);
        return s.replace(/\.0$/, '');
    }

    function progShortDate(iso) {
        var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!m) return String(iso);
        var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        return parseInt(m[3], 10) + ' ' + months[parseInt(m[2], 10) - 1];
    }

    // Chart drawing size. Phones (and the transcript) keep the classic 320×H viewBox that
    // scales to fit; on a wide desktop panel the chart is drawn at the panel's REAL width,
    // so labels stay a normal size instead of being blown up 3× (they're styled in px).
    function chartDims(baseW, baseH) {
        var body = cardPanelBody;
        if (!body || !body.clientWidth) return [baseW, baseH];
        var scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--card-scale')) || 1;
        var w = (body.clientWidth - 24) / scale;
        if (w < 560) return [baseW, baseH];
        return [Math.round(Math.min(w, 1100)), Math.round(Math.min(baseH * 1.8, 300))];
    }

    // Hand-rolled inline SVG line chart (no chart lib — matches the app's aesthetic).
    function progChartSvg(card) {
        var pts = card.points || [];
        var dims = chartDims(320, 150);
        var W = dims[0], H = dims[1], padL = 8, padR = 10, padT = 12, padB = 22;
        var innerW = W - padL - padR, innerH = H - padT - padB;
        var vals = pts.map(function (p) { return p.value; });
        var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
        var range = max - min;
        var lo = range === 0 ? min - 1 : min - range * 0.12;
        var hi = range === 0 ? max + 1 : max + range * 0.12;
        var span = hi - lo || 1;
        var n = pts.length;

        function px(i) { return n === 1 ? padL + innerW / 2 : padL + (i / (n - 1)) * innerW; }
        function py(v) { return padT + (1 - (v - lo) / span) * innerH; }

        var coords = pts.map(function (p, i) { return { x: px(i), y: py(p.value), p: p }; });

        // Baseline gridlines at the true min & max, with value labels.
        var yMax = py(max), yMin = py(min);
        var grid = '<line class="prog-grid" x1="' + padL + '" y1="' + yMax.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + yMax.toFixed(1) + '"/>'
            + '<line class="prog-grid" x1="' + padL + '" y1="' + yMin.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + yMin.toFixed(1) + '"/>'
            + '<text class="prog-ylab" x="' + padL + '" y="' + (yMax - 3).toFixed(1) + '">' + progFmt(max) + '</text>';
        if (min !== max) {
            grid += '<text class="prog-ylab" x="' + padL + '" y="' + (yMin + 10).toFixed(1) + '">' + progFmt(min) + '</text>';
        }

        var line = '', area = '', dots = '';
        if (n > 1) {
            var d = coords.map(function (c, i) { return (i ? 'L' : 'M') + c.x.toFixed(1) + ' ' + c.y.toFixed(1); }).join(' ');
            var aPath = 'M' + coords[0].x.toFixed(1) + ' ' + (padT + innerH).toFixed(1) + ' '
                + coords.map(function (c) { return 'L' + c.x.toFixed(1) + ' ' + c.y.toFixed(1); }).join(' ')
                + ' L' + coords[n - 1].x.toFixed(1) + ' ' + (padT + innerH).toFixed(1) + ' Z';
            area = '<path class="prog-area" d="' + aPath + '"/>';
            line = '<path class="prog-line" d="' + d + '"/>';
        }
        var showReal = card.metric === 'est_1rm';
        var hits = '';
        coords.forEach(function (c, i) {
            var last = i === n - 1;
            var real = showReal && c.p.real;
            var title = progShortDate(c.p.date) + ' · ' + progFmt(c.p.value) + ' ' + (card.unit || '')
                + (c.p.detail ? ' (' + c.p.detail + ')' : '')
                + (showReal ? (real ? ' — tested max' : ' — estimated') : '');
            var cls = 'prog-dot' + (real ? ' real' : '') + (last ? ' last' : '');
            if (real) {
                // Diamond marker for a tested (1-rep) max.
                var s = last ? 5.5 : 4.5, x = c.x, y = c.y;
                var d = 'M' + x.toFixed(1) + ' ' + (y - s).toFixed(1)
                    + ' L' + (x + s).toFixed(1) + ' ' + y.toFixed(1)
                    + ' L' + x.toFixed(1) + ' ' + (y + s).toFixed(1)
                    + ' L' + (x - s).toFixed(1) + ' ' + y.toFixed(1) + ' Z';
                dots += '<path class="' + cls + '" data-idx="' + i + '" d="' + d + '"><title>' + progEsc(title) + '</title></path>';
            } else {
                dots += '<circle class="' + cls + '" data-idx="' + i + '" cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1)
                    + '" r="' + (last ? 4.5 : 3) + '"><title>' + progEsc(title) + '</title></circle>';
            }
            // Big transparent tap target on top (finger-friendly on mobile).
            hits += '<circle class="prog-hit" data-idx="' + i + '" cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="13"/>';
        });

        // Value label on the latest point.
        var lastC = coords[n - 1];
        var lblX = Math.min(lastC.x, W - padR - 2);
        var above = lastC.y > padT + 14;
        var lastLbl = '<text class="prog-last" x="' + lblX.toFixed(1) + '" y="' + (above ? lastC.y - 8 : lastC.y + 14).toFixed(1)
            + '" text-anchor="end">' + progFmt(lastC.p.value) + '</text>';

        // X-axis: first & last date.
        var xlab = '<text class="prog-xlab" x="' + padL + '" y="' + (H - 6) + '" text-anchor="start">' + progShortDate(pts[0].date) + '</text>';
        if (n > 1) {
            xlab += '<text class="prog-xlab" x="' + (W - padR) + '" y="' + (H - 6) + '" text-anchor="end">' + progShortDate(pts[n - 1].date) + '</text>';
        }

        return '<svg class="prog-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img">'
            + grid + area + line + dots + lastLbl + xlab + hits + '</svg>';
    }

    function renderProgression(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card prog-card';
        buildProgression(wrap, card);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    function buildProgression(wrap, card) {
        wrap.innerHTML = '';

        var title = document.createElement('div');
        title.className = 'plan-card-title';
        title.textContent = (card.exercise || 'Workout') + ' · progression';
        wrap.appendChild(title);

        // Attribution when charting a connected person's data.
        if (card.person && card.person.name) {
            var who = document.createElement('div');
            who.className = 'prog-shared';
            who.textContent = 'shared by ' + card.person.name;
            wrap.appendChild(who);
        }

        // Exercise picker (only when there's more than one to choose from).
        if ((card.exercises || []).length > 1) {
            var sel = document.createElement('select');
            sel.className = 'prog-exercise';
            card.exercises.forEach(function (ex) {
                var o = document.createElement('option');
                o.value = ex; o.textContent = ex;
                if (ex === card.exercise) o.selected = true;
                sel.appendChild(o);
            });
            sel.addEventListener('change', function () {
                progPost({ exercise: sel.value, metric: card.metric, weeks: card.weeks, person: card.person_ref }, wrap);
            });
            wrap.appendChild(sel);
        }

        if (!card.has_data) {
            var empty = document.createElement('div');
            empty.className = 'prog-empty';
            empty.textContent = card.exercise
                ? 'No sets for ' + card.exercise + ' in the last ' + card.weeks + ' weeks.'
                : 'Log some workouts and I’ll chart your progress here.';
            wrap.appendChild(empty);
            wrap.appendChild(progControls(card, wrap));
            return;
        }

        // Summary line — lead with the PEAK (best). No latest-vs-first delta/percentage:
        // sub-max sessions make that misleading (a lighter day isn't "getting weaker").
        var s = card.summary;
        var summary = document.createElement('div');
        summary.className = 'prog-summary';
        summary.innerHTML = '<span class="prog-metric">' + (PROG_METRIC_SHORT[card.metric] || card.metric) + '</span>'
            + '<span class="prog-best-val">best ' + progFmt(s.best) + ' ' + progEsc(card.unit) + '</span>'
            + '<span class="prog-sessions">' + s.sessions + ' session' + (s.sessions === 1 ? '' : 's') + '</span>';
        wrap.appendChild(summary);

        var chart = document.createElement('div');
        chart.className = 'prog-chart';
        chart.innerHTML = progChartSvg(card);
        wrap.appendChild(chart);

        // Tap-to-inspect readout (mobile has no hover, so <title> alone isn't enough).
        var readout = document.createElement('div');
        readout.className = 'prog-readout';
        wrap.appendChild(readout);
        wireProgTaps(chart, readout, card);

        // Legend distinguishing tested (1-rep) maxes from Epley estimates.
        if (card.metric === 'est_1rm') {
            var leg = document.createElement('div');
            leg.className = 'prog-legend';
            leg.innerHTML = '<span class="prog-leg real">◆</span> tested max'
                + '<span class="prog-leg est">●</span> estimated';
            wrap.appendChild(leg);
        }

        if (s.sessions === 1) {
            var one = document.createElement('div');
            one.className = 'prog-hint';
            one.textContent = 'Only one session in range — log more to see a trend.';
            wrap.appendChild(one);
        }
        var latest = document.createElement('div');
        latest.className = 'prog-hint';
        latest.textContent = 'Latest: ' + progFmt(s.last) + ' ' + card.unit;
        wrap.appendChild(latest);

        wrap.appendChild(progControls(card, wrap));
    }

    // Metric + time-range segmented toggles.
    function progControls(card, wrap) {
        var box = document.createElement('div');
        box.className = 'prog-controls';

        var metrics = document.createElement('div');
        metrics.className = 'prog-seg';
        (card.metrics || []).forEach(function (m) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'prog-seg-btn' + (m.key === card.metric ? ' on' : '');
            b.textContent = PROG_METRIC_SHORT[m.key] || m.label;
            b.addEventListener('click', function () {
                if (m.key === card.metric) return;
                progPost({ exercise: card.exercise, metric: m.key, weeks: card.weeks, person: card.person_ref }, wrap);
            });
            metrics.appendChild(b);
        });
        box.appendChild(metrics);

        var ranges = document.createElement('div');
        ranges.className = 'prog-seg';
        (card.ranges || []).forEach(function (w) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'prog-seg-btn' + (w === card.weeks ? ' on' : '');
            b.textContent = w >= 52 ? '1y' : (w + 'w');
            b.addEventListener('click', function () {
                if (w === card.weeks) return;
                progPost({ exercise: card.exercise, metric: card.metric, weeks: w, person: card.person_ref }, wrap);
            });
            ranges.appendChild(b);
        });
        box.appendChild(ranges);

        return box;
    }

    function progPost(body, wrap) {
        wrap.classList.add('loading');
        return fetch('/api/workout-progress.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(body)
        }).then(function (r) { return r.json(); }).then(function (res) {
            wrap.classList.remove('loading');
            if (res && res.card) buildProgression(wrap, res.card);
        }).catch(function () { wrap.classList.remove('loading'); });
    }

    function progLongDate(iso) {
        var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!m) return String(iso);
        var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        return parseInt(m[3], 10) + ' ' + months[parseInt(m[2], 10) - 1] + ' ' + m[1];
    }

    // Makes chart points tappable: a tap fills the readout with the point's real values
    // and highlights it. Defaults to the latest point so the readout is never empty.
    function wireProgTaps(chart, readout, card) {
        var svg = chart.querySelector('.prog-svg');
        if (!svg) return;
        var points = card.points || [];
        var showReal = card.metric === 'est_1rm';

        function select(idx) {
            var p = points[idx];
            if (!p) return;
            var prev = svg.querySelector('.prog-dot.sel');
            if (prev) prev.classList.remove('sel');
            var marker = svg.querySelector('.prog-dot[data-idx="' + idx + '"]');
            if (marker) marker.classList.add('sel');

            var tag = showReal
                ? '<span class="prog-ro-tag ' + (p.real ? 'real' : 'est') + '">'
                    + (p.real ? 'tested max' : 'estimated') + '</span>'
                : '';
            readout.innerHTML = '<span class="prog-ro-date">' + progEsc(progLongDate(p.date)) + '</span>'
                + '<span class="prog-ro-val">' + progFmt(p.value) + ' ' + progEsc(card.unit || '') + '</span>'
                + (p.detail ? '<span class="prog-ro-detail">' + progEsc(p.detail) + '</span>' : '')
                + tag;
        }

        Array.prototype.forEach.call(svg.querySelectorAll('.prog-hit'), function (h) {
            h.addEventListener('click', function () {
                select(parseInt(h.getAttribute('data-idx'), 10));
            });
        });
        select(points.length - 1);
    }

    // ---- Work-hours bar chart card -----------------------------------------------
    // Human label for a bucket, e.g. "Mon 6 Jul", "Week of 6 Jul", "Jul 2026".
    function wchWhen(card, b) {
        if (card.mode === 'custom') {
            if (card.bucket_word === 'day') return b.sub;
            if (card.bucket_word === 'month') return b.label + ' ' + b.sub;
            return 'Week of ' + b.sub;
        }
        if (card.mode === 'week') return b.label + ' ' + b.sub;
        if (card.mode === 'year') return b.label + ' ' + b.sub;
        return 'Week of ' + b.sub;
    }

    // Shared categorical palette for multi-series charts (work stacks, generic charts).
    // CSS vars so themes can override; the first series follows the theme accent.
    function seriesColor(i) {
        return 'var(--series-' + ((i % 6) + 1) + ')';
    }

    function wchFmtMin(m) {
        var h = Math.floor(m / 60), r = m % 60;
        return h === 0 ? r + 'm' : (r === 0 ? h + 'h' : h + 'h ' + r + 'm');
    }

    function wchBarsSvg(card) {
        var bars = card.bars || [];
        var dims = chartDims(320, 150);
        var W = dims[0], H = dims[1], padL = 8, padR = 8, padT = 12, padB = 22;
        var innerW = W - padL - padR, innerH = H - padT - padB;
        var n = bars.length || 1;
        var maxMin = Math.max.apply(null, bars.map(function (b) { return b.minutes; }).concat([1]));
        var y0 = padT + innerH;
        var step = innerW / n;
        var barW = Math.min(step * 0.64, 34 * Math.min(2, W / 320));   // wider bars on a wide panel
        function bx(i) { return padL + step * i + (step - barW) / 2; }

        var grid = '<line class="wch-grid" x1="' + padL + '" y1="' + padT + '" x2="' + (W - padR) + '" y2="' + padT + '"/>'
            + '<text class="wch-ylab" x="' + padL + '" y="' + (padT - 3) + '">' + progFmt(maxMin / 60) + 'h</text>'
            + '<line class="wch-grid base" x1="' + padL + '" y1="' + y0 + '" x2="' + (W - padR) + '" y2="' + y0 + '"/>';

        var rects = '', hits = '', labels = '';
        var many = n > 8;
        bars.forEach(function (b, i) {
            var h = maxMin > 0 ? (b.minutes / maxMin) * innerH : 0;
            var x = bx(i);
            if (b.minutes > 0 && card.stacked && b.split) {
                // Stacked per workplace (order = card.places), bottom-up.
                var yTop = y0;
                b.split.forEach(function (m, si) {
                    if (!m) return;
                    var sh = maxMin > 0 ? (m / maxMin) * innerH : 0;
                    yTop -= sh;
                    var pl = (card.places[si] && card.places[si].place) || '—';
                    rects += '<rect class="wch-bar wch-seg" data-idx="' + i + '" style="fill:' + seriesColor(si) + '" x="' + x.toFixed(1)
                        + '" y="' + yTop.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(sh, 1).toFixed(1) + '">'
                        + '<title>' + progEsc(wchWhen(card, b) + ' · ' + pl + ' ' + wchFmtMin(m)) + '</title></rect>';
                });
            } else if (b.minutes > 0) {
                var bh = Math.max(h, 2);
                var cls = 'wch-bar' + (b.ongoing ? ' ongoing' : '');
                rects += '<rect class="' + cls + '" data-idx="' + i + '" x="' + x.toFixed(1) + '" y="' + (y0 - bh).toFixed(1)
                    + '" width="' + barW.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="0">'
                    + '<title>' + progEsc(wchWhen(card, b) + ' · ' + b.total + (b.ongoing ? ' · on the clock' : '')) + '</title></rect>';
            }
            hits += '<rect class="wch-hit" data-idx="' + i + '" x="' + (padL + step * i).toFixed(1) + '" y="' + padT
                + '" width="' + step.toFixed(1) + '" height="' + innerH.toFixed(1) + '"/>';
            if (!many || i % 2 === 0 || i === n - 1) {
                labels += '<text class="wch-xlab" x="' + (x + barW / 2).toFixed(1) + '" y="' + (H - 8)
                    + '" text-anchor="middle">' + progEsc(b.label) + '</text>';
            }
        });

        return '<svg class="wch-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img">' + grid + rects + labels + hits + '</svg>';
    }

    // ---- Generic chart card (kind 'chart', from the show_chart tool) --------------
    // Bar (grouped or stacked) or line, 1–6 series, values the model took from tool
    // results. Tap a column for its values. Plain inline SVG like the work chart.
    function chartFmt(v, unit) {
        var n = Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('da-DK')
            : (Math.round(v * 100) / 100).toLocaleString('da-DK');
        return unit ? n + ' ' + unit : n;
    }

    function chartSvg(card) {
        var labels = card.labels || [], series = card.series || [];
        var n = labels.length || 1, S = series.length || 1;
        var dims = chartDims(320, 170);
        var W = dims[0], H = dims[1], padL = 8, padR = 8, padT = 14, padB = 22;
        var innerW = W - padL - padR, innerH = H - padT - padB;
        var stacked = !!card.stacked, isLine = card.type === 'line';

        // Value range (include 0; supports negatives, e.g. a loss month).
        var maxV = 0, minV = 0;
        for (var i = 0; i < n; i++) {
            var pos = 0, neg = 0;
            series.forEach(function (sr) {
                var v = +sr.values[i] || 0;
                if (stacked) { if (v >= 0) pos += v; else neg += v; }
                else { maxV = Math.max(maxV, v); minV = Math.min(minV, v); }
            });
            if (stacked) { maxV = Math.max(maxV, pos); minV = Math.min(minV, neg); }
        }
        if (isLine) {
            // A trend reads better on its own scale (110 vs 100 kg shouldn't look flat).
            var all = [];
            series.forEach(function (sr) { sr.values.forEach(function (v) { all.push(+v || 0); }); });
            var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all);
            var pad = (hi - lo) * 0.12 || Math.abs(hi) * 0.1 || 1;
            minV = lo >= 0 ? Math.max(0, lo - pad) : lo - pad;
            maxV = hi + pad;
        }
        if (maxV === minV) maxV = minV + 1;
        function y(v) { return padT + (maxV - v) / (maxV - minV) * innerH; }
        var y0 = Math.min(Math.max(y(0), padT), padT + innerH), step = innerW / n;

        var out = '<line class="wch-grid" x1="' + padL + '" y1="' + padT + '" x2="' + (W - padR) + '" y2="' + padT + '"/>'
            + '<text class="wch-ylab" x="' + padL + '" y="' + (padT - 3) + '">' + progEsc(chartFmt(maxV, card.unit)) + '</text>'
            + '<line class="wch-grid base" x1="' + padL + '" y1="' + y0.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y0.toFixed(1) + '"/>';
        // Bottom-of-scale label, right-aligned just above the plot floor (clear of x labels);
        // appended after the marks (below) so it stays on top, with a halo.
        var minLab = minV !== 0
            ? '<text class="wch-ylab halo" x="' + (W - padR) + '" y="' + (padT + innerH - 3) + '" text-anchor="end">'
                + progEsc(chartFmt(minV, card.unit)) + '</text>'
            : '';

        if (isLine) {
            series.forEach(function (sr, si) {
                var pts = sr.values.map(function (v, i) {
                    return (padL + step * i + step / 2).toFixed(1) + ',' + y(+v || 0).toFixed(1);
                });
                out += '<polyline fill="none" stroke-width="2" stroke-linejoin="round" style="stroke:' + seriesColor(si) + '" points="' + pts.join(' ') + '"/>';
                if (n <= 24) {
                    sr.values.forEach(function (v, i) {
                        out += '<circle r="2.6" style="fill:' + seriesColor(si) + '" cx="' + (padL + step * i + step / 2).toFixed(1) + '" cy="' + y(+v || 0).toFixed(1) + '"/>';
                    });
                }
            });
        } else {
            var groupW = Math.min(step * 0.72, (stacked ? 34 : 14 * S + 6) * Math.min(2, W / 320));
            var barW = stacked ? groupW : groupW / S;
            labels.forEach(function (_, i) {
                var gx = padL + step * i + (step - groupW) / 2, up = y0, down = y0;
                series.forEach(function (sr, si) {
                    var v = +sr.values[i] || 0;
                    if (!v) return;
                    var h = Math.abs(y(v) - y0), x, top;
                    if (stacked) {
                        x = gx;
                        if (v >= 0) { up -= h; top = up; } else { top = down; down += h; }
                    } else {
                        x = gx + barW * si;
                        top = v >= 0 ? y0 - h : y0;
                    }
                    out += '<rect class="chart-bar" data-idx="' + i + '" style="fill:' + seriesColor(si) + '" x="' + x.toFixed(1)
                        + '" y="' + top.toFixed(1) + '" width="' + Math.max(barW - (stacked ? 0 : 1), 1).toFixed(1)
                        + '" height="' + Math.max(h, 1).toFixed(1) + '" rx="0"/>';
                });
            });
        }

        out += minLab;
        var many = n > 8, every = Math.ceil(n / 8);
        labels.forEach(function (l, i) {
            if (!many || i % every === 0 || i === n - 1) {
                out += '<text class="wch-xlab" x="' + (padL + step * i + step / 2).toFixed(1) + '" y="' + (H - 8)
                    + '" text-anchor="middle">' + progEsc(l) + '</text>';
            }
            out += '<rect class="wch-hit" data-idx="' + i + '" x="' + (padL + step * i).toFixed(1) + '" y="' + padT
                + '" width="' + step.toFixed(1) + '" height="' + innerH.toFixed(1) + '"/>';
        });

        return '<svg class="wch-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + progEsc(card.title || 'Chart') + '">' + out + '</svg>';
    }

    function buildChart(wrap, card) {
        wrap.innerHTML = '';
        var head = document.createElement('div');
        head.className = 'plan-card-title';
        head.textContent = card.title || 'Chart';
        wrap.appendChild(head);

        var chart = document.createElement('div');
        chart.className = 'wch-chart';
        chart.innerHTML = chartSvg(card);
        wrap.appendChild(chart);

        var readout = document.createElement('div');
        readout.className = 'prog-readout';
        wrap.appendChild(readout);

        var series = card.series || [];
        function select(i) {
            var svg = chart.querySelector('svg');
            Array.prototype.forEach.call(svg.querySelectorAll('.chart-bar.sel'), function (el) { el.classList.remove('sel'); });
            Array.prototype.forEach.call(svg.querySelectorAll('.chart-bar[data-idx="' + i + '"]'), function (el) { el.classList.add('sel'); });
            var parts = series.map(function (sr) {
                return (series.length > 1 ? progEsc(sr.name) + ' ' : '') + progEsc(chartFmt(+sr.values[i] || 0, card.unit));
            });
            readout.innerHTML = '<span class="prog-ro-date">' + progEsc((card.labels || [])[i] || '') + '</span>'
                + '<span class="prog-ro-val">' + parts.join(' · ') + '</span>';
        }
        Array.prototype.forEach.call(chart.querySelectorAll('.wch-hit'), function (h) {
            h.addEventListener('click', function () { select(parseInt(h.getAttribute('data-idx'), 10)); });
        });
        select((card.labels || []).length - 1);

        if (series.length > 1) {
            var legend = document.createElement('div');
            legend.className = 'work-breakdown';
            series.forEach(function (sr, si) {
                var chip = document.createElement('span');
                chip.className = 'work-place-total';
                var sw = document.createElement('span');
                sw.className = 'chart-swatch';
                sw.style.background = seriesColor(si);
                chip.appendChild(sw);
                chip.appendChild(document.createTextNode(sr.name));
                legend.appendChild(chip);
            });
            wrap.appendChild(legend);
        }

        if (card.source) {
            var src = document.createElement('div');
            src.className = 'chart-source';
            src.textContent = 'Data: ' + card.source;
            wrap.appendChild(src);
        }
    }

    function renderChart(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card wch-card';
        buildChart(wrap, card);
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }


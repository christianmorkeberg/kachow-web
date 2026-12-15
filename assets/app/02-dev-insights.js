    // ---- Developer mode: per-message diagnostics + "report to developer" ----------
    var DEV_KEY = 'kachow.dev';
    var devMode = localStorage.getItem(DEV_KEY) === '1';

    function applyDevMode() {
        document.body.classList.toggle('devmode', devMode);
        var b = document.getElementById('devModeToggle');
        if (b) {
            b.classList.toggle('tm-on', devMode);
            b.setAttribute('aria-pressed', devMode ? 'true' : 'false');
            setIconText(b, 'wrench', devMode ? 'Developer mode — on' : 'Developer mode');
        }
    }
    (function initDevMode() {
        var b = document.getElementById('devModeToggle');
        if (b) b.addEventListener('click', function () {
            devMode = !devMode;
            localStorage.setItem(DEV_KEY, devMode ? '1' : '0');
            applyDevMode();
        });
        applyDevMode();
    })();

    // ---- Insights: in-app usage/perf dashboard (admin-gated by the API) ------------
    // Fetches the diagnostics rollup (api/usage-stats.php) and renders it as cards +
    // bars + a daily trend, with a live auto-refresh and per-tool drill-down. All
    // charts are plain CSS (CSP-safe, no external lib).
    var insights = { days: 7, live: true, timer: null, expanded: null, loading: false };

    function openInsights() {
        if (document.getElementById('insightsOverlay')) return;
        var ov = document.createElement('div');
        ov.id = 'insightsOverlay';
        ov.className = 'insights-overlay';
        ov.innerHTML =
            '<div class="insights-box" role="dialog" aria-label="Usage insights">' +
            '  <div class="insights-head">' +
            '    <div class="insights-title">' + icon('chart-column', 'ic-lead') + 'Insights</div>' +
            '    <div class="insights-filters"><div class="insights-ranges" id="insRanges"></div>' +
            '    <label class="insights-live"><input type="checkbox" id="insLive"> live</label></div>' +
            '    <div class="insights-actions">' +
            '    <button type="button" class="insights-refresh" id="insExport" title="Export (Markdown)" aria-label="Export">' + icon('download') + '</button>' +
            '    <button type="button" class="insights-refresh" id="insRefresh" title="Refresh" aria-label="Refresh">' + icon('refresh-cw') + '</button>' +
            '    <button type="button" class="insights-close" id="insClose" aria-label="Close">' + icon('x') + '</button></div>' +
            '  </div>' +
            '  <div class="insights-body" id="insBody"><div class="insights-loading">Loading…</div></div>' +
            '</div>';
        document.body.appendChild(ov);

        var ranges = [['1', '24h'], ['7', '7d'], ['30', '30d'], ['', 'all']];
        var rc = ov.querySelector('#insRanges');
        ranges.forEach(function (r) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'ins-range';
            b.dataset.days = r[0];
            b.textContent = r[1];
            if ((r[0] === '' ? null : parseInt(r[0], 10)) === insights.days) b.classList.add('on');
            b.addEventListener('click', function () {
                insights.days = r[0] === '' ? null : parseInt(r[0], 10);
                insights.expanded = null;
                ov.querySelectorAll('.ins-range').forEach(function (x) { x.classList.remove('on'); });
                b.classList.add('on');
                loadInsights();
                loadInsightsCost(); loadInsightsShadow();
            });
            rc.appendChild(b);
        });

        var live = ov.querySelector('#insLive');
        live.checked = insights.live;
        live.addEventListener('change', function () { insights.live = live.checked; scheduleInsights(); });
        ov.querySelector('#insRefresh').addEventListener('click', function () { loadInsights(); loadInsightsCost(); loadInsightsShadow(); });
        ov.querySelector('#insExport').addEventListener('click', exportInsights);
        ov.querySelector('#insClose').addEventListener('click', closeInsights);
        ov.addEventListener('click', function (e) { if (e.target === ov) closeInsights(); });

        loadInsights();
        loadInsightsCost(); loadInsightsShadow();
        scheduleInsights();
    }

    function closeInsights() {
        if (insights.timer) { clearInterval(insights.timer); insights.timer = null; }
        var ov = document.getElementById('insightsOverlay');
        if (ov) ov.remove();
    }

    // ---- Cost: tokens and the estimated money per purpose / model / day, from what the Gemini API reports (api/usage-cost.php). Prices are entered here (USD per million tokens). ----
    function insMoney(v) { return v === null || v === undefined ? '—' : '$' + (v < 0.01 ? v.toFixed(4) : v.toFixed(2)); }
    function insTok(n) { return n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n || 0); }
    function loadInsightsCost() {
        var body = document.getElementById('insBody');
        if (!body) return;
        var box = document.getElementById('insCost');
        if (!box) { box = document.createElement('div'); box.id = 'insCost'; box.className = 'ins-section ins-cost'; body.appendChild(box); }
        if (!box.firstChild) box.innerHTML = '<h4>Cost (estimate)</h4><div class="insights-loading">Loading…</div>';
        fetch('/api/usage-cost.php' + (insights.days ? '?days=' + insights.days : ''), { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (document.getElementById('insCost') === box) drawInsightsCost(box, j); })
            .catch(function () { box.innerHTML = '<h4>Cost (estimate)</h4><div class="insights-error">Could not load the cost.</div>'; });
    }
    function drawInsightsCost(box, j) {
        if (!j || j.ok === false || j.error) {
            box.innerHTML = '<h4>Cost (estimate)</h4><div class="insights-error">' + progEsc((j && j.error) || 'No data.') + '</div>';
            return;
        }
        var t = j.totals || {};
        var unpriced = t.unpriced_calls || 0;
        var h = '<h4>Cost (estimate) · ' + (insights.days ? 'last ' + insights.days + 'd' : 'all history') + '</h4>' +
            '<div class="ins-cards">' + insCard(insMoney(unpriced === t.calls && t.calls ? null : t.cost), 'est. cost') + insCard(t.calls || 0, 'calls') +
            insCard(insTok(t.prompt), 'prompt tokens') + insCard(insTok(t.cached), 'cached') + insCard(insTok((t.output || 0) + (t.thoughts || 0)), 'reply + thinking') + '</div>';
        if (unpriced) h += '<div class="ins-meta">' + unpriced + ' call' + (unpriced === 1 ? '' : 's') + ' on a model with no price yet — set it below to include them in the cost.</div>';
        function table(title, rows, keyLabel) {
            if (!rows || !rows.length) return '';
            var x = '<div class="ins-sub">' + title + '</div><table class="ins-table"><thead><tr><th>' + keyLabel + '</th><th>calls</th><th>prompt</th><th>cached</th><th>reply</th><th>think</th><th>cost</th></tr></thead><tbody>';
            rows.forEach(function (r) {
                x += '<tr><td>' + progEsc(r.key) + '</td><td>' + r.calls + '</td><td>' + insTok(r.prompt) + '</td><td>' + insTok(r.cached) + '</td><td>' + insTok(r.output) + '</td><td>' + insTok(r.thoughts) + '</td><td>' +
                    (r.unpriced_calls && r.unpriced_calls === r.calls ? '—' : insMoney(r.cost)) + (r.unpriced_calls && r.unpriced_calls !== r.calls ? '*' : '') + '</td></tr>';
            });
            return x + '</tbody></table>';
        }
        h += table('What costs what (by purpose)', j.by_purpose, 'purpose') + table('By model', j.by_model, 'model') + table('By day', (j.by_day || []).slice(-14).reverse(), 'day');
        // Prices: one row per model seen or priced; blank = no price yet. USD per million tokens.
        var models = {};
        (j.by_model || []).forEach(function (r) { models[r.key] = true; });
        Object.keys(j.prices || {}).forEach(function (m) { models[m] = true; });
        h += '<div class="ins-sub">Prices (USD per million tokens)</div><div class="ins-prices" id="insPrices"></div>';
        box.innerHTML = h;
        var pbox = box.querySelector('#insPrices');
        Object.keys(models).sort().forEach(function (m) {
            var p = (j.prices || {})[m] || null;
            var row = document.createElement('form');
            row.className = 'ins-price-row';
            row.innerHTML = '<span class="ins-price-model">' + progEsc(m) + '</span>' +
                '<label>in <input name="i" inputmode="decimal" value="' + (p ? p.input_per_m : '') + '" placeholder="in"></label>' +
                '<label>cached <input name="c" inputmode="decimal" value="' + (p ? p.cached_per_m : '') + '" placeholder="cached"></label>' +
                '<label>out <input name="o" inputmode="decimal" value="' + (p ? p.output_per_m : '') + '" placeholder="out + thinking"></label>' +
                '<button type="submit" class="sched-btn">Save</button><span class="set-status"></span>';
            row.addEventListener('submit', function (e) {
                e.preventDefault();
                var st = row.querySelector('.set-status');
                st.textContent = '…';
                fetch('/api/usage-cost.php' + (insights.days ? '?days=' + insights.days : ''), {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
                    body: JSON.stringify({ model: m, input_per_m: row.i.value, cached_per_m: row.c.value, output_per_m: row.o.value })
                }).then(function (r) { return r.json(); }).then(function (res) {
                    if (res && res.ok !== false && !res.error) { drawInsightsCost(box, res); }
                    else { st.textContent = (res && res.error) || 'Not saved'; st.className = 'set-status is-err'; }
                }).catch(function () { st.textContent = 'Network error'; st.className = 'set-status is-err'; });
            });
            pbox.appendChild(row);
        });
        if (!Object.keys(models).length) pbox.innerHTML = '<div class="ins-meta">No calls recorded yet.</div>';
    }

    // ---- Tool targeting (shadow): would a targeted tool list (the message's areas + the most used tools + new ones + a small core) have held the tools the
    // model really called? Per top-N size: the miss rate and the saving. Nothing is switched yet — this is what decides whether and how (api/tool-shadow.php). ----
    function loadInsightsShadow() {
        var body = document.getElementById('insBody');
        if (!body) return;
        var box = document.getElementById('insShadow');
        if (!box) { box = document.createElement('div'); box.id = 'insShadow'; box.className = 'ins-section ins-cost'; body.appendChild(box); }
        if (!box.firstChild) box.innerHTML = '<h4>Tool targeting (shadow)</h4><div class="insights-loading">Loading…</div>';
        fetch('/api/tool-shadow.php' + (insights.days ? '?days=' + insights.days : ''), { credentials: 'same-origin' })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (document.getElementById('insShadow') === box) drawInsightsShadow(box, j); })
            .catch(function () { box.innerHTML = '<h4>Tool targeting (shadow)</h4><div class="insights-error">Could not load.</div>'; });
    }
    function drawInsightsShadow(box, j) {
        if (!j || j.ok === false || j.error) {
            box.innerHTML = '<h4>Tool targeting (shadow)</h4><div class="insights-error">' + progEsc((j && j.error) || 'No data.') + '</div>';
            return;
        }
        var h = '<h4>Tool targeting (shadow)</h4>' +
            '<div class="ins-meta">' + j.turns + ' turns measured (' + j.turns_with_tools + ' used tools) · the full list today is ' + insTok(j.full_chars_avg) + ' chars per call. ' +
            'Per top-N size: what a targeted list would have missed and how big it would have been.</div>';
        if (!j.turns) { box.innerHTML = h + '<div class="insights-loading">No turns measured yet.</div>'; return; }
        h += '<table class="ins-table"><thead><tr><th>top N</th><th>would miss</th><th>miss rate</th><th>list size</th><th>saving</th></tr></thead><tbody>';
        (j.sizes || []).forEach(function (x) {
            h += '<tr><td>' + x.n + '</td><td>' + x.missed_turns + ' turn' + (x.missed_turns === 1 ? '' : 's') + '</td><td>' + (x.miss_rate === null ? '—' : (x.miss_rate * 100).toFixed(1) + '%') +
                '</td><td>' + insTok(x.chars_avg) + '</td><td>' + (x.saving === null ? '—' : Math.round(x.saving * 100) + '%') + '</td></tr>';
        });
        h += '</tbody></table>';
        (j.sizes || []).forEach(function (x) {
            var names = Object.keys(x.missed_tools || {});
            if (!names.length) return;
            h += '<div class="ins-sub">Would have been missing at top ' + x.n + ': ' + names.map(function (t) { return progEsc(t) + ' ×' + x.missed_tools[t]; }).join(', ') + '</div>';
        });
        h += insPartsHtml(j.parts);
        box.innerHTML = h;
    }

    // What fills the targeted list (top 30): each tool counted once, in the first part it belongs to. Logged from 2026-12-15 (needs the parts migration).
    var INS_PARTS = [['core', 'core'], ['matched', 'areas'], ['new', 'new tools'], ['top', 'top 30 (rest)']];
    function insPartsHtml(p) {
        if (!p || !p.turns) return '';
        var a = p.avg || {}, mx = Math.max(1, a.total || 0);
        var h = '<div class="ins-section ins-parts"><h4>What fills the targeted list <span class="ins-h-note">· average chars per turn, ' + p.turns + ' turns</span></h4>';
        INS_PARTS.forEach(function (x) { h += insBar(x[1], a[x[0]] || 0, mx, '', 'ins-fill-t', insTok(a[x[0]] || 0)); });
        h += insBar('total', a.total || 0, mx, '', '', insTok(a.total || 0));
        if ((p.groups || []).length) {
            h += '<table class="ins-table"><thead><tr><th>area</th><th>matched in</th><th>its tools</th></tr></thead><tbody>';
            p.groups.slice(0, 12).forEach(function (g) {
                h += '<tr><td>' + progEsc(g.group) + '</td><td>' + (g.share * 100).toFixed(0) + '% of turns</td><td>' + insTok(g.chars) + ' chars</td></tr>';
            });
            h += '</tbody></table>';
        }
        return h + '</div>';
    }

    // The routing log names each targeted / learned turn with its list size ("TARGETED (86 tools)"): one row per kind, with the sizes, instead of one per size.
    function insRoutes(routing) {
        var by = {}, order = [];
        (routing || []).forEach(function (r) {
            var m = /^(TARGETED|LEARNED) \((\d+) tools?\)$/.exec(r.group || '');
            var key = m ? m[1] : r.group;
            if (!by[key]) { by[key] = { group: key, count: 0, sizes: [] }; order.push(key); }
            by[key].count += r.count;
            if (m) for (var i = 0; i < r.count; i++) by[key].sizes.push(+m[2]);
        });
        return order.map(function (k) {
            var x = by[k];
            if (x.sizes.length) {
                x.sizes.sort(function (p, q) { return p - q; });
                var avg = Math.round(x.sizes.reduce(function (t, v) { return t + v; }, 0) / x.sizes.length);
                var lo = x.sizes[0], hi = x.sizes[x.sizes.length - 1];
                x.note  = avg + ' tools avg' + (lo !== hi ? ' (' + lo + '–' + hi + ')' : '');
                x.label = x.group + ' · ' + x.note;
            } else {
                x.label = x.group;
            }
            return x;
        }).sort(function (p, q) { return q.count - p.count; });
    }

    function scheduleInsights() {
        if (insights.timer) { clearInterval(insights.timer); insights.timer = null; }
        if (insights.live && document.getElementById('insightsOverlay')) {
            insights.timer = setInterval(loadInsights, 10000);
        }
    }

    function loadInsights() {
        if (insights.loading) return;
        insights.loading = true;
        var qs = insights.days ? ('?days=' + insights.days) : '';
        fetch('/api/usage-stats.php' + qs, { credentials: 'same-origin' })
            .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
            .then(function (res) {
                insights.loading = false;
                var body = document.getElementById('insBody');
                if (!body) return;
                if (!res.ok || !res.j || !res.j.ok) {
                    body.innerHTML = '<div class="insights-error">' +
                        progEsc((res.j && res.j.error) || 'Could not load insights.') + '</div>';
                    return;
                }
                renderInsights(res.j.stats);
            })
            .catch(function () {
                insights.loading = false;
                var body = document.getElementById('insBody');
                if (body) body.innerHTML = '<div class="insights-error">Network error.</div>';
            });
    }

    function insBar(label, value, max, unit, cls, shown) {
        var pctW = max > 0 ? Math.max(2, Math.round(100 * value / max)) : 0;
        return '<div class="ins-bar-row"><span class="ins-bar-label" title="' + progEsc(label) + '">' + progEsc(label) + '</span>' +
            '<span class="ins-bar-track"><span class="ins-bar-fill ' + (cls || '') + '" style="width:' + pctW + '%"></span></span>' +
            '<span class="ins-bar-val">' + (shown != null ? shown : value + (unit || '')) + '</span></div>';
    }

    function renderInsights(s) {
        var body = document.getElementById('insBody');
        if (!body) return;
        var m = s.meta || {};
        var lat = s.latency || {};
        var html = '';

        // Meta line
        html += '<div class="ins-meta">' + (m.turns || 0) + ' turns · ' +
            progEsc(m.first_at || '—') + ' → ' + progEsc(m.last_at || '—') +
            (m.days ? ' · last ' + m.days + 'd' : ' · all history') + '</div>';

        var keepCost = document.getElementById('insCost');   // the cost and shadow sections load on their own (not on the 10 s refresh), so they survive a redraw
        var keepShadow = document.getElementById('insShadow');
        if (!m.turns) {
            body.innerHTML = html + '<div class="insights-loading">No turns in this range yet.</div>';
            if (keepCost) body.appendChild(keepCost);
            if (keepShadow) body.appendChild(keepShadow);
            return;
        }

        // Summary cards
        var errTotal = (s.errors || []).reduce(function (a, e) { return a + e.count; }, 0);
        html += '<div class="ins-cards">' +
            insCard(m.turns, 'turns') +
            insCard(s.gemini_calls_avg, 'avg round-trips') +
            insCard((lat.total && lat.total.p50 || 0) + 'ms', 'total p50') +
            insCard((lat.gemini && lat.gemini.p95 || 0) + 'ms', 'gemini p95') +
            insCard(errTotal, 'tool errors') +
            '</div>';

        // Latency bars (p50, with p95 in the value)
        var latMax = Math.max(1, (lat.total && lat.total.p95) || 1);
        html += '<div class="ins-section"><h4>Latency (p50 bar · p95 label)</h4>';
        [['total', 'total turn', ''], ['gemini', 'gemini http', 'ins-fill-g'], ['tool', 'tool exec', 'ins-fill-t'], ['app', 'app/db', 'ins-fill-a']].forEach(function (row) {
            var b = lat[row[0]] || { p50: 0, p95: 0 };
            html += '<div class="ins-bar-row"><span class="ins-bar-label">' + row[1] + '</span>' +
                '<span class="ins-bar-track"><span class="ins-bar-fill ' + row[2] + '" style="width:' +
                Math.max(2, Math.round(100 * b.p50 / latMax)) + '%"></span></span>' +
                '<span class="ins-bar-val">' + b.p50 + ' / ' + b.p95 + 'ms</span></div>';
        });
        html += '</div>';

        // Daily trend (turns as column height; title carries detail)
        if ((s.daily || []).length) {
            var anyErr = s.daily.some(function (d) { return d.errors; });
            html += '<div class="ins-section"><h4>Turns per day' + (anyErr ? ' <span class="ins-h-note">· red = day with errors</span>' : '') + '</h4>' +
                insSpark(s.daily.map(function (d) {
                    return { date: d.date, v: d.turns, err: d.errors > 0,
                        tip: d.date + ': ' + d.turns + ' turns, total p50 ' + d.total_p50 + 'ms, gemini p50 ' +
                            d.gemini_p50 + 'ms, ' + d.errors + ' err' };
                }), 'turns') + '</div>';
        }

        // Routing + chaining side by side
        html += '<div class="ins-two">';
        var routes = insRoutes(s.routing);
        var rMax = Math.max.apply(null, routes.map(function (r) { return r.count; }).concat([1]));
        html += '<div class="ins-section"><h4>Routing</h4>';
        routes.forEach(function (r) { html += insBar(r.group, r.count, rMax, '', 'ins-fill-r', r.count + (r.note ? ' · ' + r.note : '')); });
        html += '</div>';
        var cMax = Math.max.apply(null, (s.calls_per_turn || []).map(function (c) { return c.count; }).concat([1]));
        html += '<div class="ins-section"><h4>Tool calls / turn</h4>';
        (s.calls_per_turn || []).forEach(function (c) {
            var lbl = c.n === 0 ? '0 (direct)' : (c.n === 1 ? '1 tool' : c.n + ' chained');
            html += insBar(lbl, c.count, cMax, '', 'ins-fill-c');
        });
        html += '</div></div>';

        // Most-used tools with drill-down
        html += '<div class="ins-section"><h4>Tools (' + (s.tools || []).length + ')</h4>';
        html += '<div class="ins-tools">';
        (s.tools || []).forEach(function (t) {
            var open = insights.expanded === t.name;
            html += '<div class="ins-tool' + (open ? ' open' : '') + '" data-tool="' + progEsc(t.name) + '">' +
                '<div class="ins-tool-hd">' +
                '<span class="ins-tool-name">' + progEsc(t.name) + '</span>' +
                '<span class="ins-tool-stat">' + t.count + '×</span>' +
                '<span class="ins-tool-stat' + (t.err_pct > 0 ? ' bad' : '') + '">' + t.err_pct + '% err</span>' +
                '<span class="ins-tool-stat">' + t.ms_p50 + '/' + t.ms_p95 + 'ms</span>' +
                '<span class="ins-tool-stat">r' + t.avg_round + '</span>' +
                '</div>';
            if (open) html += insToolDetail(t);
            html += '</div>';
        });
        html += '</div></div>';

        // Top errors
        if ((s.errors || []).length) {
            html += '<div class="ins-section"><h4>Top errors</h4><ul class="ins-errs">';
            s.errors.forEach(function (e) {
                html += '<li><span class="ins-err-n">' + e.count + '×</span> <code>' + progEsc(e.tool) +
                    '</code> ' + progEsc(e.msg) + '</li>';
            });
            html += '</ul></div>';
        }

        body.innerHTML = html;
        if (keepCost) body.appendChild(keepCost);
        if (keepShadow) body.appendChild(keepShadow);

        // Wire tool drill-down toggles.
        body.querySelectorAll('.ins-tool-hd').forEach(function (hd) {
            hd.addEventListener('click', function () {
                var name = hd.parentNode.dataset.tool;
                insights.expanded = (insights.expanded === name) ? null : name;
                renderInsights(s); // re-render from the same snapshot (no refetch)
            });
        });
    }

    function insCard(value, label) {
        return '<div class="ins-card"><span class="ins-card-v">' + progEsc(String(value)) +
            '</span><span class="ins-card-l">' + progEsc(label) + '</span></div>';
    }

    // Column chart that always fits its box: y axis shows peak and 0 (with unit), x axis at most
    // five date labels (first and last pinned to the edges); each column's title has the detail.
    function insSpark(points, unit, small) {
        var mx = Math.max.apply(null, points.map(function (p) { return p.v; }).concat([1]));
        var n = points.length, step = Math.max(1, Math.ceil((n - 1) / 4));
        var cols = '', xs = '';
        points.forEach(function (p, i) {
            cols += '<span class="ins-spark-col" title="' + progEsc(p.tip) + '">' +
                '<span class="ins-spark-bar' + (p.err ? ' has-err' : '') + '" style="height:' +
                (p.v ? Math.max(3, Math.round(100 * p.v / mx)) : 0) + '%"></span></span>';
            if (i === 0 || i === n - 1 || (i % step === 0 && n - 1 - i >= step * 0.75)) {
                var pos = n > 1 ? (100 * (i + 0.5) / n) : 50;
                var cls = i === 0 && n > 1 ? ' first' : (i === n - 1 && n > 1 ? ' last' : '');
                xs += '<span class="ins-spark-x' + cls + '" style="left:' + pos.toFixed(2) + '%">' + progEsc(p.date.slice(5)) + '</span>';
            }
        });
        return '<div class="ins-chart' + (small ? ' small' : '') + '">' +
            '<div class="ins-chart-y"><span>' + mx + '</span><span>0</span></div>' +
            '<div class="ins-chart-plot"><div class="ins-spark">' + cols + '</div>' +
            '<div class="ins-spark-xs">' + xs + '</div></div></div>' +
            '<div class="ins-chart-axes">y: ' + progEsc(unit) + ' · x: date (MM-DD)</div>';
    }

    function insToolDetail(t) {
        var html = '<div class="ins-tool-detail">';
        var days = Object.keys(t.daily || {}).sort();
        if (days.length) {
            html += '<div class="ins-spark-title">Calls per day</div>' + insSpark(days.map(function (d) {
                return { date: d, v: t.daily[d], tip: d + ': ' + t.daily[d] + ' calls' };
            }), 'calls', true);
        }
        if ((t.errors || []).length) {
            html += '<ul class="ins-errs">';
            t.errors.forEach(function (e) {
                html += '<li><span class="ins-err-n">' + e.count + '×</span> ' + progEsc(e.msg || '(no message)') + '</li>';
            });
            html += '</ul>';
        } else {
            html += '<div class="ins-tool-clean">no errors</div>';
        }
        return html + '</div>';
    }

    // Export: everything Insights shows for the chosen range — stats, cost, the tool-targeting shadow — as one Markdown file (exact numbers), to keep
    // or to hand to a developer / an AI session. A phone gets the share sheet; a computer downloads the file.
    function exportInsights() {
        var qs = insights.days ? '?days=' + insights.days : '';
        var get = function (u) { return fetch(u + qs, { credentials: 'same-origin' }).then(function (r) { return r.json(); }).catch(function () { return null; }); };
        Promise.all([get('/api/usage-stats.php'), get('/api/usage-cost.php'), get('/api/tool-shadow.php')]).then(function (res) {
            var md = insightsMarkdown(res[0] && res[0].ok ? res[0].stats : null, res[1], res[2]);
            var name = 'kachow-insights-' + (insights.days ? insights.days + 'd-' : 'all-') + new Date().toISOString().slice(0, 10) + '.md';
            var file = new File([md], name, { type: 'text/markdown' });
            var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
            if (coarse && navigator.canShare && navigator.canShare({ files: [file] })) {
                navigator.share({ files: [file], title: name }).catch(function () {});
                return;
            }
            var a = document.createElement('a');
            a.href = URL.createObjectURL(file);
            a.download = name;
            document.body.appendChild(a);
            a.click();
            setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
            toast('Insights exported');
        });
    }
    function insightsMarkdown(s, c, sh) {
        var L = [], range = insights.days ? 'last ' + insights.days + ' days' : 'all history';
        var row = function (cells) { L.push('| ' + cells.map(function (x) { return String(x === null || x === undefined ? '—' : x).replace(/\|/g, '/').replace(/\n/g, ' '); }).join(' | ') + ' |'); };
        var table = function (head, rows) { if (!rows.length) return; row(head); row(head.map(function () { return '---'; })); rows.forEach(row); L.push(''); };
        var pct = function (a, b) { return b ? (100 * a / b).toFixed(1) + ' %' : '—'; };
        L.push('# Kachow insights — ' + range, '', 'Exported ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC.', '');
        if (s && s.meta) {
            var m = s.meta, lat = s.latency || {}, p = function (k) { var b = lat[k] || {}; return (b.p50 || 0) + ' / ' + (b.p95 || 0) + ' ms'; };
            L.push('## Turns', '');
            L.push('- ' + (m.turns || 0) + ' turns, ' + (m.first_at || '—') + ' → ' + (m.last_at || '—') + '; Gemini round-trips per turn: ' + s.gemini_calls_avg);
            L.push('- Latency p50 / p95: total ' + p('total') + ' · Gemini ' + p('gemini') + ' · tools ' + p('tool') + ' · app/db ' + p('app'), '');
            L.push('## Routing', '');
            table(['route', 'turns'], insRoutes(s.routing).map(function (r) { return [r.label, r.count]; }));
            L.push('## Tool calls per turn', '');
            table(['tools called', 'turns'], (s.calls_per_turn || []).map(function (x) { return [x.n, x.count]; }));
        } else {
            L.push('## Turns', '', '(could not load the usage stats)', '');
        }
        L.push('## Cost (' + range + ')', '');
        if (c && c.totals) {
            var t = c.totals;
            L.push('- Calls ' + (t.calls || 0) + ' · prompt tokens ' + (t.prompt || 0) + ' · cached ' + (t.cached || 0) + ' (' + pct(t.cached || 0, t.prompt || 0) + ' of prompt) · reply ' + (t.output || 0) + ' · thinking ' + (t.thoughts || 0));
            L.push('- Estimated cost: ' + (t.unpriced_calls && t.unpriced_calls === t.calls ? 'no prices set' : '$' + (t.cost || 0).toFixed(4)) + (t.unpriced_calls ? ' (' + t.unpriced_calls + ' calls on a model without a price)' : ''), '');
            var costRows = function (rows) { return (rows || []).map(function (r) { return [r.key, r.calls, r.prompt, r.cached, pct(r.cached, r.prompt), r.output, r.thoughts, r.unpriced_calls === r.calls ? null : '$' + (r.cost || 0).toFixed(4)]; }); };
            var head = ['', 'calls', 'prompt', 'cached', 'cached %', 'reply', 'thinking', 'cost'];
            [['By purpose', 'purpose', c.by_purpose], ['By model', 'model', c.by_model], ['By day', 'day', c.by_day]].forEach(function (g) {
                if ((g[2] || []).length) { L.push('### ' + g[0], ''); table([g[1]].concat(head.slice(1)), costRows(g[2])); }
            });
        } else {
            L.push('(could not load the cost)', '');
        }
        L.push('## Tool targeting (shadow)', '');
        if (sh && !sh.error && sh.ok !== false) {
            L.push('- ' + (sh.turns || 0) + ' turns measured (' + (sh.turns_with_tools || 0) + ' used tools); the full tool list is ' + (sh.full_chars_avg || 0) + ' characters per call.', '');
            table(['top N', 'turns that would miss a tool', 'miss rate', 'list size (chars)', 'saving'], (sh.sizes || []).map(function (x) {
                return [x.n, x.missed_turns, x.miss_rate === null ? null : (x.miss_rate * 100).toFixed(1) + ' %', x.chars_avg, x.saving === null ? null : Math.round(x.saving * 100) + ' %'];
            }));
            (sh.sizes || []).forEach(function (x) {
                var names = Object.keys(x.missed_tools || {});
                if (names.length) L.push('- Missing at top ' + x.n + ': ' + names.map(function (n) { return n + ' ×' + x.missed_tools[n]; }).join(', '));
            });
            L.push('');
            var p = sh.parts;
            if (p && p.turns) {
                L.push('### What fills the targeted list (top 30), average chars per turn over ' + p.turns + ' turns', '');
                table(['part', 'chars'], INS_PARTS.map(function (x) { return [x[1], (p.avg || {})[x[0]] || 0]; }).concat([['total', (p.avg || {}).total || 0]]));
                if ((p.groups || []).length) table(['area', 'matched in % of turns', 'its tools (chars)'], p.groups.map(function (g) { return [g.group, (g.share * 100).toFixed(1) + ' %', g.chars]; }));
            }
        } else {
            L.push('(' + ((sh && sh.error) || 'could not load the shadow') + ')', '');
        }
        if (s && (s.tools || []).length) {
            L.push('## Tools', '');
            table(['tool', 'calls', 'errors %', 'p50 / p95 ms', 'avg round'], s.tools.map(function (x) { return [x.name, x.count, x.err_pct, x.ms_p50 + ' / ' + x.ms_p95, x.avg_round]; }));
        }
        if (s && (s.errors || []).length) {
            L.push('## Top errors', '');
            s.errors.forEach(function (e) { L.push('- ' + e.count + '× `' + e.tool + '` ' + String(e.msg || '').replace(/\n/g, ' ')); });
            L.push('');
        }
        return L.join('\n');
    }

    (function initInsights() {
        var b = document.getElementById('insightsBtn');
        if (b) b.addEventListener('click', openInsights);
    })();

    function toast(msg) {
        var t = document.createElement('div');
        t.className = 'toast';
        t.textContent = msg;
        document.body.appendChild(t);
        requestAnimationFrame(function () { t.classList.add('show'); });
        setTimeout(function () { t.classList.remove('show'); setTimeout(function () { t.remove(); }, 300); }, 2600);
    }


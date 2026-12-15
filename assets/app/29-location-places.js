    // ---- Location: ONE card — the day (route, stats, timeline) and the saved places — over ONE map ----------
    // A 'location_day' card opens on the Day tab and a 'places' card on the Places tab; the other half is fetched the first time its
    // tab is used. Both views draw into layer groups of the same Leaflet map and into the same side pane, so asking for "my location"
    // and then for "the registered places" is one card you flip, not two.
    function adoptPanelCard(card, wrap) {
        // The tabs change which kind the panel shows: keep the panel's own record (title, summary, rail) in step with it.
        if (!cardPanel || !wrap.closest('#cardPanelBody')) return;
        panelKind = card.kind;
        panelCard = card;
        setIconText(cardPanelTitle, cardIconFor(card), cardTitleFor(card));
        cardPanelSub.textContent = cardSubFor(card);
        recordRailCard(card);
        renderRail();
    }

    function renderLocation(initial) {
        clearEmptyHint();
        var ctx = {
            view: initial.kind === 'places' ? 'places' : 'day',
            day: initial.kind === 'location_day' ? initial : null,
            places: initial.kind === 'places' ? initial : null,
            token: 0, mapReady: null, fit: null
        };
        var L = null, map = null;                       // Leaflet and the one shared map
        var dayLayer = null, placeLayer = null, draftLayer = null, placeLayers = {};
        var draft = null, hint = null;                  // the place being edited (Places view)
        var card = null, places = [];                   // the Places payload the editor below works on

        var wrap = document.createElement('div');
        wrap.className = 'plan-card loc-card';
        var tabs = document.createElement('div');
        tabs.className = 'loc-tabs';
        var tabBtns = {};
        [['day', daText('Day', 'Dag')], ['places', daText('Places', 'Steder')]].forEach(function (t) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'loc-tab';
            b.textContent = t[1];
            b.addEventListener('click', function () { if (ctx.view !== t[0]) show(t[0]); });
            tabs.appendChild(b);
            tabBtns[t[0]] = b;
        });
        var side = document.createElement('div');
        side.className = 'loc-side';
        var mapEl = document.createElement('div');
        mapEl.className = 'loc-map';
        wrap.appendChild(tabs);
        wrap.appendChild(side);
        wrap.appendChild(mapEl);
        messages.appendChild(wrap);

        function adopt(c) { adoptPanelCard(c, wrap); }

        function hasData(view) {
            var c = view === 'day' ? ctx.day : ctx.places;
            if (!c) return false;
            if (c.stripped) {                           // reopened from chat history: no coordinates were kept
                return view === 'day' ? (c.points || []).length > 0 || !c.date : (c.places || []).length > 0 || !c.count;
            }
            return true;
        }

        function show(view) {
            ctx.view = view;
            draft = null;
            wrap.setAttribute('data-view', view);
            Object.keys(tabBtns).forEach(function (k) { tabBtns[k].classList.toggle('is-active', k === view); });
            mapEl.classList.toggle('places-map', view === 'places');
            var mine = ++ctx.token;                     // a slow answer for an earlier tab must not paint over this one
            if (hasData(view)) { paint(); return; }
            side.innerHTML = '';
            clearLayers();
            var ld = document.createElement('div');
            ld.className = 'plan-empty';
            ld.textContent = view === 'day' ? daText('Loading the day…', 'Henter dagen…') : daText('Loading places…', 'Henter steder…');
            side.appendChild(ld);
            var req = view === 'day'
                ? fetchLocationDay(ctx.day && ctx.day.date ? ctx.day.date : locToday())
                : postPlaces({ action: 'list' }, true);
            req.then(function (j) {
                if (mine !== ctx.token) return;
                if (!j || !j.card) throw new Error('no card');
                if (view === 'day') ctx.day = j.card; else ctx.places = j.card;
                adopt(j.card);
                paint();
            }).catch(function () {
                if (mine === ctx.token) ld.textContent = daText('Could not load that.', 'Kunne ikke hente det.');
            });
        }

        // A saved / deleted place changes what the day card says about "time in your places", so the day is re-read next time.
        function placesChanged(c) {
            ctx.places = c;
            ctx.day = null;
            adopt(c);
            show('places');
        }

        function paint() {
            draft = null;
            side.innerHTML = '';
            if (ctx.view === 'day') buildDay(); else buildPlaces();
            withMap(function () { if (ctx.view === 'day') drawDay(); else drawPlaces(); });
        }

        // ---------- the shared map ----------
        function clearLayers() {
            if (!map) return;
            dayLayer.clearLayers();
            placeLayer.clearLayers();
            draftLayer.clearLayers();
            placeLayers = {};
        }
        function withMap(fn) {
            if (map) { fn(); return; }
            if (!ctx.mapReady) {
                ctx.mapReady = loadLeaflet().then(function (lib) {
                    if (!mapEl.isConnected) return null;
                    L = lib;
                    map = L.map(mapEl, { zoomControl: true, attributionControl: true });
                    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
                        maxZoom: 19,
                        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
                    }).addTo(map);
                    dayLayer = L.layerGroup().addTo(map);
                    placeLayer = L.layerGroup().addTo(map);
                    draftLayer = L.featureGroup().addTo(map);
                    map.on('click', function (ev) {
                        if (ctx.view !== 'places' || !draft) return;
                        var ll = [Math.round(ev.latlng.lat * 1e6) / 1e6, Math.round(ev.latlng.lng * 1e6) / 1e6];
                        if (draft.shape === 'circle') { draft.lat = ll[0]; draft.lon = ll[1]; }
                        else draft.polygon.push(ll);
                        drawDraft();
                    });
                    if (window.ResizeObserver) {
                        var lastW = mapEl.clientWidth;
                        new ResizeObserver(function () {
                            if (mapEl.clientWidth && mapEl.clientWidth !== lastW) {
                                lastW = mapEl.clientWidth;
                                if (ctx.fit) ctx.fit(); else map.invalidateSize();
                            }
                        }).observe(mapEl);
                    }
                    return map;
                });
            }
            ctx.mapReady.then(function (m) { if (m) fn(); })
                .catch(function () { mapEl.textContent = daText('The map could not load.', 'Kortet kunne ikke indlæses.'); });
        }

        // ---------- Day view ----------
        function buildDay() {
            var card = ctx.day;
            var st = card.stats || {};
        // Header: day with previous / next (no "next" past today).
        var head = document.createElement('div');
        head.className = 'plan-card-title loc-head';
        var prev = document.createElement('button');
        prev.type = 'button';
        prev.className = 'loc-nav';
        prev.setAttribute('aria-label', daText('Previous day', 'Forrige dag'));
        prev.innerHTML = icon('chevron-left');
        var title = document.createElement('span');
        title.className = 'loc-title';
        title.textContent = card.title || card.date || '';
        var next = document.createElement('button');
        next.type = 'button';
        next.className = 'loc-nav';
        next.setAttribute('aria-label', daText('Next day', 'Næste dag'));
        next.innerHTML = icon('chevron-right');
        next.disabled = !card.date || card.date >= locToday();
        function go(days) {
            if (!card.date) return;
            prev.disabled = next.disabled = true;
            fetchLocationDay(locShiftDate(card.date, days)).then(function (j) {
                if (j && j.card) { ctx.day = j.card; adopt(j.card); paint(); }
            }).catch(function () {
                prev.disabled = false;
                next.disabled = card.date >= locToday();
                toast(daText('Could not load that day.', 'Kunne ikke hente den dag.'));
            });
        }
        prev.addEventListener('click', function () { go(-1); });
        next.addEventListener('click', function () { go(1); });
        head.appendChild(prev);
        head.appendChild(title);
        head.appendChild(next);
        side.appendChild(head);

        // Stats (data quality for phase 1): points, span, distance, cadence, gaps, accuracy, battery.
        var stats = document.createElement('div');
        stats.className = 'loc-stats';
        function stat(label, value) {
            if (value == null || value === '') return;
            var d = document.createElement('div');
            d.className = 'loc-stat';
            d.innerHTML = '<span class="loc-stat-v">' + progEsc(String(value)) + '</span>'
                + '<span class="loc-stat-l">' + progEsc(label) + '</span>';
            stats.appendChild(d);
        }
        if (st.points) {
            stat(daText('distance', 'distance'), st.distance_km + ' km');
            stat(daText('tracked', 'sporet'), st.first + ' – ' + st.last);
            stat(daText('points', 'punkter'), st.points);
            stat(daText('avg interval', 'gns. interval'), st.avg_interval_min != null ? st.avg_interval_min + ' min' : null);
            if (st.largest_gap && st.largest_gap.minutes) {
                stat(daText('largest gap ', 'største hul ') + st.largest_gap.from + '–' + st.largest_gap.to, st.largest_gap.minutes + ' min');
            }
            stat(daText('median accuracy', 'median nøjagtighed'), st.median_acc_m != null ? '±' + st.median_acc_m + ' m' : null);
            if (st.battery) stat(daText('battery', 'batteri'), st.battery.from + '% → ' + st.battery.to + '%');
        }
        side.appendChild(stats);

        // Time in the user's places (phase 2: a first, simple estimate from runs of points inside).
        if ((st.in_places || []).length) {
            var ip = document.createElement('div');
            ip.className = 'loc-inplaces';
            st.in_places.forEach(function (pl) {
                var row = document.createElement('div');
                row.className = 'loc-ip';
                var visits = (pl.visits || []).map(function (v) {
                    return v.from + '–' + (v.ongoing ? daText('now', 'nu') : v.to);
                }).join(', ');
                row.innerHTML = '<span class="loc-ip-dot" style="background:' + placeColor(pl.type) + '"></span>'
                    + '<span class="loc-ip-name">' + progEsc(pl.place) + '</span>'
                    + '<span class="loc-ip-time">' + progEsc(pl.minutes ? wchFmtMin(pl.minutes) : '—') + '</span>'
                    + '<span class="loc-ip-visits">' + progEsc(visits
                        + (pl.passes ? (visits ? ' · ' : '') + pl.passes + ' ' + daText(pl.passes === 1 ? 'pass-by' : 'pass-bys', 'forbikørsler') : '')) + '</span>';
                ip.appendChild(row);
            });
            side.appendChild(ip);
        }

        // Timeline (phase 3): stays and the trips between them, in order.
        if ((card.timeline || []).length) {
            var tl = document.createElement('ol');
            tl.className = 'loc-timeline';
            card.timeline.forEach(function (it) {
                var li = document.createElement('li');
                if (it.kind === 'stay') {
                    li.className = 'tl-stay' + (it.ongoing ? ' is-live' : '');
                    var name = it.place || daText('Unnamed place', 'Unavngivet sted');
                    li.innerHTML = '<span class="loc-ip-dot" style="background:' + (it.place ? placeColor(it.type) : '#94a3b8') + '"></span>'
                        + '<span class="tl-when">' + progEsc((it.prev_day ? '… ' : '') + it.from + '–' + (it.ongoing ? daText('now', 'nu') : it.to) + (it.next_day ? ' …' : '')) + '</span>'
                        + '<span class="tl-name' + (it.place ? '' : ' is-unnamed') + '">' + progEsc(name) + '</span>'
                        + '<span class="tl-dur">' + progEsc(wchFmtMin(it.minutes)) + '</span>';
                } else if (it.kind === 'gap') {
                    // The phone reported nothing here. Say so — never fill it in with a guess.
                    li.className = 'tl-gap' + (it.ongoing ? ' is-stopped' : '');
                    li.innerHTML = '<span class="tl-line is-dashed"></span>'
                        + '<span class="tl-when">' + progEsc((it.prev_day ? '… ' : '') + it.start_time + '–' + it.end_time + (it.next_day ? ' …' : '')) + '</span>'
                        + '<span class="tl-name">' + progEsc(it.ongoing
                            ? daText('No data — tracking stopped', 'Ingen data — sporing stoppet')
                            : daText('No data', 'Ingen data')) + '</span>'
                        + '<span class="tl-dur">' + progEsc(wchFmtMin(it.minutes)) + '</span>';
                } else {
                    li.className = 'tl-trip';
                    var mode = { walk: daText('walk', 'gang'), bike: daText('bike', 'cykel'), vehicle: daText('car/train', 'bil/tog'), unknown: '' }[it.mode] || '';
                    li.innerHTML = '<span class="tl-line"></span>'
                        + '<span class="tl-when">' + progEsc(it.start_time + '–' + it.end_time) + '</span>'
                        + '<span class="tl-name">' + progEsc([mode, it.km + ' km'].filter(Boolean).join(' · ')) + '</span>'
                        + '<span class="tl-dur">' + progEsc(wchFmtMin(it.minutes)) + '</span>';
                }
                tl.appendChild(li);
            });
            side.appendChild(tl);
        }


            if (!(card.points || []).length && !(card.timeline || []).length) {
                var empty = document.createElement('div');
                empty.className = 'plan-empty';
                empty.textContent = daText('No location points for this day.', 'Ingen positioner for denne dag.');
                side.appendChild(empty);
            }
        }

        function drawDay() {
            var c = ctx.day;
            if (!c) return;
            clearLayers();
            var pts = c.points || [];
            (c.places || []).forEach(function (pl) { drawPlace(L, dayLayer, pl, false); });
            (c.timeline || []).forEach(function (it) {
                if (it.kind !== 'stay') return;
                L.circleMarker([it.lat, it.lon], { radius: 9, weight: 2, color: '#fff',
                    fillColor: it.place ? placeColor(it.type) : '#94a3b8', fillOpacity: 0.95 })
                    .bindTooltip((it.place || daText('Unnamed place', 'Unavngivet sted')) + ' · ' + it.from + '–'
                        + (it.ongoing ? daText('now', 'nu') : it.to)).addTo(dayLayer);
            });
            var goodAcc = c.good_acc_m || 100;
            var accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#3b82f6';
            var good = pts.filter(function (p) { return p[3] == null || p[3] <= goodAcc; });
            var line = good.map(function (p) { return [p[0], p[1]]; });
            if (line.length > 1) L.polyline(line, { color: accent, weight: 4, opacity: 0.85 }).addTo(dayLayer);
            pts.forEach(function (p) {
                var isGood = p[3] == null || p[3] <= goodAcc;
                L.circleMarker([p[0], p[1]], {
                    radius: isGood ? 3 : 2, weight: 1, color: accent,
                    opacity: isGood ? 0.9 : 0.35, fillOpacity: isGood ? 0.6 : 0.15
                }).bindTooltip(p[2] + (p[3] != null ? ' · ±' + p[3] + ' m' : '') + (p[4] ? ' · ' + p[4] + ' km/h' : '')).addTo(dayLayer);
            });
            var first = pts[0], last = pts[pts.length - 1];
            if (first) {
                // Start drawn larger underneath, so a round trip (start ≈ end) still shows both.
                L.circleMarker([first[0], first[1]], { radius: 10, weight: 2, color: '#fff', fillColor: '#16a34a', fillOpacity: 1 })
                    .bindTooltip(daText('Start ', 'Start ') + first[2]).addTo(dayLayer);
                L.circleMarker([last[0], last[1]], { radius: 6, weight: 2, color: '#fff', fillColor: '#dc2626', fillOpacity: 1 })
                    .bindTooltip(daText('Last ', 'Seneste ') + last[2]).addTo(dayLayer);
            }
            var stayLL = (c.timeline || []).filter(function (it) { return it.kind === 'stay'; }).map(function (it) { return [it.lat, it.lon]; });
            var all = line.concat(stayLL);
            if (!all.length) all = pts.map(function (p) { return [p[0], p[1]]; });
            ctx.fit = function () {
                map.invalidateSize();
                if (all.length) map.fitBounds(L.latLngBounds(all), { padding: [24, 24], maxZoom: 16 });
                else if ((c.places || []).length) {
                    var b = placeBounds(L, c.places[0]);
                    c.places.slice(1).forEach(function (p) { b.extend(placeBounds(L, p)); });
                    map.fitBounds(b, { padding: [30, 30], maxZoom: 16 });
                } else map.setView([55.68, 12.57], 11);
            };
            ctx.fit();
        }

        // ---------- Places view ----------
        function buildPlaces() {
            card = ctx.places;
            places = card.places || [];
            showList();
        }

        // --- list view ---
        function showList() {
            draft = null;
            clearDraftLayer();
            side.innerHTML = '';
            var add = document.createElement('button');
            add.type = 'button';
            add.className = 'places-add';
            add.innerHTML = icon('plus', 'ic-lead') + progEsc(daText('Add place', 'Tilføj sted'));
            add.addEventListener('click', function () { edit(null); });
            side.appendChild(add);
            if (!places.length) {
                var e = document.createElement('div');
                e.className = 'plan-empty';
                e.textContent = daText('No places yet. Add one here, or tell me "mark where I am as Office".',
                    'Ingen steder endnu. Tilføj et her, eller skriv "gem stedet her som Kontor".');
                side.appendChild(e);
            }
            // Frequent unnamed places (phase 3): name one with a tap.
            if ((card.suggestions || []).length) {
                var sh = document.createElement('div');
                sh.className = 'places-sugg-head';
                sh.textContent = daText('Suggested — places you keep returning to', 'Forslag — steder du ofte kommer');
                side.appendChild(sh);
                var su = document.createElement('ul');
                su.className = 'places-list places-sugg';
                card.suggestions.forEach(function (sg, i) {
                    var li = document.createElement('li');
                    // A nearby POI (e.g. a supermarket) gives a best-effort name — shown as a
                    // hint here, and pre-filled (still editable) when you tap to name it.
                    var label = sg.suggested_name
                        ? sg.suggested_name
                        : daText('Suggestion ', 'Forslag ') + (i + 1);
                    li.innerHTML = '<span class="loc-ip-dot sugg-dot"></span>'
                        + '<span class="pl-name">' + progEsc(label) + '</span>'
                        + '<span class="pl-meta">' + progEsc(sg.days + ' ' + daText('days', 'dage') + ' · ~' + wchFmtMin(sg.avg_minutes)) + '</span>'
                        + '<span class="pl-sub">' + progEsc(sg.typical) + '</span>';
                    li.title = daText('Name this place', 'Navngiv stedet');
                    li.addEventListener('click', function () {
                        edit({ id: null, name: sg.suggested_name || '', type: 'other', shape: 'circle', lat: sg.lat, lon: sg.lon, radius_m: 100, polygon: [] });
                    });
                    su.appendChild(li);
                });
                side.appendChild(su);
            }
            var ul = document.createElement('ul');
            ul.className = 'places-list';
            places.forEach(function (pl) {
                var li = document.createElement('li');
                if (card.focus === pl.id) li.className = 'is-focus';
                li.innerHTML = '<span class="loc-ip-dot" style="background:' + placeColor(pl.type) + '"></span>'
                    + '<span class="pl-name">' + progEsc(pl.name) + '</span>'
                    + '<span class="pl-meta">' + progEsc(placeTypeLabel(pl.type) + ' · '
                        + (pl.shape === 'polygon' ? daText('polygon', 'polygon') : pl.radius_m + ' m')) + '</span>';
                li.addEventListener('click', function () { edit(pl); });
                ul.appendChild(li);
            });
            side.appendChild(ul);
            if (map) fitAll();
        }

        // --- editor (new place or existing) ---
        function edit(pl) {
            var here = card.here || null;
            var c = map && map._loaded ? map.getCenter() : null;
            var isNew = !pl || !pl.id;
            draft = pl ? JSON.parse(JSON.stringify(pl)) : {
                id: null, name: '', type: 'work', shape: 'circle',
                lat: here ? here[0] : (c ? c.lat : null), lon: here ? here[1] : (c ? c.lng : null),
                radius_m: 100, polygon: []
            };
            if (draft.shape === 'polygon' && !draft.polygon) draft.polygon = [];
            side.innerHTML = '';

            var f = document.createElement('div');
            f.className = 'places-form';
            f.innerHTML =
                '<div class="pf-row2"><label>' + progEsc(daText('Name', 'Navn')) + '<input type="text" class="pf-name" maxlength="64"></label>'
                + '<label>' + progEsc(daText('Type', 'Type')) + '<select class="pf-type"></select></label></div>'
                + '<div class="pf-shape" role="group"><button type="button" data-shape="circle">' + progEsc(daText('Circle', 'Cirkel'))
                + '</button><button type="button" data-shape="polygon">' + progEsc(daText('Polygon', 'Polygon')) + '</button></div>'
                + '<label class="pf-radius-row">' + progEsc(daText('Radius', 'Radius')) + ' <span class="pf-radius-v"></span>'
                + '<input type="range" class="pf-radius" step="5"></label>'
                + '<div class="pf-poly-row"><button type="button" class="pf-undo">' + progEsc(daText('Undo corner', 'Fortryd hjørne'))
                + '</button><button type="button" class="pf-clear">' + progEsc(daText('Clear', 'Ryd')) + '</button></div>'
                + '<div class="pf-hint"></div>'
                + '<div class="pf-actions"><button type="button" class="pf-save">' + progEsc(daText('Save', 'Gem'))
                + '</button><button type="button" class="pf-cancel">' + progEsc(daText('Cancel', 'Annuller')) + '</button>'
                + (!isNew ? '<button type="button" class="pf-delete">' + progEsc(daText('Delete', 'Slet')) + '</button>' : '') + '</div>';
            side.appendChild(f);

            var nameIn = f.querySelector('.pf-name'), typeSel = f.querySelector('.pf-type');
            var radius = f.querySelector('.pf-radius'), radiusV = f.querySelector('.pf-radius-v');
            hint = f.querySelector('.pf-hint');
            nameIn.value = draft.name;
            Object.keys(PLACE_TYPES).forEach(function (t) {
                var o = document.createElement('option');
                o.value = t; o.textContent = placeTypeLabel(t);
                if (t === draft.type) o.selected = true;
                typeSel.appendChild(o);
            });
            radius.min = card.min_radius_m || 25;
            // the slider covers 25–1000 m; a wider circle the assistant made (a stretch of motorway) keeps its radius and widens the slider to it
            radius.max = Math.min(card.max_radius_m || 2000, Math.max(1000, draft.radius_m || 0));
            radius.value = draft.radius_m || 100;
            radiusV.textContent = radius.value >= 1000 ? (radius.value / 1000).toFixed(1).replace(/\.0$/, '') + ' km' : radius.value + ' m';

            function syncShape() {
                f.querySelectorAll('.pf-shape button').forEach(function (b) {
                    b.classList.toggle('is-on', b.getAttribute('data-shape') === draft.shape);
                });
                f.querySelector('.pf-radius-row').hidden = draft.shape !== 'circle';
                f.querySelector('.pf-poly-row').hidden = draft.shape !== 'polygon';
                hint.textContent = draft.shape === 'circle'
                    ? daText('Tap the map to move the centre.', 'Tryk på kortet for at flytte midten.')
                    : daText('Tap the map to add corners (at least 3).', 'Tryk på kortet for at sætte hjørner (mindst 3).');
                drawDraft();
            }
            f.querySelectorAll('.pf-shape button').forEach(function (b) {
                b.addEventListener('click', function () {
                    draft.shape = b.getAttribute('data-shape');
                    if (draft.shape === 'polygon' && !draft.polygon) draft.polygon = [];
                    syncShape();
                });
            });
            nameIn.addEventListener('input', function () { draft.name = nameIn.value; });
            typeSel.addEventListener('change', function () { draft.type = typeSel.value; drawDraft(); });
            radius.addEventListener('input', function () {
                draft.radius_m = Number(radius.value);
                radiusV.textContent = radius.value >= 1000 ? (radius.value / 1000).toFixed(1).replace(/\.0$/, '') + ' km' : radius.value + ' m';
                drawDraft();
            });
            f.querySelector('.pf-undo').addEventListener('click', function () { draft.polygon.pop(); drawDraft(); });
            f.querySelector('.pf-clear').addEventListener('click', function () { draft.polygon = []; drawDraft(); });
            f.querySelector('.pf-cancel').addEventListener('click', showList);
            var del = f.querySelector('.pf-delete');
            if (del) del.addEventListener('click', function () {
                if (!confirm(daText('Delete "' + pl.name + '"?', 'Slet "' + pl.name + '"?'))) return;
                postPlaces({ action: 'delete', id: pl.id }, !!card.suggestions).then(function (j) { placesChanged(j.card); })
                    .catch(function (e) { toast(e.message); });
            });
            f.querySelector('.pf-save').addEventListener('click', function () {
                var body = { action: draft.id ? 'update' : 'create', id: draft.id || undefined,
                    name: (draft.name || '').trim(), type: draft.type };
                if (!body.name) { toast(daText('Give the place a name.', 'Giv stedet et navn.')); nameIn.focus(); return; }
                if (draft.shape === 'polygon') {
                    if (draft.polygon.length < 3) { toast(daText('A polygon needs at least 3 corners.', 'En polygon skal have mindst 3 hjørner.')); return; }
                    body.polygon = draft.polygon;
                } else {
                    if (draft.lat == null) { toast(daText('Tap the map to place it.', 'Tryk på kortet for at placere det.')); return; }
                    body.lat = draft.lat; body.lon = draft.lon; body.radius_m = draft.radius_m;
                }
                postPlaces(body, !!card.suggestions).then(function (j) { placesChanged(j.card); })
                    .catch(function (e) { toast(e.message); });
            });

            syncShape();
            nameIn.focus();
            if (map) {
                // No animation: the map must not drift under the user's first tap.
                if (draft.shape === 'polygon' && draft.polygon.length) map.fitBounds(L.latLngBounds(draft.polygon), { padding: [30, 30], maxZoom: 17, animate: false });
                else if (draft.lat != null) map.setView([draft.lat, draft.lon], Math.max(map.getZoom(), 16), { animate: false });
            }
        }


        function clearDraftLayer() { if (draftLayer) draftLayer.clearLayers(); }
        function drawDraft() {
            if (!map || !draft || ctx.view !== 'places') return;
            clearDraftLayer();
            Object.keys(placeLayers).forEach(function (id) {
                placeLayers[id].setStyle({ opacity: String(id) === String(draft.id) ? 0 : 0.35, fillOpacity: String(id) === String(draft.id) ? 0 : 0.06 });
            });
            var col = placeColor(draft.type);
            if (draft.shape === 'circle' && draft.lat != null) {
                L.circle([draft.lat, draft.lon], { radius: draft.radius_m, color: col, weight: 3, fillColor: col, fillOpacity: 0.2, dashArray: '6 4' }).addTo(draftLayer);
                L.circleMarker([draft.lat, draft.lon], { radius: 5, color: '#fff', weight: 2, fillColor: col, fillOpacity: 1 }).addTo(draftLayer);
            } else if (draft.shape === 'polygon' && draft.polygon.length) {
                (draft.polygon.length >= 3 ? L.polygon(draft.polygon, { color: col, weight: 3, fillColor: col, fillOpacity: 0.2, dashArray: '6 4' })
                    : L.polyline(draft.polygon, { color: col, weight: 3, dashArray: '6 4' })).addTo(draftLayer);
                draft.polygon.forEach(function (v) { L.circleMarker(v, { radius: 5, color: '#fff', weight: 2, fillColor: col, fillOpacity: 1 }).addTo(draftLayer); });
            }
        }

        function fitAll() {
            Object.keys(placeLayers).forEach(function (id) { placeLayers[id].setStyle({ opacity: 0.9, fillOpacity: card.focus === Number(id) ? 0.22 : 0.12 }); });
            map.invalidateSize();
            var focusPl = places.filter(function (p) { return p.id === card.focus; })[0];
            if (focusPl) map.fitBounds(placeBounds(L, focusPl), { padding: [40, 40], maxZoom: 17 });
            else if (places.length) {
                var all = placeBounds(L, places[0]);
                places.slice(1).forEach(function (p) { all.extend(placeBounds(L, p)); });
                map.fitBounds(all, { padding: [30, 30], maxZoom: 16 });
            } else if (card.here) map.setView(card.here, 15);
            else map.setView([55.68, 12.57], 11);
        }

        function drawPlaces() {
            if (!ctx.places) return;
            card = ctx.places;
            places = card.places || [];
            clearLayers();
            places.forEach(function (pl) {
                var layer = drawPlace(L, placeLayer, pl, card.focus === pl.id);
                // Overlapping places (a site inside a bigger area): whichever layer receives the click, open the smallest place under the point.
                layer.on('click', function (ev) { if (!draft) { L.DomEvent.stopPropagation(ev); edit(smallestPlaceAt(L, map, places, ev.latlng) || pl); } });
                placeLayers[pl.id] = layer;
            });
            (card.suggestions || []).forEach(function (sg, i) {
                var label = sg.suggested_name || (daText('Suggestion ', 'Forslag ') + (i + 1));
                L.circle([sg.lat, sg.lon], { radius: 60, color: '#94a3b8', weight: 2, dashArray: '4 4', fillOpacity: 0.08 })
                    .bindTooltip(label).addTo(placeLayer)
                    .on('click', function (ev) { if (!draft) { L.DomEvent.stopPropagation(ev); edit({ id: null, name: sg.suggested_name || '', type: 'other', shape: 'circle', lat: sg.lat, lon: sg.lon, radius_m: 100, polygon: [] }); } });
            });
            if (card.here) {
                L.circleMarker(card.here, { radius: 6, color: '#fff', weight: 2, fillColor: '#0ea5e9', fillOpacity: 1 })
                    .bindTooltip(daText('Your latest position', 'Din seneste position')).addTo(placeLayer);
            }
            ctx.fit = fitAll;
            fitAll();
            if (draft) drawDraft();
        }

        show(ctx.view);
    }

    // ---- Places (location tracking phase 2): the user's own named places on a map ------------
    var PLACE_TYPES = {
        work:     ['Work', 'Arbejde', '#2563eb'],
        business: ['Business', 'Erhverv', '#ea580c'],
        commute:  ['Commute', 'Pendling', '#7c3aed'],
        home:     ['Home', 'Hjem', '#16a34a'],
        private:  ['Private', 'Privat', '#db2777'],
        other:    ['Other', 'Andet', '#64748b'],
        region:   ['Region', 'Område', '#0891b2']   // an area for routines ("east of Roskilde"): never a destination in the timeline or mileage
    };
    function placeColor(type) { return (PLACE_TYPES[type] || PLACE_TYPES.other)[2]; }
    function placeTypeLabel(type) { var t = PLACE_TYPES[type] || PLACE_TYPES.other; return daText(t[0], t[1]); }

    // Draws one place (circle or polygon) on a Leaflet map; returns the layer.
    function drawPlace(L, map, pl, focused) {
        var style = { color: placeColor(pl.type), weight: focused ? 3 : 2, opacity: 0.9,
            fillColor: placeColor(pl.type), fillOpacity: focused ? 0.22 : 0.12 };
        if (pl.type === 'region') { style.dashArray = '6 6'; style.fillOpacity = focused ? 0.12 : 0.05; }   // an area, not a spot: dashed and faint
        var layer = pl.shape === 'polygon' && (pl.polygon || []).length >= 3
            ? L.polygon(pl.polygon, style)
            : L.circle([pl.lat, pl.lon], Object.assign({ radius: pl.radius_m || 100 }, style));
        layer.bindTooltip(pl.name, { direction: 'center', className: 'place-label', permanent: false });
        return layer.addTo(map);
    }

    // The smallest saved place (by area) that contains the point, or null.
    function smallestPlaceAt(L, map, places, ll) {
        var best = null, bestArea = Infinity, k = Math.cos(ll.lat * Math.PI / 180);
        places.forEach(function (pl) {
            var area;
            if (pl.shape === 'polygon' && (pl.polygon || []).length >= 3) {
                var v = pl.polygon, inside = false, sum = 0;
                for (var i = 0, j = v.length - 1; i < v.length; j = i++) {
                    var yi = v[i][0], xi = v[i][1], yj = v[j][0], xj = v[j][1];
                    if ((yi > ll.lat) !== (yj > ll.lat) && ll.lng < (xj - xi) * (ll.lat - yi) / (yj - yi) + xi) inside = !inside;
                    sum += (xj * k) * yi - (xi * k) * yj;
                }
                if (!inside) return;
                area = Math.abs(sum) / 2 * 111320 * 111320;
            } else {
                var r = pl.radius_m || 100;
                if (map.distance(ll, [pl.lat, pl.lon]) > r) return;
                area = Math.PI * r * r;
            }
            if (area < bestArea) { best = pl; bestArea = area; }
        });
        return best;
    }

    // Bounds from the place's own data (a Leaflet circle can't measure itself before the map has a view).
    function placeBounds(L, pl) {
        if (pl.shape === 'polygon' && (pl.polygon || []).length >= 3) return L.latLngBounds(pl.polygon);
        return L.latLng(pl.lat, pl.lon).toBounds((pl.radius_m || 100) * 2);
    }

    function postPlaces(body, withSuggestions) {
        if (withSuggestions) body.suggest = true;
        return fetch('/api/places.php', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'error'); return j; }); });
    }


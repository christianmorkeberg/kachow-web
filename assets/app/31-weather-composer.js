    // Pick a weather glyph + animation class from cloud cover, rain, and day/night.
    // Returns { glyph, anim } where anim drives a small CSS animation.
    function wxSymbol(cloudPct, precipMm, isNight) {
        var p = (precipMm == null) ? 0 : precipMm;
        // icon = Lucide name; tone colours it (flat icons instead of emoji).
        if (p >= 2)   return { icon: 'cloud-rain', tone: 'rain', anim: 'rain' };
        if (p >= 0.2) return { icon: isNight ? 'cloud-drizzle' : 'cloud-sun-rain', tone: 'rain', anim: 'rain' };
        if (cloudPct == null) return isNight ? { icon: 'moon', tone: 'night', anim: 'glow' } : { icon: 'sun', tone: 'sun', anim: 'spin' };
        if (cloudPct >= 85) return { icon: 'cloud', tone: 'cloud', anim: 'drift' };
        if (cloudPct >= 45) return isNight ? { icon: 'cloud-moon', tone: 'night', anim: 'drift' } : { icon: 'cloud-sun', tone: 'sun', anim: 'drift' };
        return isNight ? { icon: 'moon', tone: 'night', anim: 'glow' } : { icon: 'sun', tone: 'sun', anim: 'spin' };
    }

    function wxSymbolEl(cloudPct, precipMm, isNight, cls) {
        var s = wxSymbol(cloudPct, precipMm, isNight);
        var el = document.createElement('span');
        el.className = (cls || 'wx-sym') + ' wx-' + s.anim + ' wx-tone-' + s.tone;
        el.innerHTML = icon(s.icon);
        el.setAttribute('aria-hidden', 'true');
        return el;
    }

    function hourOf(str) {
        // "2026-07-10 15:00" or "15:00" -> 15
        var m = String(str).match(/(\d{1,2}):\d{2}\s*$/);
        return m ? parseInt(m[1], 10) : 12;
    }
    function isNightHour(h) { return h < 6 || h >= 21; }
    function fmtTemp(t) { return (t == null) ? '–' : Math.round(t) + '°'; }

    // Weather card: an optional "now" hero, an optional hourly strip, and daily rows.
    function renderWeather(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card weather-card';

        if (card.title) {
            var h = document.createElement('div');
            h.className = 'plan-card-title';
            h.textContent = card.title;
            wrap.appendChild(h);
        }

        // Current conditions hero.
        if (card.current) {
            var c = card.current;
            var night = isNightHour(new Date().getHours());
            var hero = document.createElement('div');
            hero.className = 'wx-now';
            hero.appendChild(wxSymbolEl(null, c.precip_mm, night, 'wx-now-sym'));

            var main = document.createElement('div');
            main.className = 'wx-now-main';
            var temp = document.createElement('div');
            temp.className = 'wx-now-temp';
            temp.textContent = fmtTemp(c.temp_c);
            main.appendChild(temp);

            var bits = [];
            if (c.wind_ms != null) bits.push(icon('wind', 'ic-lead') + Math.round(c.wind_ms) + ' m/s' + (c.wind_from ? ' ' + progEsc(c.wind_from) : ''));
            if (c.humidity_pct != null) bits.push(icon('droplets', 'ic-lead') + Math.round(c.humidity_pct) + '%');
            if (c.precip_mm != null && c.precip_mm > 0) bits.push(icon('cloud-rain', 'ic-lead') + progEsc(c.precip_mm) + ' mm');
            if (bits.length) {
                var stats = document.createElement('div');
                stats.className = 'wx-now-stats';
                stats.innerHTML = bits.map(function (b) { return '<span class="wx-stat">' + b + '</span>'; }).join('');
                main.appendChild(stats);
            }
            hero.appendChild(main);
            wrap.appendChild(hero);
        }

        // Hourly strip (forecast).
        var hourly = card.hourly || [];
        if (hourly.length) {
            var strip = document.createElement('div');
            strip.className = 'wx-hourly';
            hourly.forEach(function (hr) {
                var hh = hourOf(hr.time);
                var cell = document.createElement('div');
                cell.className = 'wx-hour';
                var t = document.createElement('div');
                t.className = 'wx-hour-time';
                t.textContent = (hh < 10 ? '0' + hh : hh) + ':00';
                cell.appendChild(t);
                cell.appendChild(wxSymbolEl(hr.cloud_pct, hr.precip_mm, isNightHour(hh)));
                var tp = document.createElement('div');
                tp.className = 'wx-hour-temp';
                tp.textContent = fmtTemp(hr.temp_c);
                cell.appendChild(tp);
                if (hr.precip_mm != null && hr.precip_mm >= 0.1) {
                    var pr = document.createElement('div');
                    pr.className = 'wx-hour-precip';
                    pr.textContent = hr.precip_mm + 'mm';
                    cell.appendChild(pr);
                }
                strip.appendChild(cell);
            });
            wrap.appendChild(strip);
        }

        // Daily rows (forecast).
        var days = card.days || [];
        if (days.length) {
            var list = document.createElement('div');
            list.className = 'wx-days';
            days.forEach(function (d) {
                var row = document.createElement('div');
                row.className = 'wx-day';

                var name = document.createElement('span');
                name.className = 'wx-day-name';
                name.textContent = (d.weekday || '').slice(0, 3);
                row.appendChild(name);

                row.appendChild(wxSymbolEl(d.cloud_avg_pct, d.precip_mm, false));

                var range = document.createElement('span');
                range.className = 'wx-day-temp';
                range.textContent = fmtTemp(d.temp_min_c) + ' / ' + fmtTemp(d.temp_max_c);
                row.appendChild(range);

                var extra = document.createElement('span');
                extra.className = 'wx-day-extra';
                var ex = [];
                if (d.precip_mm != null && d.precip_mm > 0) ex.push(icon('cloud-rain', 'ic-lead') + progEsc(d.precip_mm) + ' mm');
                if (d.wind_max_ms != null) ex.push(icon('wind', 'ic-lead') + Math.round(d.wind_max_ms));
                extra.innerHTML = ex.map(function (b) { return '<span class="wx-stat">' + b + '</span>'; }).join('');
                row.appendChild(extra);

                list.appendChild(row);
            });
            wrap.appendChild(list);
        }

        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

    function toggleCardItem(cb, itemId, endpoint, doneKey) {
        const want = cb.checked;
        const li = cb.closest('li');
        cb.disabled = true;
        const body = { item_id: itemId };
        body[doneKey] = want;
        fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(body),
        })
            .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
            .then(function (data) {
                cb.disabled = false;
                if (li) li.classList.toggle('done', want);
                if (want && data && data.also_logged && li) {
                    const tag = document.createElement('span');
                    tag.className = 'plan-logged';
                    tag.textContent = 'logged ✓';
                    li.appendChild(tag);
                    setTimeout(function () { tag.remove(); }, 2500);
                }
            })
            .catch(function () {
                cb.disabled = false;
                cb.checked = !want; // revert on failure
            });
    }

    // The composer box grows with what is typed. Measured on a hidden twin, never by collapsing the real box: collapsing it to 'auto' for a moment changed the layout of
    // everything above it on every keystroke (iOS then nudged the page and put it back = a one-frame jump, worst with a tall card open).
    var autogrowMirror = null;
    function autogrow() {
        if (!autogrowMirror) {
            autogrowMirror = document.createElement('textarea');
            autogrowMirror.setAttribute('aria-hidden', 'true');
            autogrowMirror.tabIndex = -1;
            autogrowMirror.readOnly = true;
            autogrowMirror.style.cssText = 'position:fixed;left:-9999px;top:0;visibility:hidden;pointer-events:none;height:auto;min-height:0;max-height:none;overflow:hidden;resize:none;';
            document.body.appendChild(autogrowMirror);
        }
        var cs = getComputedStyle(input), m = autogrowMirror;
        ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'textTransform', 'wordSpacing', 'textIndent',
         'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
         'boxSizing', 'whiteSpace', 'overflowWrap', 'wordBreak', 'tabSize'].forEach(function (k) { m.style[k] = cs[k]; });
        m.style.width = cs.width;
        m.rows = 1;
        m.value = input.value || '';
        // scrollHeight is the content + padding; the box also has a border, so add it (otherwise an empty box is 2 px too short and shows a scrollbar)
        var border = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
        var want = m.scrollHeight + (cs.boxSizing === 'border-box' ? border : 0);
        var h = Math.min(want, 140) + 'px', ov = want > 140 ? 'auto' : 'hidden';
        if (input.style.height !== h) input.style.height = h;
        if (input.style.overflowY !== ov) input.style.overflowY = ov;
    }

    // Does this message plausibly need the device's location? (weather, "near me")
    function needsLocation(text) {
        var s = String(text || '');
        return looksLikeWeather(s) || /\bnear(by| me| here)?\b|closest|nearest|around here|where i am|i'?m (at|home|here)|i am (at|home|here)|næmeste|nærmeste|i nærheden|tæt på|jeg er (hjemme|her|på|ved)|hvor jeg er|stedet her/i.test(s);
    }

    // Resolve the device location on demand (cached for the session). Resolves to
    // null if unavailable/denied — the assistant then falls back to named places.
    var LOCATION_ENABLED = false;   // the app never asks the browser for the device location (weather is off; places come from the location tracker)
    function getLocation() {
        // Short-lived cache: "I'm at home now" must not reuse a fix from across town.
        if (deviceLocation && Date.now() - deviceLocation.at < 120000) return Promise.resolve(deviceLocation);
        if (!LOCATION_ENABLED || !('geolocation' in navigator)) return Promise.resolve(null);
        return new Promise(function (resolve) {
            navigator.geolocation.getCurrentPosition(
                function (pos) {
                    deviceLocation = { lat: pos.coords.latitude, lon: pos.coords.longitude, acc: Math.round(pos.coords.accuracy), at: Date.now() };
                    resolve(deviceLocation);
                },
                function () { resolve(null); },
                { enableHighAccuracy: true, timeout: 8000, maximumAge: 120000 }
            );
        });
    }

    // Flip the Send button into a red "Stop" that aborts the in-flight request,
    // or back to normal Send when idle.
    var ICON_SEND = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 20V6M6 12l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    var ICON_STOP = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/></svg>';
    function setSendStopMode(on) {
        if (on) {
            sendBtn.innerHTML = ICON_STOP;
            sendBtn.classList.add('stopping');
            sendBtn.setAttribute('aria-label', 'Stop');
            sendBtn.title = 'Stop the assistant';
        } else {
            sendBtn.innerHTML = ICON_SEND;
            sendBtn.classList.remove('stopping');
            sendBtn.setAttribute('aria-label', 'Send');
            sendBtn.title = 'Send';
        }
    }


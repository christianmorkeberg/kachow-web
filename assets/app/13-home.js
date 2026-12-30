    function homeCacheRead() {
        try { var j = JSON.parse(localStorage.getItem(HOME_CACHE_KEY) || 'null'); return j && typeof j === 'object' ? j : null; } catch (e) { return null; }
    }
    function homeCacheWrite(part, value) {
        try { var c = homeCacheRead() || {}; c[part] = value; localStorage.setItem(HOME_CACHE_KEY, JSON.stringify(c)); } catch (e) { /* storage blocked: no cache */ }
    }
    var HOME_LOADER_TEXT = {
        lights: [['Waking up the lamps…', 'Vækker lamperne…'], ['Asking the lights nicely…', 'Spørger lysene pænt…'], ['Counting bulbs…', 'Tæller pærer…'], ['Finding the switch in the dark…', 'Leder efter kontakten i mørket…']],
        thermo: [['Warming up the radiators…', 'Varmer radiatorerne op…'], ['The valves are sleepy — one moment…', 'Ventilerne sover — et øjeblik…'], ['Checking the temperature…', 'Tjekker temperaturen…'], ['Asking the thermostats…', 'Spørger termostaterne…']]
    };
    var HOME_BULB_SVG = '<svg class="hl-svg hl-bulb" viewBox="0 0 64 64" aria-hidden="true"><circle class="hl-glow" cx="32" cy="26" r="24"/>'
        + '<g class="hl-rays"><path d="M32 1v4M10 10l3 3M54 10l-3 3M3 28h4M57 28h4"/></g>'
        + '<path class="hl-glass" d="M32 6c-9.4 0-17 7.4-17 16.6 0 6 3 10.2 6.4 13.4 1.8 1.7 2.6 3.2 2.6 5.5V46h16v-2.5c0-2.3.8-3.8 2.6-5.5C46 32.8 49 28.6 49 22.6 49 13.4 41.4 6 32 6z"/>'
        + '<path class="hl-fil" d="M26 25l3 8 3-8 3 8 3-8"/><path class="hl-base" d="M25 49h14M27 54h10M29 59h6"/></svg>';
    var HOME_THERMO_SVG = '<svg class="hl-svg hl-thermo" viewBox="0 0 64 64" aria-hidden="true">'
        + '<g class="hl-heat"><path d="M46 14c-2 2 2 4 0 6M52 10c-2 2 2 4 0 6M52 24c-2 2 2 4 0 6"/></g>'
        + '<rect class="hl-tube" x="25" y="5" width="14" height="40" rx="7"/><circle class="hl-tbulb" cx="32" cy="49" r="11"/>'
        + '<rect class="hl-merc" x="29.5" y="9" width="5" height="40" rx="2.5"/><path class="hl-ticks" d="M42 14h4M42 22h4M42 30h4"/></svg>';
    function homeLoader(kind) {
        var box = document.createElement('div');
        box.className = 'home-loader home-loader-' + kind;
        box.innerHTML = kind === 'lights' ? HOME_BULB_SVG : HOME_THERMO_SVG;
        var tx = document.createElement('span');
        tx.className = 'home-loader-text';
        var list = HOME_LOADER_TEXT[kind], n = Math.floor(Math.random() * list.length);
        function show() { tx.textContent = daText(list[n][0], list[n][1]); }
        show();
        box.appendChild(tx);
        var iv = setInterval(function () {
            if (!box.isConnected) { clearInterval(iv); return; }
            n = (n + 1) % list.length;
            tx.classList.add('is-swap');
            setTimeout(function () { show(); tx.classList.remove('is-swap'); }, 220);
        }, 2600);

        return box;
    }

    var HOME_QUICK_COLORS = ['#ff3b30', '#ff9500', '#ffd60a', '#34c759', '#00c7be', '#0a84ff', '#7d5cff', '#ff5aa5'];

    function hexToHsv(hex) {
        var r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
        var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0;
        if (d > 0) {
            if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
            h *= 60; if (h < 0) h += 360;
        }
        return { h: h, s: mx === 0 ? 0 : d / mx, v: mx };
    }
    function hsvToHex(h, s, v) {
        var c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c, r = 0, g = 0, b = 0;
        if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; }
        else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
        function t(n) { return ('0' + Math.round((n + m) * 255).toString(16)).slice(-2); }
        return '#' + t(r) + t(g) + t(b);
    }

    function homePlanView() { try { return localStorage.getItem('kachow-home-view') === 'list' ? 'list' : 'plan'; } catch (e) { return 'plan'; } }   // the plan, unless the list was chosen (no plan set up: the list shows anyway)
    function renderHome(card) {
        clearEmptyHint();
        var wrap = document.createElement('div');
        wrap.className = 'plan-card home-card';
        var head = document.createElement('div');
        head.className = 'home-head';
        var title = document.createElement('div');
        title.className = 'home-title';
        title.textContent = daText('Home', 'Hjem');
        var sync = document.createElement('span');
        sync.className = 'home-sync';
        head.appendChild(title);
        head.appendChild(sync);
        var viewSeg = document.createElement('div');
        viewSeg.className = 'prog-seg home-view';
        viewSeg.hidden = true;
        head.appendChild(viewSeg);
        // "All lights off": every lamp of every room (and the ones without a room) is switched off one by one — NOT through the room groups, which also switch the
        // smart plugs in a room. Plugs and thermostats are left alone.
        var allOff = document.createElement('button');
        allOff.type = 'button';
        allOff.className = 'sched-btn home-alloff';
        allOff.textContent = daText('All lights off', 'Sluk alt lys');
        head.appendChild(allOff);
        wrap.appendChild(head);
        var body = document.createElement('div');
        body.className = 'home-body';
        wrap.appendChild(body);

        var st = { lights: null, lightsErr: null, thermos: null, thermoErr: null, panel: null, panelShown: null, known: null,
            fresh: { lights: false, thermos: false }, dragging: 0, pending: false,
            plan: null, canEdit: false, view: homePlanView(), sel: null, setup: false };
        // Last-known state is kept in this browser and shown at once, then replaced in place by the fresh answer — the card opens complete
        // and nothing jumps when the (slower) thermostats arrive.
        var cached = homeCacheRead();
        if (cached && cached.lights && cached.lights.rooms) { st.lights = { rooms: cached.lights.rooms, other: cached.lights.other || [] }; st.known = cached.lights.known || null; }
        if (cached && cached.thermos) st.thermos = cached.thermos;
        var timers = {}, last = {};

        function post(payload) {
            return fetch('/api/home.php', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(payload)
            }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok && j && j.ok, j: j || {} }; }); });
        }
        // send one control; on failure say why and re-read what the bridge really has
        function send(payload, after) {
            post(payload).then(function (r) {
                if (r.ok) { if (after) after(r.j); return; }
                toast(r.j.error || daText('Could not do that.', 'Kunne ikke det.'));
                loadLights();
            }).catch(function () { toast(daText('Network error.', 'Netværksfejl.')); loadLights(); });
        }
        // A room's brightness slider: sets the room's dimmable lamps one by one. The room (group) call would switch every device in it on as well, smart plugs included.
        function roomBrightness(room, v) {
            room.on = true;
            var dim = (room.lights || []).filter(function (l) { return l.dim; });
            if (!dim.length) { send({ action: 'group', id: room.group_id, brightness: v, on: true }, loadLights); return; }
            var left = dim.length;
            dim.forEach(function (l) {
                send({ action: 'light', id: l.id, brightness: v, on: true }, function () { if (--left === 0) loadLights(); });
            });
        }
        function later(key, fn, ms) { clearTimeout(timers[key]); timers[key] = setTimeout(fn, ms || 400); }
        // at most one send per `ms` while a slider / wheel is dragged, and always the final value
        function throttled(key, fn, ms) {
            var now = Date.now();
            clearTimeout(timers[key]);
            if (!last[key] || now - last[key] >= ms) { last[key] = now; fn(); return; }
            timers[key] = setTimeout(function () { last[key] = Date.now(); fn(); }, ms - (now - last[key]));
        }
        function el(tag, cls, text) {
            var e = document.createElement(tag);
            if (cls) e.className = cls;
            if (text != null) e.textContent = text;
            return e;
        }
        function ic(name) { var s = el('span', 'home-ic'); s.innerHTML = icon(name, ''); return s; }
        function sw(on, onChange, label) {
            var l = el('label', 'sched-switch');
            var cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = !!on;
            cb.setAttribute('role', 'switch');
            cb.setAttribute('aria-label', label);
            l.appendChild(cb);
            l.appendChild(el('span', 'sched-track'));
            cb.addEventListener('change', function () { onChange(cb.checked); });

            return l;
        }
        function range(min, max, value, cls, onInput, onChange) {
            var r = document.createElement('input');
            r.type = 'range';
            r.min = String(min); r.max = String(max);
            r.value = String(value);
            r.className = 'home-range ' + (cls || '');
            function fill() { r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min) * 100) + '%'); }   // the filled part of the track
            fill();
            r.addEventListener('input', function () { fill(); if (onInput) onInput(parseInt(r.value, 10)); });
            r.addEventListener('change', function () { onChange(parseInt(r.value, 10)); });

            return r;
        }

        // ---- a light's tile and its panel ----
        function paintLight(l) {
            var t = l._tile;
            if (!t) return;
            t.classList.toggle('is-on', !!l.on);
            if (l.on && l.hex) { t.style.setProperty('--glow', l.hex); } else t.style.removeProperty('--glow');
            var sub = t.querySelector('.home-tile-sub');
            if (sub) sub.textContent = l.on ? (l.brightness != null ? l.brightness + '%' : daText('On', 'Tændt')) : daText('Off', 'Slukket');
            var bar = t.querySelector('.home-bar');
            if (bar) bar.style.width = (l.on && l.brightness != null ? l.brightness : 0) + '%';
        }

        function wheelPanel(l) {
            var box = el('div', 'home-wheel-box');
            var S = 168;
            var wheelWrap = el('div', 'home-wheel');
            var cv = document.createElement('canvas');
            cv.width = S; cv.height = S;
            var ctx = cv.getContext('2d');
            var img = ctx.createImageData(S, S), R = S / 2;
            for (var y = 0; y < S; y++) {
                for (var x = 0; x < S; x++) {
                    var dx = x + 0.5 - R, dy = y + 0.5 - R, rr = Math.sqrt(dx * dx + dy * dy), i = (y * S + x) * 4;
                    if (rr > R) { img.data[i + 3] = 0; continue; }
                    var hex = hsvToHex((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, Math.min(1, rr / R), 1);
                    img.data[i] = parseInt(hex.slice(1, 3), 16); img.data[i + 1] = parseInt(hex.slice(3, 5), 16); img.data[i + 2] = parseInt(hex.slice(5, 7), 16); img.data[i + 3] = 255;
                }
            }
            ctx.putImageData(img, 0, 0);
            var dot = el('span', 'home-wheel-dot');
            wheelWrap.appendChild(cv);
            wheelWrap.appendChild(dot);
            function place(h, sat) {
                var a = h * Math.PI / 180;
                dot.style.left = (R + Math.cos(a) * sat * R) + 'px';
                dot.style.top = (R + Math.sin(a) * sat * R) + 'px';
                dot.style.setProperty('--dot', hsvToHex(h, sat, 1));   // the dot is filled with the colour it picks
            }
            var cur = l.hex && /^#[0-9a-f]{6}$/i.test(l.hex) ? hexToHsv(l.hex) : { h: 0, s: 0 };
            place(cur.h, cur.s);
            function pick(e, final) {
                var rect = cv.getBoundingClientRect();
                var dx = (e.clientX - rect.left) * (S / rect.width) - R, dy = (e.clientY - rect.top) * (S / rect.height) - R;
                var rr = Math.min(R, Math.sqrt(dx * dx + dy * dy));
                var h = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, sat = rr / R;
                place(h, sat);
                var hex = hsvToHex(h, sat, 1);
                l.hex = hex; l.on = true; paintLight(l);
                throttled('c' + l.id, function () { send({ action: 'light', id: l.id, color: hex }); }, 350);
                if (final) later('cf' + l.id, function () { send({ action: 'light', id: l.id, color: hex }); }, 0);
            }
            var drag = false;
            cv.addEventListener('pointerdown', function (e) { drag = true; cv.setPointerCapture(e.pointerId); pick(e, false); });
            cv.addEventListener('pointermove', function (e) { if (drag) pick(e, false); });
            cv.addEventListener('pointerup', function (e) { if (drag) { drag = false; pick(e, true); } });
            box.appendChild(wheelWrap);

            var side = el('div', 'home-wheel-side');
            var quick = el('div', 'home-quick');
            HOME_QUICK_COLORS.forEach(function (c) {
                var q = el('button', 'home-quick-dot');
                q.type = 'button';
                q.style.background = c;
                q.setAttribute('aria-label', c);
                q.addEventListener('click', function () {
                    var hv = hexToHsv(c); place(hv.h, hv.s);
                    l.hex = c; l.on = true; paintLight(l);
                    send({ action: 'light', id: l.id, color: c });
                });
                quick.appendChild(q);
            });
            side.appendChild(quick);
            box.appendChild(side);

            return { box: box, side: side };
        }

        function lightPanel(l) {
            var p = el('div', 'home-panel');
            var top = el('div', 'home-panel-top');
            top.appendChild(el('b', null, l.name));
            var close = el('button', 'home-x', '×');
            close.type = 'button';
            close.setAttribute('aria-label', daText('Close', 'Luk'));
            close.addEventListener('click', function () { closePanel(); });
            top.appendChild(close);
            p.appendChild(top);
            var bits = el('div', 'home-panel-bits');
            if (l.dim) {
                var bl = el('label', 'home-panel-row');
                bl.appendChild(el('span', null, daText('Brightness', 'Lysstyrke')));
                bl.appendChild(range(1, 100, l.brightness == null ? 100 : Math.max(1, l.brightness), 'home-bri',
                    function (v) { l.brightness = v; l.on = true; paintLight(l); throttled('b' + l.id, function () { send({ action: 'light', id: l.id, brightness: v, on: true }); }, 350); },
                    function (v) { l.brightness = v; l.on = true; paintLight(l); send({ action: 'light', id: l.id, brightness: v, on: true }); }));
                bits.appendChild(bl);
            }
            if (l.ct) {
                var wl = el('label', 'home-panel-row');
                wl.appendChild(el('span', null, daText('White', 'Hvid')));
                wl.appendChild(range(153, 500, 366, 'home-white-strip',
                    function (v) { throttled('w' + l.id, function () { send({ action: 'light', id: l.id, mirek: v }); }, 350); },
                    function (v) { l.on = true; paintLight(l); send({ action: 'light', id: l.id, mirek: v }, loadLights); }));
                bits.appendChild(wl);
            }
            if (l.color) {
                var w = wheelPanel(l);
                p.appendChild(w.box);
                w.side.appendChild(bits);
            } else p.appendChild(bits);
            return p;
        }

        function lightTile(l) {
            var t = el('div', 'home-tile home-tile-light');
            l._tile = t;
            var topRow = el('div', 'home-tile-top');
            topRow.appendChild(ic('lightbulb'));
            if (l.dim || l.color || l.ct) {
                var more = el('button', 'home-more');
                more.type = 'button';
                more.innerHTML = icon('sliders-horizontal', '');
                more.setAttribute('aria-label', daText('Brightness and colour', 'Lysstyrke og farve'));
                more.addEventListener('click', function (e) { e.stopPropagation(); if (st.panel === l.id) closePanel(); else { st.panel = l.id; draw(); } });
                topRow.appendChild(more);
            }
            t.appendChild(topRow);
            t.appendChild(el('div', 'home-tile-name', l.name));
            t.appendChild(el('div', 'home-tile-sub'));
            t.appendChild(el('div', 'home-bar'));
            t.setAttribute('role', 'button');
            t.tabIndex = 0;
            function toggle() { l.on = !l.on; paintLight(l); send({ action: 'light', id: l.id, on: l.on }); }
            // tap = on/off; press and hold = this lamp's settings (brightness, colour), same as the slider button
            var holdT = null, held = false, hx = 0, hy = 0;
            function openSettings() { st.panel = st.panel === l.id ? null : l.id; st.panelShown = null; draw(); }
            t.addEventListener('pointerdown', function (e) {
                if (e.button > 0) return;
                held = false; hx = e.clientX; hy = e.clientY;
                clearTimeout(holdT);
                holdT = setTimeout(function () { held = true; if (navigator.vibrate) { try { navigator.vibrate(12); } catch (x) { /* unsupported */ } } openSettings(); }, 450);
            });
            ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { t.addEventListener(ev, function () { clearTimeout(holdT); }); });
            t.addEventListener('pointermove', function (e) { if (holdT && (Math.abs(e.clientX - hx) > 8 || Math.abs(e.clientY - hy) > 8)) clearTimeout(holdT); });
            t.addEventListener('contextmenu', function (e) { e.preventDefault(); });
            t.addEventListener('click', function (e) { if (held) { held = false; e.preventDefault(); return; } toggle(); });
            t.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
            if (st.panel === l.id) t.classList.add('is-selected');
            paintLight(l);

            return t;
        }

        // ---- a thermostat's tile ----
        function thermoTile(t) {
            var box = el('div', 'home-tile home-tile-heat');
            box.appendChild(el('div', 'home-tile-top')).appendChild(ic('thermometer'));
            box.appendChild(el('div', 'home-tile-name', t.name));
            if (t.placeholder) {                       // the valve has not answered yet: same-size tile, so nothing moves when it does
                box.classList.add('is-placeholder');
                box.appendChild(el('div', 'home-big home-skel', '··'));
                box.appendChild(el('div', 'home-skel-bar'));

                return box;
            }
            if (t.error) {
                box.appendChild(el('div', 'home-tile-sub', daText('No answer', 'Intet svar')));

                return box;
            }
            box.appendChild(el('div', 'home-big', (t.current_c != null ? Number(t.current_c).toFixed(1) : '–') + '°'));
            var ctl = el('div', 'home-thermo-ctl');
            var minus = el('button', 'home-step', '−');
            var plus = el('button', 'home-step', '+');
            minus.type = plus.type = 'button';
            var target = el('span', 'home-thermo-target');
            var status = el('div', 'home-tile-sub');
            t._statusEl = status;                 // the CURRENT element: a redraw while a send is pending must not strand the answer
            function showTarget() { target.textContent = daText('set ', 'sat ') + (t.target_c != null ? Number(t.target_c).toFixed(1) : '–') + '°'; }
            // v = the wanted target in °C: held to 4–30 in half degrees, shown at once, sent after a short pause (so a run of taps is one command)
            function setTarget(v) {
                t.target_c = Math.max(4, Math.min(30, Math.round(v * 2) / 2));
                showTarget();
                t.status = daText('sending…', 'sender…');
                t._statusEl.textContent = t.status;
                later('t' + t.id, function () {
                    send({ action: 'thermostat', id: String(t.id), target: t.target_c }, function (j) {
                        // The server now follows the target up (sending → confirmed / failed) and the card shows that; poll until it is settled.
                        t.status = '';
                        t.set_state = j.set === 'sent' ? 'sending' : 'confirmed';
                        t.set_target = t.target_c;
                        if (t._draw) t._draw();
                        if (j.set === 'sent') later('thermoPoll', loadStatus, 4000);
                    });
                }, 900);
            }
            function step(d) { setTarget((t.target_c != null ? Number(t.target_c) : (t.current_c != null ? t.current_c : 20)) + d); }
            // Tap the number to TYPE a temperature (comma or point; Enter or leaving the field sets it, Escape cancels).
            target.classList.add('is-editable');
            target.addEventListener('click', function () {
                if (target.querySelector('input')) return;
                var inp = el('input', 'home-thermo-input');
                inp.type = 'text'; inp.inputMode = 'decimal'; inp.maxLength = 5;
                inp.setAttribute('aria-label', daText('Set temperature in °C', 'Sæt temperatur i °C'));
                inp.value = t.target_c != null ? Number(t.target_c).toFixed(1) : '';
                var done = false;
                function finish(apply) {
                    if (done) return;
                    done = true;
                    var v = parseFloat(String(inp.value).replace(',', '.'));
                    showTarget();
                    if (apply && isFinite(v) && v !== Number(t.target_c)) setTarget(v);   // unchanged: nothing is sent
                }
                inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') finish(false); });
                inp.addEventListener('blur', function () { finish(true); });
                target.textContent = '';
                target.appendChild(inp);
                target.appendChild(document.createTextNode('°'));
                inp.focus(); inp.select();
            });
            minus.addEventListener('click', function () { step(-0.5); });
            plus.addEventListener('click', function () { step(0.5); });
            ctl.appendChild(minus); ctl.appendChild(target); ctl.appendChild(plus);
            box.appendChild(ctl);
            var meta = [];
            if (t.valve_open_pct != null) meta.push(t.valve_open_pct + daText('% open', '% åben'));
            if (t.last_heard_minutes_ago != null) meta.push(t.last_heard_minutes_ago + ' min');
            if (t.battery_pct != null && t.battery_pct < 25) meta.push(daText('battery ', 'batteri ') + t.battery_pct + '%');
            // What became of the last target sent to this valve: sending → confirmed, or "unconfirmed" with a retry (the server tracks it: ValveSets).
            function drawStatus() {
                status.className = 'home-tile-sub';
                status.textContent = '';
                if (t.status) { status.textContent = t.status; return; }       // the moment right after a tap
                var tgt = t.set_target != null ? Number(t.set_target).toFixed(1) + '°' : '';
                if (t.set_state === 'sending') {
                    status.classList.add('is-sending');
                    status.textContent = daText('sending ', 'sender ') + tgt + '…';
                } else if (t.set_state === 'confirmed') {
                    status.classList.add('is-ok');
                    status.textContent = '✓ ' + daText('confirmed', 'bekræftet');
                } else if (t.set_state === 'failed') {
                    status.classList.add('is-failed');
                    status.title = daText('The valve has not confirmed ', 'Ventilen har ikke bekræftet ') + tgt + daText(' — it may be out of reach.', ' — den kan være uden for rækkevidde.');
                    status.appendChild(document.createTextNode('⚠ ' + daText('unconfirmed', 'ubekræftet') + ' '));
                    var retry = el('button', 'home-retry', daText('Retry', 'Igen'));
                    retry.type = 'button';
                    retry.addEventListener('click', function () {
                        retry.disabled = true;
                        t.target_c = t.set_target;
                        showTarget();
                        t.set_state = 'sending';
                        drawStatus();
                        send({ action: 'thermostat', id: String(t.id), target: t.set_target }, function () {
                            later('thermoPoll', loadStatus, 4000);
                        });
                    });
                    status.appendChild(retry);
                } else status.textContent = meta.join(' · ');
            }
            t._draw = drawStatus;
            drawStatus();
            box.appendChild(status);
            showTarget();

            return box;
        }

        // ---- boxes and sections ----
        // A section = one source of devices in a room: a label with its icon, then equal-size tiles. The light panel opens right under the
        // tile it belongs to, as a full-width row of the same grid.
        function section(kind, label, iconName, tiles) {
            var sec = el('div', 'home-section home-section-' + kind);
            var h = el('div', 'home-section-head');
            h.appendChild(ic(iconName));
            h.appendChild(el('span', null, label));
            sec.appendChild(h);
            var grid = el('div', 'home-tiles');
            grid.style.setProperty('--n', String(Math.min(2, tiles.length)));   // a source with a few tiles takes just their width
            tiles.forEach(function (x) { grid.appendChild(x); });
            sec.appendChild(grid);

            return sec;
        }
        function lightSection(lights) {
            return section('lights', daText('Lights', 'Lys'), 'lightbulb', lights.map(lightTile));
        }
        // The light panel opens BELOW the whole room's tiles, so nothing moves when it opens or closes; it slides open and shut.
        function panelFor(lights) {
            var l = lights.filter(function (x) { return x.id === st.panel; })[0];
            if (!l) return null;
            var wrapEl = el('div', 'home-panel-wrap');
            var clip = el('div', 'home-panel-clip');
            clip.appendChild(lightPanel(l));
            wrapEl.appendChild(clip);
            if (st.panelShown === l.id) wrapEl.classList.add('is-open');      // a redraw while it is open: stay open, no replay
            else {
                requestAnimationFrame(function () { requestAnimationFrame(function () { wrapEl.classList.add('is-open'); }); });
                setTimeout(function () { if (wrapEl.isConnected && wrapEl.scrollIntoView) wrapEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 260);
            }
            st.panelShown = l.id;

            return wrapEl;
        }
        function closePanel() {
            var w = body.querySelector('.home-panel-wrap');
            st.panel = null;
            st.panelShown = null;
            if (!w) { draw(); return; }
            w.classList.remove('is-open');
            setTimeout(draw, 230);
        }

        // A room box's natural width (tiles are 160 px wide, 8 px apart, sections 20 px apart, 16 px padding + border each side): rooms pack into
        // rows by this width, so two small rooms share a row, and a roomy one still gets Climate and Lights side by side.
        function roomWidth(nClimate, nLights) {
            function cols(k) { return k > 0 ? k * 160 + (k - 1) * 8 : 0; }
            var c = cols(Math.min(2, nClimate)), l = cols(Math.min(6, nLights));

            return Math.max(232, 32 + c + (c && l ? 20 : 0) + l);
        }
        // Rebuilds the card from what is known. Keeps the scroll place: whatever scrolls (the card panel, the chat, the page) is put back where it was.
        function scrollHost() {
            for (var n = wrap.parentElement; n && n !== document.documentElement; n = n.parentElement) {
                var oy = getComputedStyle(n).overflowY;
                if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight) return n;
            }
            var page = document.scrollingElement;   // no inner scroller: the page itself scrolls
            return page && page.scrollHeight > page.clientHeight ? page : null;
        }
        function draw() {
            var host = wrap.isConnected ? scrollHost() : null, y = host ? host.scrollTop : 0;
            drawNow();
            if (host) host.scrollTop = y;
        }
        // ---- the floor plan: the household's own image (private, served by api/home-plan.php) with tappable areas tied to Hue rooms by name ----
        function paintViewSeg() {
            var has = !!(st.plan && st.plan.has_image && st.plan.config);
            viewSeg.hidden = !has;
            viewSeg.innerHTML = '';
            if (!has) return;
            [['list', daText('List', 'Liste')], ['plan', daText('Plan', 'Plan')]].forEach(function (o) {
                var b = el('button', 'prog-seg-btn' + (st.view === o[0] ? ' on' : ''), o[1]);
                b.type = 'button';
                b.addEventListener('click', function () {
                    st.view = o[0];
                    try { localStorage.setItem('kachow-home-view', o[0]); } catch (e) { /* private mode */ }
                    paintViewSeg(); draw();
                });
                viewSeg.appendChild(b);
            });
        }
        function loadPlan() {
            fetch('/api/home-plan.php', { credentials: 'same-origin' }).then(function (r) { return r.json().catch(function () { return {}; }); }).then(function (j) {
                st.canEdit = !!(j && j.can_edit);
                st.plan = j && j.plan ? j.plan : null;
                paintViewSeg();
                draw();
            }).catch(function () { /* no plan: the list as before */ });
        }
        function roomFor(area) {
            var rooms = st.lights ? st.lights.rooms : [];
            return rooms.filter(function (r) {
                var n = String(r.name).toLowerCase();
                return (area.match || []).some(function (m) { return n.indexOf(m) !== -1; });
            })[0] || null;
        }
        function polyD(polys) { return polys.map(function (p) { return 'M' + p.map(function (q) { return q[0] + ' ' + q[1]; }).join('L') + 'Z'; }).join(''); }
        function centroid(polys) {
            var best = null, bestA = -1;
            polys.forEach(function (p) {   // the biggest piece carries the label
                var a = 0, cx = 0, cy = 0;
                for (var i = 0; i < p.length; i++) {
                    var q = p[i], r = p[(i + 1) % p.length], f = q[0] * r[1] - r[0] * q[1];
                    a += f; cx += (q[0] + r[0]) * f; cy += (q[1] + r[1]) * f;
                }
                if (Math.abs(a) > bestA) { bestA = Math.abs(a); best = a === 0 ? p[0] : [cx / (3 * a), cy / (3 * a)]; }
            });
            return best;
        }
        // The scan's own colours (dark background, pastel fills) are dropped: only its white lines (walls, doors, furniture outlines) are kept, recoloured to the theme's
        // text colour, so the plan sits on the card like a drawing. Room fills come from the areas, so they follow the theme too. Computed once per image version + colour.
        var wallsCache = {};
        function wallsUrl(version, color) {
            var key = version + '|' + color;
            if (wallsCache[key]) return wallsCache[key];
            wallsCache[key] = new Promise(function (resolve, reject) {
                var im = new Image();
                im.onload = function () {
                    var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
                    var x = c.getContext('2d', { willReadFrequently: true });
                    x.drawImage(im, 0, 0);
                    var rgb = (function () { var t = document.createElement('canvas').getContext('2d'); t.fillStyle = color; t.fillRect(0, 0, 1, 1); return t.getImageData(0, 0, 1, 1).data; })();
                    var d = x.getImageData(0, 0, c.width, c.height), p = d.data;
                    for (var k = 0; k < p.length; k += 4) {
                        var m = Math.min(p[k], p[k + 1], p[k + 2]);                // whiteness: pure white lines stay, pastel fills and the dark background go
                        var a = Math.max(0, Math.min(1, (m - 222) / 28));
                        p[k] = rgb[0]; p[k + 1] = rgb[1]; p[k + 2] = rgb[2]; p[k + 3] = Math.round(a * 255);
                    }
                    x.putImageData(d, 0, 0);
                    resolve(c.toDataURL('image/png'));
                };
                im.onerror = reject;
                im.src = '/api/home-plan.php?image=1&v=' + encodeURIComponent(version || '');
            });
            return wallsCache[key];
        }
        // The room as it appears in the plan's popup: a compact, icon-led card that fits however many lamps there are (a grid that wraps; the popup scrolls when it must).
        function planRoom(room, ts, onClose) {
            var card = el('div', 'hp-card' + (room.on ? ' is-on' : ''));
            var h = el('div', 'hp-head');
            var name = el('div', 'hp-title');
            var bulb = ic('lightbulb'); bulb.classList.add('hp-title-ic');
            name.appendChild(bulb);
            name.appendChild(el('span', 'hp-title-name', room.name));
            var onCount = room.lights.filter(function (l) { return l.on; }).length;
            if (room.lights.length) name.appendChild(el('span', 'hp-count', onCount + '/' + room.lights.length));
            h.appendChild(name);
            if (room.group_id) h.appendChild(sw(room.on, function (on) { room.on = on; send({ action: 'group', id: room.group_id, on: on }, loadLights); }, room.name));
            var x = el('button', 'hp-x'); x.type = 'button'; x.innerHTML = icon('x', ''); x.setAttribute('aria-label', daText('Close', 'Luk'));
            x.addEventListener('click', function (e) { e.stopPropagation(); onClose(); });
            h.appendChild(x);
            card.appendChild(h);
            if (room.group_id && room.brightness != null) {
                var br = el('div', 'hp-bright');
                br.appendChild(ic('sun'));
                br.appendChild(range(1, 100, Math.max(1, room.brightness), 'home-room-range', null, function (v) { roomBrightness(room, v); }));
                card.appendChild(br);
            }
            if (ts.length) {
                var cl = el('div', 'hp-rows');
                ts.forEach(function (t) { cl.appendChild(thermoTile(t)); });
                card.appendChild(cl);
            }
            if (room.lights.length) {
                var grid = el('div', 'hp-lights');
                room.lights.forEach(function (l) { grid.appendChild(lightTile(l)); });
                card.appendChild(grid);
            }
            var pnl = panelFor(room.lights);
            if (pnl) card.appendChild(pnl);
            return card;
        }
        function drawPlan(roomBox, thermosFor, used) {
            var cfg = st.plan.config, NS = 'http://www.w3.org/2000/svg';
            // crop to the rooms (+ a margin), so no empty background around the drawing
            var minX = 1e9, minY = 1e9, maxX = 0, maxY = 0;
            (cfg.areas || []).forEach(function (a) { a.polygons.forEach(function (p) { p.forEach(function (q) { minX = Math.min(minX, q[0]); maxX = Math.max(maxX, q[0]); minY = Math.min(minY, q[1]); maxY = Math.max(maxY, q[1]); }); }); });
            var mg = Math.round(cfg.w / 30);
            var vx = Math.max(0, minX - mg), vy = Math.max(0, minY - mg), vw = Math.min(cfg.w, maxX + mg) - vx, vh = Math.min(cfg.h, maxY + mg) - vy;
            var holder = el('div', 'home-plan');
            var svg = document.createElementNS(NS, 'svg');
            svg.setAttribute('viewBox', vx + ' ' + vy + ' ' + vw + ' ' + vh);
            svg.setAttribute('class', 'home-plan-svg');
            svg.setAttribute('role', 'img');
            var fs = Math.round(cfg.w / 38);
            var placed = {};
            var anchors = {};
            // fills first (under the walls), then the walls, then the labels on top
            var fills = document.createElementNS(NS, 'g'), labels = document.createElementNS(NS, 'g');
            (cfg.areas || []).forEach(function (area) {
                var room = roomFor(area);
                var ts = room ? thermosFor(room.name) : [];
                ts.forEach(function (t) { used[t.id] = true; });
                if (room) placed[room.name] = true;
                var on = !!(room && room.on);
                var cls = 'hp-area' + (on ? ' on' : '') + (room ? '' : ' none') + (st.sel === area.key ? ' sel' : '');
                var path = document.createElementNS(NS, 'path');
                path.setAttribute('d', polyD(area.polygons));
                path.setAttribute('fill-rule', 'evenodd');
                path.setAttribute('class', cls);
                path.addEventListener('click', function (e) { e.stopPropagation(); st.sel = st.sel === area.key ? null : area.key; draw(); });
                fills.appendChild(path);
                var c = centroid(area.polygons);
                anchors[area.key] = c;
                var temps = ts.filter(function (t) { return t.current_c != null; }).map(function (t) { return Number(t.current_c).toFixed(1) + '°'; });
                var lines = [area.label].concat(temps.length ? [temps.join(' · ')] : []);
                lines.forEach(function (ln, i) {
                    var ty = c[1] + (i - (lines.length - 1) / 2) * fs * 1.25;
                    if (i > 0) {   // the temperature sits on a flat colour chip: readable on any room fill, any theme
                        var tfs = Math.round(fs * .85), cw = ln.length * tfs * .56 + tfs * 1.1, chip = document.createElementNS(NS, 'rect');
                        chip.setAttribute('x', c[0] - cw / 2); chip.setAttribute('y', ty - tfs * .72);
                        chip.setAttribute('width', cw); chip.setAttribute('height', tfs * 1.44);
                        chip.setAttribute('class', 'hp-chip');
                        labels.appendChild(chip);
                    }
                    var tx = document.createElementNS(NS, 'text');
                    tx.setAttribute('x', c[0]); tx.setAttribute('y', ty);
                    tx.setAttribute('text-anchor', 'middle'); tx.setAttribute('dominant-baseline', 'middle');
                    tx.setAttribute('font-size', i === 0 ? fs : Math.round(fs * .85));
                    tx.setAttribute('class', i === 0 ? 'hp-name' : 'hp-temp');
                    tx.textContent = ln;
                    labels.appendChild(tx);
                });
            });
            svg.appendChild(fills);
            var walls = document.createElementNS(NS, 'image');
            walls.setAttribute('width', cfg.w); walls.setAttribute('height', cfg.h);
            walls.setAttribute('class', 'hp-walls');
            svg.appendChild(walls);
            svg.appendChild(labels);
            var color = (getComputedStyle(document.documentElement).getPropertyValue('--text') || '#888').trim() || '#888';
            wallsUrl(st.plan.version, color).then(function (u) { walls.setAttribute('href', u); }).catch(function () { /* the areas still work without the lines */ });
            svg.addEventListener('click', function () { if (st.sel) { st.sel = null; draw(); } });
            holder.appendChild(svg);
            body.appendChild(holder);

            // the tapped room opens as a card floating over the plan, next to the room (a bottom card on a phone)
            var area = (cfg.areas || []).filter(function (a) { return a.key === st.sel; })[0];
            var room = area ? roomFor(area) : null;
            if (area) {
                var pop = el('div', 'home-plan-pop');
                var fresh = st.popShown !== area.key;      // a redraw while it is open (a slider, a state update) must not replay the entrance
                st.popShown = area.key;
                function closePop() {
                    if (pop.classList.contains('is-leaving')) return;
                    pop.classList.add('is-leaving');
                    var done = function () { st.sel = null; st.popShown = null; draw(); };
                    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) { done(); return; }
                    pop.addEventListener('animationend', done, { once: true });
                    setTimeout(function () { if (pop.isConnected && pop.classList.contains('is-leaving')) done(); }, 400);   // never stuck if the animation does not run
                }
                if (room) pop.appendChild(planRoom(room, thermosFor(room.name), closePop));
                else {
                    pop.appendChild(el('div', 'home-note', daText('No room in the lights is called like this area yet.', 'Intet rum i lysene hedder noget der ligner dette område.')));
                    var x0 = el('button', 'hp-x hp-x-abs'); x0.type = 'button'; x0.innerHTML = icon('x', ''); x0.addEventListener('click', function (e) { e.stopPropagation(); closePop(); });
                    pop.appendChild(x0);
                }
                pop.addEventListener('click', function (e) { e.stopPropagation(); });
                if (st.docDown) document.removeEventListener('pointerdown', st.docDown, true);
                st.docDown = function (e) {   // a press anywhere outside the popup (not on a room, which switches) closes it
                    if (!pop.isConnected) { document.removeEventListener('pointerdown', st.docDown, true); st.docDown = null; return; }
                    if (pop.contains(e.target) || (e.target.closest && e.target.closest('path.hp-area'))) return;
                    closePop();
                };
                setTimeout(function () { if (st.docDown) document.addEventListener('pointerdown', st.docDown, true); }, 0);
                svg.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('path.hp-area')) return; e.stopImmediatePropagation(); closePop(); }, true);   // a tap on the plan itself closes it, with the exit animation
                holder.appendChild(pop);
                if (!fresh && st.popNeed) holder.style.minHeight = st.popNeed + 'px';   // a redraw while open (slider, update): keep the room, so nothing jumps
                var place = function () {
                    var hw = holder.clientWidth, hh = holder.clientHeight;
                    if (hw < 560) {   // narrow: a card along the bottom, as tall as its content — the plan area grows to hold it, so it never needs a scroll of its own
                        pop.classList.add('is-sheet'); pop.style.left = pop.style.top = '';
                        var fit = function () {
                            if (!pop.isConnected) return;
                            holder.style.minHeight = '';
                            var need = pop.offsetHeight + 16;
                            if (need > holder.offsetHeight) holder.style.minHeight = need + 'px';
                            st.popNeed = need;
                        };
                        fit();
                        if (window.ResizeObserver) new ResizeObserver(fit).observe(pop);   // the colour panel opening inside it
                        if (fresh) pop.classList.add('is-entering');
                        return;
                    }
                    var c = anchors[area.key], py = (c[1] - vy) / vh * hh;
                    // beside the tapped room, not on top of it: to its right if there is space, else to its left
                    var bx0 = 1e9, bx1 = 0;
                    area.polygons.forEach(function (p) { p.forEach(function (q) { bx0 = Math.min(bx0, q[0]); bx1 = Math.max(bx1, q[0]); }); });
                    var sw = svg.clientWidth, sh = svg.clientHeight, scale = Math.min(sw / vw, sh / vh), offX = svg.offsetLeft + (sw - vw * scale) / 2;
                    var left0 = offX + (bx0 - vx) * scale, right0 = offX + (bx1 - vx) * scale;
                    var pw = Math.min(room && room.lights.length > 6 ? 430 : 340, hw - 16), ph = pop.offsetHeight;
                    var toRight = right0 + 12 + pw <= hw - 8;
                    var left = toRight ? right0 + 12 : (left0 - 12 - pw >= 8 ? left0 - 12 - pw : Math.max(8, Math.min(hw - pw - 8, (hw - pw) / 2)));
                    pop.style.width = pw + 'px';
                    pop.style.left = Math.max(8, Math.min(hw - pw - 8, left)) + 'px';
                    pop.style.top = Math.max(8, (hh - ph) / 2) + 'px';   // centred on the plan, vertically
                    pop.style.transformOrigin = (toRight ? 'left' : 'right') + ' center';
                    if (fresh) pop.classList.add('is-entering');
                };
                pop.style.visibility = 'hidden';
                requestAnimationFrame(function () { place(); pop.style.visibility = ''; });
            } else { st.popShown = null; st.popNeed = 0; if (st.docDown) { document.removeEventListener('pointerdown', st.docDown, true); st.docDown = null; } }
            // rooms the plan has no area for stay reachable below
            (st.lights ? st.lights.rooms : []).forEach(function (r) { if (!placed[r.name]) body.appendChild(roomBox(r)); });
        }
        // Add / replace the floor plan: pick the image (shrunk here, so the upload stays small) and paste the areas.
        function planSetup() {
            var box = el('div', 'home-room home-plan-setup');
            box.appendChild(el('div', 'home-room-name', daText('Floor plan', 'Plantegning')));
            var file = document.createElement('input');
            file.type = 'file'; file.accept = 'image/*';
            var ta = document.createElement('textarea');
            ta.rows = 6; ta.className = 'home-plan-json';
            ta.placeholder = daText('Areas (JSON): {"w":…,"h":…,"areas":[{"label":"Kitchen","match":["køk"],"polygons":[[[x,y],…]]}]}', 'Områder (JSON): {"w":…,"h":…,"areas":[…]}');
            if (st.plan && st.plan.config) ta.value = JSON.stringify(st.plan.config);
            var status = el('div', 'home-note');
            var actions = el('div', 'sched-actions');
            var save = el('button', 'sched-btn primary', daText('Save', 'Gem')); save.type = 'button';
            var cancel = el('button', 'sched-btn', daText('Cancel', 'Annullér')); cancel.type = 'button';
            cancel.addEventListener('click', function () { st.setup = false; draw(); });
            function shrink(f) {
                return new Promise(function (resolve, reject) {
                    var im = new Image(), url = URL.createObjectURL(f);
                    im.onload = function () {
                        var k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight));
                        var c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
                        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
                        URL.revokeObjectURL(url);
                        c.toBlob(function (b) { b ? resolve({ blob: b, w: c.width, h: c.height }) : reject(new Error('image')); }, 'image/jpeg', 0.86);
                    };
                    im.onerror = function () { reject(new Error('image')); };
                    im.src = url;
                });
            }
            save.addEventListener('click', function () {
                var cfg = null;
                if (ta.value.trim()) { try { cfg = JSON.parse(ta.value); } catch (e) { status.textContent = daText('The areas are not valid JSON.', 'Områderne er ikke gyldig JSON.'); return; } }
                save.disabled = true; status.textContent = '…';
                var go = file.files && file.files[0] ? shrink(file.files[0]) : Promise.resolve(null);
                go.then(function (sh) {
                    var fd = new FormData();
                    if (sh) {
                        fd.append('image', sh.blob, 'plan.jpg');
                        if (cfg && sh.w && cfg.w && Math.abs(cfg.w / cfg.h - sh.w / sh.h) < 0.01 && cfg.w !== sh.w) {   // the areas were drawn on a differently sized image: scale them
                            var k = sh.w / cfg.w;
                            cfg.areas.forEach(function (a) { a.polygons = a.polygons.map(function (p) { return p.map(function (q) { return [Math.round(q[0] * k * 10) / 10, Math.round(q[1] * k * 10) / 10]; }); }); });
                            cfg.w = sh.w; cfg.h = sh.h;
                        }
                    }
                    if (cfg) fd.append('config', JSON.stringify(cfg));
                    return fetch('/api/home-plan.php', { method: 'POST', credentials: 'same-origin', body: fd });
                }).then(function (r) { return r.json().catch(function () { return {}; }); }).then(function (j) {
                    save.disabled = false;
                    if (j && j.ok) { st.plan = j.plan; st.canEdit = true; st.setup = false; if (st.plan && st.plan.has_image) { st.view = 'plan'; try { localStorage.setItem('kachow-home-view', 'plan'); } catch (e) { /* ignore */ } } paintViewSeg(); draw(); }
                    else status.textContent = (j && j.error) || daText('That did not work.', 'Det virkede ikke.');
                }).catch(function () { save.disabled = false; status.textContent = daText('Could not read the image.', 'Kunne ikke læse billedet.'); });
            });
            actions.appendChild(save); actions.appendChild(cancel);
            [file, ta, status, actions].forEach(function (x) { box.appendChild(x); });

            return box;
        }

        function litLights() {
            var all = [];
            if (st.lights) { (st.lights.rooms || []).forEach(function (r) { (r.lights || []).forEach(function (l) { all.push(l); }); }); (st.lights.other || []).forEach(function (l) { all.push(l); }); }
            return all.filter(function (l) { return l.on; });
        }
        function paintAllOff() { allOff.disabled = !st.lights || litLights().length === 0; }
        allOff.addEventListener('click', function () {
            var lit = litLights();
            if (!lit.length) return;
            allOff.disabled = true;
            var left = lit.length, failed = 0;
            lit.forEach(function (l, i) {
                l.on = false; paintLight(l);
                // staggered: the Hue bridge takes about ten commands a second
                setTimeout(function () {
                    post({ action: 'light', id: l.id, on: false }).then(function (r) { if (!r.ok) failed++; }).catch(function () { failed++; }).then(function () {
                        if (--left === 0) { if (failed) toast(daText('Could not switch off ' + failed + ' of ' + lit.length + ' lights.', 'Kunne ikke slukke ' + failed + ' af ' + lit.length + ' lys.')); loadLights(true); }
                    });
                }, i * 110);
            });
        });
        function drawNow() {
            body.innerHTML = '';
            paintAllOff();
            var used = {};
            var thermos = st.thermos || (st.known || []).map(function (k) { return { name: k.name, id: k.id, room: k.room, placeholder: true }; });
            body.classList.toggle('is-stale-lights', !!st.lights && !st.fresh.lights);
            body.classList.toggle('is-stale-thermos', !!st.thermos && !st.fresh.thermos);
            sync.textContent = (st.fresh.lights && st.fresh.thermos) ? '' : daText('updating…', 'opdaterer…');
            function thermosFor(roomName) {
                return thermos.filter(function (t) { return String(t.room || '').toLowerCase() === String(roomName).toLowerCase(); });
            }
            if (st.lightsErr) body.appendChild(el('div', 'home-note', daText('Lights: ', 'Lys: ') + st.lightsErr));
            if (!st.lights && !st.lightsErr) body.appendChild(homeLoader('lights'));
            function roomBox(room) {
                {
                    var box = el('div', 'home-room' + (room.on ? ' is-on' : ''));
                    var h = el('div', 'home-room-head');
                    h.appendChild(el('span', 'home-room-name', room.name));
                    var onCount = room.lights.filter(function (l) { return l.on; }).length;
                    if (room.lights.length) h.appendChild(el('span', 'home-room-count', onCount + '/' + room.lights.length + daText(' on', ' tændt')));
                    if (room.group_id) h.appendChild(sw(room.on, function (on) { room.on = on; send({ action: 'group', id: room.group_id, on: on }, loadLights); }, room.name));
                    box.appendChild(h);
                    if (room.group_id && room.brightness != null) {
                        box.appendChild(range(1, 100, Math.max(1, room.brightness), 'home-room-range',
                            null, function (v) { roomBrightness(room, v); }));
                    }
                    var ts = thermosFor(room.name);
                    ts.forEach(function (t) { used[t.id] = true; });
                    var secs = el('div', 'home-sections');   // the sources of a room share a row when there is space
                    if (ts.length) secs.appendChild(section('climate', daText('Climate', 'Klima'), 'thermometer', ts.map(thermoTile)));
                    if (room.lights.length) secs.appendChild(lightSection(room.lights));
                    box.appendChild(secs);
                    box.style.flexBasis = roomWidth(ts.length, room.lights.length) + 'px';
                    var pnl = panelFor(room.lights);
                    if (pnl) box.appendChild(pnl);
                    return box;
                }
            }
            var planOn = st.view === 'plan' && st.plan && st.plan.has_image && st.plan.config;
            if (planOn && st.lights) {
                drawPlan(roomBox, thermosFor, used);
            } else if (st.lights) {
                st.lights.rooms.forEach(function (room) { body.appendChild(roomBox(room)); });
            }
            if (st.setup) body.appendChild(planSetup());
            else if (st.canEdit && !(st.plan && st.plan.has_image)) {
                var addPlan = el('button', 'sched-btn home-plan-add', daText('Add floor plan', 'Tilføj plantegning'));
                addPlan.type = 'button';
                addPlan.addEventListener('click', function () { st.setup = true; draw(); });
                body.appendChild(addPlan);
            }
            if (st.thermoErr) body.appendChild(el('div', 'home-note', daText('Thermostats: ', 'Termostater: ') + st.thermoErr));
            if (!st.thermos && !st.thermoErr && !(st.known && st.known.length)) body.appendChild(homeLoader('thermo'));
            var rest = thermos.filter(function (t) { return !used[t.id]; });
            var other = st.lights ? st.lights.other : [];
            if (planOn) { /* the plan lists what it could not place below */ }
            if (rest.length || other.length) {
                var ob = el('div', 'home-room');
                ob.appendChild(el('div', 'home-room-head')).appendChild(el('span', 'home-room-name', daText('Other', 'Andet')));
                var osecs = el('div', 'home-sections');
                if (rest.length) osecs.appendChild(section('climate', daText('Climate', 'Klima'), 'thermometer', rest.map(thermoTile)));
                if (other.length) osecs.appendChild(lightSection(other));
                ob.appendChild(osecs);
                ob.style.flexBasis = roomWidth(rest.length, other.length) + 'px';
                var opnl = panelFor(other);
                if (opnl) ob.appendChild(opnl);
                body.appendChild(ob);
            }
        }

        // fresh = skip the server's saved copy (it is re-read every few minutes) and ask the bridge / valves now: what Refresh means.
        function getPart(part, fresh) {
            return fetch('/api/home.php?part=' + part + (fresh ? '&fresh=1' : ''), { credentials: 'same-origin' })
                .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok && j && j.ok, j: j || {} }; }); });
        }
        // a redraw while a slider or the wheel is being dragged would cut the gesture off: it waits for the pointer to be released
        function redraw() { if (st.dragging) st.pending = true; else draw(); }
        body.addEventListener('pointerdown', function () { st.dragging = 1; }, true);
        function released() {
            if (!wrap.isConnected) { document.removeEventListener('pointerup', released); document.removeEventListener('pointercancel', released); return; }
            if (st.dragging) { st.dragging = 0; if (st.pending) { st.pending = false; draw(); } }
        }
        document.addEventListener('pointerup', released);
        document.addEventListener('pointercancel', released);

        function loadLights(fresh) {
            getPart('lights', fresh).then(function (r) {
                if (r.ok) {
                    homeCacheWrite('lights', { rooms: r.j.rooms || [], other: r.j.other || [], known: r.j.thermostats_known || null });
                    st.lights = { rooms: r.j.rooms || [], other: r.j.other || [] };
                    st.known = r.j.thermostats_known || null;
                    st.lightsErr = null;
                    st.fresh.lights = true;
                } else st.lightsErr = r.j.error || daText('could not load', 'kunne ikke hentes');
                redrawIfChanged('lights', [st.lights, st.lightsErr, st.fresh.lights]);
            }).catch(function () { st.lightsErr = daText('network error', 'netværksfejl'); redrawIfChanged('lights', [st.lights, st.lightsErr, st.fresh.lights]); });
        }
        function loadThermos(fresh) {
            getPart('thermostats', fresh).then(function (r) {
                if (r.ok) {
                    // the browser cache keeps the readings only: a "sending" / "unconfirmed" from last time must not flash up before the fresh answer
                    homeCacheWrite('thermos', (r.j.thermostats || []).map(function (x) { var c = {}; Object.keys(x).forEach(function (k) { if (k.indexOf('set_') !== 0) c[k] = x[k]; }); return c; }));
                    st.thermos = r.j.thermostats || [];
                    st.thermoErr = null;
                    st.fresh.thermos = true;

                } else st.thermoErr = r.j.error || daText('could not load', 'kunne ikke hentes');
                redrawIfChanged('thermos', [st.thermos, st.thermoErr, st.fresh.thermos]);
            }).catch(function () { st.thermoErr = daText('network error', 'netværksfejl'); redrawIfChanged('thermos', [st.thermos, st.thermoErr, st.fresh.thermos]); });
        }
        // A re-read that found nothing new does not rebuild the card (no flicker, nothing lost under the finger); one that did, does — in the same scroll place.
        var sigs = {};
        function redrawIfChanged(part, what) {
            var sig = JSON.stringify(what, function (k, v) { return k === 'set_age_s' ? undefined : v; });   // the age of a status ticks every read: not a change
            if (sig === sigs[part]) return;
            sigs[part] = sig;
            redraw();
        }
        function refreshNow() { st.fresh.lights = false; st.fresh.thermos = false; sigs = {}; draw(); loadLights(true); loadThermos(true); }
        // The refresh is the card panel's ↻ in its header (the same one every card has) — the card has no button of its own.
        function onPanelRefresh() {
            if (!wrap.isConnected) { document.removeEventListener('kachow-home-refresh', onPanelRefresh); return; }
            refreshNow();
        }
        document.addEventListener('kachow-home-refresh', onPanelRefresh);

        // The radiator STATUS (sending / confirmed / unconfirmed) keeps itself current — also while the card is minimised, so opening it never shows an old state.
        // It asks only for the status (a few bytes from the server's own records, never the Pico) and updates the status lines in place: no redraw, no scroll jump.
        // Every 30 s, every 8 s while a target is on its way, at once when a chat reply ends (a target may have been sent), when the app comes back to the
        // foreground, and when the card is opened/expanded. It stops by itself when the card is gone. Temperatures and lights are NOT polled — Refresh does those.
        function applyStatus(sets) {
            (st.thermos || []).forEach(function (t) {
                var s = sets[String(t.id)] || null;
                var ns = s ? s.state : undefined, nt = s ? s.target : undefined;
                if (t.set_state === ns && t.set_target === nt) return;
                t.set_state = ns;
                t.set_target = nt;
                if (t._draw) t._draw();
            });
        }
        function loadStatus() {
            if (!wrap.isConnected || document.visibilityState !== 'visible') return;
            getPart('valvestatus').then(function (r) { if (r.ok) applyStatus(r.j.sets || {}); }).catch(function () { /* the next tick tries again */ });
        }
        function statusTick() {
            if (!wrap.isConnected) return;
            loadStatus();
            setTimeout(statusTick, (st.thermos || []).some(function (x) { return x.set_state === 'sending'; }) ? 8000 : 30000);
        }
        setTimeout(statusTick, 8000);
        function onVisible() { if (document.visibilityState === 'visible') loadStatus(); }
        function onReply() { if (wrap.isConnected) loadStatus(); }
        document.addEventListener('visibilitychange', function onVis() { if (!wrap.isConnected) { document.removeEventListener('visibilitychange', onVis); return; } onVisible(); });
        document.addEventListener('kachow-reply', function onRep() { if (!wrap.isConnected) { document.removeEventListener('kachow-reply', onRep); return; } onReply(); });
        if (window.IntersectionObserver) {   // minimised → expanded: look at once
            var io = new IntersectionObserver(function (es) { if (es[0] && es[0].isIntersecting) loadStatus(); });
            io.observe(wrap);
        }

        draw();
        loadLights();
        loadThermos();
        loadPlan();
        messages.appendChild(wrap);
        messages.scrollTop = messages.scrollHeight;
    }

